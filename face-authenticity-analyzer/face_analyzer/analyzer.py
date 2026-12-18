"""On-device Face Authenticity Analyzer (MediaPipe Face Landmarker + heuristic window analysis)."""

from collections import deque
from dataclasses import dataclass, field
import math
import statistics
from typing import Any, Deque, Dict, List, Optional, Sequence, Tuple

Point2D = Tuple[float, float]

REASON_MESSAGES = {
    "LOW_BLINK": "The caller is blinking abnormally infrequently.",
    "REGULAR_BLINK": "The caller's blinking pattern is unnaturally regular.",
    "FROZEN_EXPRESSION": "The caller's facial expression remains unnaturally frozen while speaking.",
    "STATIC_FACE": "The caller's head and facial features show almost no natural movement (possible photo or loop).",
    "LIP_SYNC_MISMATCH": "The caller's lips do not match the audio.",
    "ARTIFACTS": "Visual face-boundary flicker or unnatural head-pose jitter detected.",
    "FAKE_EMBLEM_OVERLAY": "Suspicious static police/government emblem overlay detected on video frame.",
    "BACKDROP_SPOOF": "Possible spoofed or green-screened official office backdrop detected.",
}


def _dist(a: Point2D, b: Point2D) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def compute_ear(eye_points: Sequence[Point2D]) -> float:
    """
    Compute Eye Aspect Ratio (EAR) from 6 ordered eye landmarks:
    [p1(outer), p2(top-outer), p3(top-inner), p4(inner), p5(bottom-inner), p6(bottom-outer)].
    """
    if len(eye_points) != 6:
        raise ValueError("EAR requires exactly 6 eye landmarks.")
    v1 = _dist(eye_points[1], eye_points[5])
    v2 = _dist(eye_points[2], eye_points[4])
    h = _dist(eye_points[0], eye_points[3])
    if h <= 1e-6:
        return 0.0
    return (v1 + v2) / (2.0 * h)


def compute_mouth_openness(
    upper_lip: Point2D,
    lower_lip: Point2D,
    left_corner: Point2D,
    right_corner: Point2D,
) -> float:
    """Compute normalized mouth openness ratio (vertical opening / mouth width)."""
    width = _dist(left_corner, right_corner)
    if width <= 1e-6:
        return 0.0
    return min(1.5, _dist(upper_lip, lower_lip) / width)


def compute_lip_audio_correlation(
    mouth_openness_series: Sequence[float],
    audio_energy_series: Sequence[float],
) -> float:
    """Compute Pearson correlation between mouth openness and audio energy envelope."""
    n = min(len(mouth_openness_series), len(audio_energy_series))
    if n < 3:
        return 0.0

    xs = [float(x) for x in mouth_openness_series[:n]]
    ys = [float(y) for y in audio_energy_series[:n]]
    mean_x = sum(xs) / n
    mean_y = sum(ys) / n

    num = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys))
    den_x = math.sqrt(sum((x - mean_x) ** 2 for x in xs))
    den_y = math.sqrt(sum((y - mean_y) ** 2 for y in ys))
    if den_x <= 1e-9 or den_y <= 1e-9:
        return 0.0
    return max(-1.0, min(1.0, num / (den_x * den_y)))


@dataclass
class FaceObservation:
    """Single-frame extracted facial metrics (no raw image stored)."""
    timestamp: float
    bbox_area: float
    ear: float
    mouth_openness: float
    audio_energy: float
    blendshapes: Dict[str, float] = field(default_factory=dict)
    head_pose: Tuple[float, float, float] = (0.0, 0.0, 0.0)  # yaw, pitch, roll
    face_center: Tuple[float, float] = (0.5, 0.5)  # normalized (cx, cy)
    boundary_flicker: float = 0.0
    emblem_region_variance: Optional[float] = None
    emblem_edge_sharpness: float = 0.0


@dataclass
class FaceRiskResult:
    face_risk_score: int
    emblem_risk_score: int
    reason_tags: List[str]
    human_reasons: List[str]
    blink_count: int
    blink_rate_per_min: float
    lip_audio_correlation: float
    latest_mouth_openness: float
    window_frame_count: int
    movement_intensity: float = 0.0
    movement_level: str = "Unknown"
    expression_state: str = "Neutral"
    expression_variance: float = 0.0
    head_pose: Tuple[float, float, float] = (0.0, 0.0, 0.0)


def _extract_head_pose(matrix: Any) -> Tuple[float, float, float]:
    """Extract normalized (yaw, pitch, roll) from a 4x4 MediaPipe facial transformation matrix."""
    try:
        r20 = float(matrix[2][0])
        r21 = float(matrix[2][1])
        r22 = float(matrix[2][2])
        r10 = float(matrix[1][0])
        r00 = float(matrix[0][0])
        pitch = math.atan2(r21, r22)
        yaw = math.atan2(-r20, math.hypot(r21, r22))
        roll = math.atan2(r10, r00)
        return (round(yaw, 4), round(pitch, 4), round(roll, 4))
    except Exception:
        return (0.0, 0.0, 0.0)


def _classify_expression(blendshapes: Dict[str, float], mouth_openness: float) -> str:
    """Classify dominant facial expression from MediaPipe blendshapes and mouth openness."""
    smile = (blendshapes.get("mouthSmileLeft", 0.0) + blendshapes.get("mouthSmileRight", 0.0)) / 2.0
    furrow = (blendshapes.get("browDownLeft", 0.0) + blendshapes.get("browDownRight", 0.0)) / 2.0
    brow_up = blendshapes.get("browInnerUp", 0.0)
    jaw = max(blendshapes.get("jawOpen", 0.0), mouth_openness)

    if smile >= 0.35:
        return "Smiling"
    if furrow >= 0.32:
        return "Tense / Furrowed"
    if brow_up >= 0.35:
        return "Surprised / Brow Raised"
    if jaw >= 0.25:
        return "Speaking / Jaw Active"
    return "Neutral"


def select_largest_face(faces: Sequence[FaceObservation]) -> Optional[FaceObservation]:
    """Select the face with the largest bounding-box area; return None if no faces."""
    if not faces:
        return None
    return max(faces, key=lambda f: f.bbox_area)


class MediaPipeLandmarkerAdapter:
    """
    Optional wrapper around MediaPipe Face Landmarker (468 landmarks + blendshapes).
    Used when `mediapipe` and a `.task` model file are available on-device.
    """

    def __init__(self, model_asset_path: Optional[str] = None) -> None:
        self._landmarker = None
        if model_asset_path:
            try:
                import mediapipe as mp
                from mediapipe.tasks import python as mp_python
                from mediapipe.tasks.python import vision

                base_options = mp_python.BaseOptions(model_asset_path=model_asset_path)
                options = vision.FaceLandmarkerOptions(
                    base_options=base_options,
                    output_face_blendshapes=True,
                    output_facial_transformation_matrixes=True,
                    num_faces=3,
                )
                self._landmarker = vision.FaceLandmarker.create_from_options(options)
            except Exception:
                self._landmarker = None

    @property
    def is_ready(self) -> bool:
        return self._landmarker is not None

    def extract(self, rgb_frame: Any, timestamp: float, audio_energy: float) -> Optional[FaceObservation]:
        if self._landmarker is None:
            return None
        try:
            import mediapipe as mp

            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
            result = self._landmarker.detect(mp_image)
            if not result.face_landmarks:
                return None

            observations: List[FaceObservation] = []
            for idx, lm_list in enumerate(result.face_landmarks):
                xs = [p.x for p in lm_list]
                ys = [p.y for p in lm_list]
                bbox_area = max(0.0, (max(xs) - min(xs)) * (max(ys) - min(ys)))

                # Standard MediaPipe 468-point eye & lip indices
                left_eye = [(lm_list[i].x, lm_list[i].y) for i in (33, 160, 158, 133, 153, 144)]
                right_eye = [(lm_list[i].x, lm_list[i].y) for i in (362, 385, 387, 263, 373, 380)]
                ear = (compute_ear(left_eye) + compute_ear(right_eye)) / 2.0

                mouth = compute_mouth_openness(
                    upper_lip=(lm_list[13].x, lm_list[13].y),
                    lower_lip=(lm_list[14].x, lm_list[14].y),
                    left_corner=(lm_list[61].x, lm_list[61].y),
                    right_corner=(lm_list[291].x, lm_list[291].y),
                )

                blendshapes: Dict[str, float] = {}
                if result.face_blendshapes and idx < len(result.face_blendshapes):
                    blendshapes = {b.category_name: float(b.score) for b in result.face_blendshapes[idx]}

                head_pose = (0.0, 0.0, 0.0)
                if getattr(result, "facial_transformation_matrixes", None) and idx < len(result.facial_transformation_matrixes):
                    head_pose = _extract_head_pose(result.facial_transformation_matrixes[idx])

                center_x = (min(xs) + max(xs)) / 2.0
                center_y = (min(ys) + max(ys)) / 2.0

                observations.append(
                    FaceObservation(
                        timestamp=timestamp,
                        bbox_area=bbox_area,
                        ear=ear,
                        mouth_openness=mouth,
                        audio_energy=audio_energy,
                        blendshapes=blendshapes,
                        head_pose=head_pose,
                        face_center=(center_x, center_y),
                    )
                )

            return select_largest_face(observations)
        except Exception:
            return None


class FaceAuthenticityAnalyzer:
    """Computes rolling-window deepfake/spoof authenticity heuristics (0-100)."""

    def __init__(self, config: Dict[str, Any]) -> None:
        self.config = config
        self.window_seconds = float(config.get("rolling_window_seconds", 12.0))
        self.baseline = config.get("baseline", {})
        self._window: Deque[FaceObservation] = deque()

    def add_observation(self, obs: Optional[FaceObservation]) -> FaceRiskResult:
        """Add largest-face observation (ignoring None) and evaluate rolling window."""
        if obs is not None:
            self._window.append(obs)
            cutoff = obs.timestamp - self.window_seconds
            while self._window and self._window[0].timestamp < cutoff:
                self._window.popleft()
        return self.evaluate_window()

    def evaluate_window(self) -> FaceRiskResult:
        if len(self._window) < 3:
            return FaceRiskResult(
                face_risk_score=0,
                emblem_risk_score=0,
                reason_tags=[],
                human_reasons=[],
                blink_count=0,
                blink_rate_per_min=0.0,
                lip_audio_correlation=1.0,
                latest_mouth_openness=self._window[-1].mouth_openness if self._window else 0.0,
                window_frame_count=len(self._window),
            )

        items = list(self._window)
        span_sec = max(1.0, items[-1].timestamp - items[0].timestamp)
        reason_tags: List[str] = []
        score = 0

        # a. Blink rate & regularity via EAR
        ear_thresh = float(self.baseline.get("ear_blink_threshold", 0.21))
        blink_timestamps: List[float] = []
        in_blink = False
        for item in items:
            if item.ear < ear_thresh and not in_blink:
                in_blink = True
                blink_timestamps.append(item.timestamp)
            elif item.ear >= ear_thresh:
                in_blink = False

        blink_count = len(blink_timestamps)
        blink_rate_per_min = (blink_count / span_sec) * 60.0
        low_blink_thresh = float(self.baseline.get("low_blink_rate_threshold_per_min", 5.0))

        if span_sec >= 8.0 and blink_rate_per_min < low_blink_thresh:
            reason_tags.append("LOW_BLINK")
            score += 25
        elif len(blink_timestamps) >= 4:
            intervals = [b - a for a, b in zip(blink_timestamps, blink_timestamps[1:])]
            mean_iv = sum(intervals) / len(intervals)
            if mean_iv > 0:
                cv = statistics.pstdev(intervals) / mean_iv
                if cv < float(self.baseline.get("regular_blink_cv_threshold", 0.08)):
                    reason_tags.append("REGULAR_BLINK")
                    score += 20

        # b. Facial expression classification & variance from blendshapes
        expr_keys = (
            "mouthSmileLeft",
            "mouthSmileRight",
            "browInnerUp",
            "browDownLeft",
            "browDownRight",
            "jawOpen",
            "cheekSquintLeft",
            "cheekSquintRight",
        )
        overall_variances = []
        for key in expr_keys:
            vals = [i.blendshapes.get(key, 0.0) for i in items if key in i.blendshapes]
            if len(vals) >= 3:
                overall_variances.append(statistics.pvariance(vals))
        expression_variance = max(overall_variances) if overall_variances else 0.0
        expr_thresh = float(self.baseline.get("expression_variance_threshold", 0.015))

        speech_thresh = float(self.baseline.get("speech_energy_active_threshold", 0.15))
        speaking_frames = [i for i in items if i.audio_energy >= speech_thresh]
        frozen_detected = False
        if len(speaking_frames) >= 4:
            speak_keys = ("mouthSmileLeft", "mouthSmileRight", "browInnerUp", "jawOpen")
            variances = []
            for key in speak_keys:
                vals = [i.blendshapes.get(key, 0.0) for i in speaking_frames if key in i.blendshapes]
                if len(vals) >= 4:
                    variances.append(statistics.pvariance(vals))
            if variances and max(variances) < expr_thresh:
                reason_tags.append("FROZEN_EXPRESSION")
                score += 25
                frozen_detected = True

        expression_state = (
            "Frozen"
            if frozen_detected
            else _classify_expression(items[-1].blendshapes, items[-1].mouth_openness)
        )

        # c. Lip-sync correlation with audio energy envelope
        corr = compute_lip_audio_correlation(
            [i.mouth_openness for i in items],
            [i.audio_energy for i in items],
        )
        corr_thresh = float(self.baseline.get("lip_audio_corr_threshold", 0.35))
        if len(speaking_frames) >= 4 and corr < corr_thresh:
            reason_tags.append("LIP_SYNC_MISMATCH")
            score += 35

        # d. Face movement & visual artifacts: pose/center movement, static-face check, jitter
        avg_flicker = sum(i.boundary_flicker for i in items) / len(items)
        pose_deltas = [
            abs(b.head_pose[0] - a.head_pose[0])
            + abs(b.head_pose[1] - a.head_pose[1])
            + abs(b.head_pose[2] - a.head_pose[2])
            for a, b in zip(items, items[1:])
        ]
        center_deltas = [
            math.hypot(b.face_center[0] - a.face_center[0], b.face_center[1] - a.face_center[1])
            for a, b in zip(items, items[1:])
        ]
        avg_pose_jitter = (sum(pose_deltas) / len(pose_deltas)) if pose_deltas else 0.0
        avg_center_shift = (sum(center_deltas) / len(center_deltas)) if center_deltas else 0.0
        movement_intensity = avg_pose_jitter + (avg_center_shift * 2.0)

        min_move_thresh = float(self.baseline.get("min_head_movement_threshold", 0.01))
        static_min_sec = float(self.baseline.get("static_face_min_seconds", 6.0))
        jitter_thresh = float(self.baseline.get("head_pose_jitter_threshold", 0.25))

        if (
            avg_flicker >= float(self.baseline.get("artifact_flicker_threshold", 0.30))
            or avg_pose_jitter >= jitter_thresh
        ):
            reason_tags.append("ARTIFACTS")
            score += 25

        if (
            span_sec >= static_min_sec
            and movement_intensity < min_move_thresh
            and expression_variance < expr_thresh
        ):
            reason_tags.append("STATIC_FACE")
            score += 20

        if avg_pose_jitter >= jitter_thresh:
            movement_level = "Erratic"
        elif movement_intensity < min_move_thresh:
            movement_level = "Static"
        else:
            movement_level = "Natural"

        # e. Fake emblem overlay & backdrop spoof checks
        emblem_score = 0
        emblem_vars = [i.emblem_region_variance for i in items if i.emblem_region_variance is not None]
        avg_edge_sharpness = sum(i.emblem_edge_sharpness for i in items) / len(items)
        static_var_thresh = float(self.baseline.get("static_emblem_variance_threshold", 0.01))
        edge_thresh = float(self.baseline.get("emblem_edge_sharpness_threshold", 0.65))

        if emblem_vars and (sum(emblem_vars) / len(emblem_vars)) < static_var_thresh:
            reason_tags.append("FAKE_EMBLEM_OVERLAY")
            emblem_score += 55
            score += 20
        if avg_edge_sharpness >= edge_thresh:
            reason_tags.append("BACKDROP_SPOOF")
            emblem_score += 35
            score += 15

        capped_score = min(100, max(0, score))
        capped_emblem_score = min(100, max(0, emblem_score))
        human_reasons = [REASON_MESSAGES[tag] for tag in reason_tags if tag in REASON_MESSAGES]
        return FaceRiskResult(
            face_risk_score=capped_score,
            emblem_risk_score=capped_emblem_score,
            reason_tags=reason_tags,
            human_reasons=human_reasons,
            blink_count=blink_count,
            blink_rate_per_min=round(blink_rate_per_min, 2),
            lip_audio_correlation=round(corr, 3),
            latest_mouth_openness=round(items[-1].mouth_openness, 3),
            window_frame_count=len(items),
            movement_intensity=round(movement_intensity, 4),
            movement_level=movement_level,
            expression_state=expression_state,
            expression_variance=round(expression_variance, 5),
            head_pose=items[-1].head_pose,
        )
