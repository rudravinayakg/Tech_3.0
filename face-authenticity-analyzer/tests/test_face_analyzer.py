"""Unit tests for EAR calculation, lip-audio correlation, fusion logic, and pipeline."""

import sys
from pathlib import Path
import time
import unittest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from face_analyzer import load_config
from face_analyzer.analyzer import (
    FaceAuthenticityAnalyzer,
    FaceObservation,
    compute_ear,
    compute_lip_audio_correlation,
    select_largest_face,
)
from face_analyzer.debug_overlay import DebugOverlayState
from face_analyzer.frame_source import FramePacket, OptionalFrontCameraSource, ScreenCaptureFrameSource
from face_analyzer.fusion import fuse_risk_scores
from face_analyzer.pipeline import FaceAuthenticityPipeline


class TestFaceAuthenticityAnalyzer(unittest.TestCase):
    def setUp(self) -> None:
        self.config = load_config()

    def test_ear_open_vs_closed_eye(self) -> None:
        open_eye = [(0.0, 0.0), (0.2, 0.15), (0.4, 0.15), (0.6, 0.0), (0.4, -0.15), (0.2, -0.15)]
        closed_eye = [(0.0, 0.0), (0.2, 0.02), (0.4, 0.02), (0.6, 0.0), (0.4, -0.02), (0.2, -0.02)]

        open_ear = compute_ear(open_eye)
        closed_ear = compute_ear(closed_eye)

        self.assertGreater(open_ear, 0.4)
        self.assertLess(closed_ear, 0.1)

    def test_lip_audio_correlation_high_vs_mismatch(self) -> None:
        audio = [0.1, 0.4, 0.8, 0.3, 0.9, 0.2, 0.7]
        synced_mouth = [0.08, 0.35, 0.75, 0.28, 0.85, 0.18, 0.65]
        static_mismatch_mouth = [0.2, 0.2, 0.19, 0.2, 0.21, 0.2, 0.2]

        high_corr = compute_lip_audio_correlation(synced_mouth, audio)
        low_corr = compute_lip_audio_correlation(static_mismatch_mouth, audio)

        self.assertGreater(high_corr, 0.95)
        self.assertLess(abs(low_corr), 0.35)

    def test_fusion_never_triggers_alone_and_raises_when_scam_detected(self) -> None:
        # Case 1: Benign call (base=10) + high face risk (90) -> must NOT raise or trigger warning
        benign_fused = fuse_risk_scores(
            base_coercion_score=10,
            face_risk_score=90,
            face_reasons=["The caller's lips do not match the audio."],
            config=self.config,
        )
        self.assertFalse(benign_fused.face_applied)
        self.assertEqual(benign_fused.final_risk_score, 10)
        self.assertFalse(benign_fused.should_trigger_fullscreen_warning)
        self.assertEqual(benign_fused.warning_reasons, [])

        # Case 2: Scam language already detected (base=55) + high face risk (80) -> boosts & crosses 65
        scam_fused = fuse_risk_scores(
            base_coercion_score=55,
            face_risk_score=80,
            face_reasons=["The caller's lips do not match the audio."],
            config=self.config,
        )
        self.assertTrue(scam_fused.face_applied)
        self.assertEqual(scam_fused.final_risk_score, 69)  # 55 + round(80 * 0.18)
        self.assertTrue(scam_fused.should_trigger_fullscreen_warning)
        self.assertIn("The caller's lips do not match the audio.", scam_fused.warning_reasons)

    def test_rolling_window_flags_low_blink_frozen_lip_mismatch_and_artifacts(self) -> None:
        analyzer = FaceAuthenticityAnalyzer(self.config)
        # 10 seconds at ~1 fps: no blinks, frozen expression, flat mouth while audio varies, flicker
        audio_vals = [0.1, 0.6, 0.2, 0.8, 0.3, 0.9, 0.2, 0.7, 0.4, 0.85]
        result = None
        for idx, audio_e in enumerate(audio_vals):
            obs = FaceObservation(
                timestamp=float(idx),
                bbox_area=0.35,
                ear=0.30,  # never blinks
                mouth_openness=0.05,  # frozen closed mouth while audio varies
                audio_energy=audio_e,
                blendshapes={"jawOpen": 0.05, "mouthSmileLeft": 0.02, "browInnerUp": 0.01},
                head_pose=(0.0, 0.0, 0.0),
                boundary_flicker=0.45,
            )
            result = analyzer.add_observation(obs)

        self.assertIsNotNone(result)
        self.assertGreaterEqual(result.face_risk_score, 75)
        self.assertIn("LOW_BLINK", result.reason_tags)
        self.assertIn("FROZEN_EXPRESSION", result.reason_tags)
        self.assertIn("LIP_SYNC_MISMATCH", result.reason_tags)
        self.assertIn("ARTIFACTS", result.reason_tags)

        hud = DebugOverlayState().format_hud_lines(result)
        self.assertEqual(len(hud), 4)

    def test_fake_emblem_overlay_and_backdrop_spoof_detection(self) -> None:
        analyzer = FaceAuthenticityAnalyzer(self.config)
        result = None
        for idx in range(5):
            obs = FaceObservation(
                timestamp=float(idx),
                bbox_area=0.35,
                ear=0.30,
                mouth_openness=0.2,
                audio_energy=0.05,
                emblem_region_variance=0.001,  # static pasted PNG emblem
                emblem_edge_sharpness=0.82,    # crisp synthetic overlay edge
            )
            result = analyzer.add_observation(obs)

        self.assertIsNotNone(result)
        self.assertIn("FAKE_EMBLEM_OVERLAY", result.reason_tags)
        self.assertIn("BACKDROP_SPOOF", result.reason_tags)
        self.assertGreaterEqual(result.emblem_risk_score, 80)

    def test_largest_face_selection_and_optional_camera_consent(self) -> None:
        small = FaceObservation(timestamp=1.0, bbox_area=0.05, ear=0.3, mouth_openness=0.1, audio_energy=0.1)
        large = FaceObservation(timestamp=1.0, bbox_area=0.42, ear=0.3, mouth_openness=0.1, audio_energy=0.1)
        self.assertIs(select_largest_face([small, large]), large)
        self.assertIsNone(select_largest_face([]))

        cam_no_consent = OptionalFrontCameraSource(enabled=True, user_consent_granted=False)
        self.assertFalse(cam_no_consent.open())

    def test_background_pipeline_skips_when_off_and_deletes_frame_ref(self) -> None:
        results = []
        pipeline = FaceAuthenticityPipeline(
            extractor=lambda pkt: FaceObservation(
                timestamp=pkt.timestamp,
                bbox_area=0.3,
                ear=0.3,
                mouth_openness=0.2,
                audio_energy=pkt.audio_energy,
            ),
            on_result=results.append,
        )
        pipeline.start()
        source = ScreenCaptureFrameSource(target_fps=5)
        pkt = source.wrap_screen_frame(frame={"raw": "in-memory-only"}, audio_energy=0.5, timestamp=1.0)
        self.assertTrue(pipeline.submit_frame(pkt))
        time.sleep(0.08)
        self.assertIsNone(pkt.frame)
        self.assertEqual(len(results), 1)

        pipeline.set_enabled(False)
        pkt2 = source.wrap_screen_frame(frame={"raw": "ignored"}, audio_energy=0.5, timestamp=2.0)
        self.assertFalse(pipeline.submit_frame(pkt2))
        pipeline.stop()

    def test_face_movement_and_expression_classification(self) -> None:
        # Static motionless face over 8 seconds should flag STATIC_FACE
        static_analyzer = FaceAuthenticityAnalyzer(self.config)
        static_res = None
        for idx in range(9):
            static_res = static_analyzer.add_observation(
                FaceObservation(
                    timestamp=float(idx),
                    bbox_area=0.32,
                    ear=0.28,
                    mouth_openness=0.05,
                    audio_energy=0.02,
                    blendshapes={"mouthSmileLeft": 0.01, "mouthSmileRight": 0.01, "browDownLeft": 0.02},
                    head_pose=(0.01, 0.02, 0.0),
                    face_center=(0.5, 0.5),
                )
            )
        self.assertIsNotNone(static_res)
        self.assertIn("STATIC_FACE", static_res.reason_tags)
        self.assertEqual(static_res.movement_level, "Static")

        # Natural movement + tense expression should report Natural + Tense / Furrowed
        live_analyzer = FaceAuthenticityAnalyzer(self.config)
        live_res = None
        for idx in range(7):
            live_res = live_analyzer.add_observation(
                FaceObservation(
                    timestamp=float(idx),
                    bbox_area=0.34,
                    ear=0.18 if idx == 3 else 0.30,
                    mouth_openness=0.15 + 0.05 * (idx % 3),
                    audio_energy=0.25 if idx % 2 else 0.1,
                    blendshapes={
                        "browDownLeft": 0.48,
                        "browDownRight": 0.45,
                        "jawOpen": 0.12 + 0.08 * (idx % 3),
                        "mouthSmileLeft": 0.05 + 0.03 * (idx % 2),
                    },
                    head_pose=(0.04 * (idx % 3), 0.02 * idx, 0.01 * (idx % 2)),
                    face_center=(0.50 + 0.012 * (idx % 3), 0.50 - 0.008 * (idx % 2)),
                )
            )
        self.assertIsNotNone(live_res)
        self.assertEqual(live_res.movement_level, "Natural")
        self.assertEqual(live_res.expression_state, "Tense / Furrowed")
        self.assertNotIn("STATIC_FACE", live_res.reason_tags)

        overlay = DebugOverlayState().update(live_res)
        self.assertEqual(overlay["faceMovementLevel"], "Natural")
        self.assertEqual(overlay["expressionState"], "Tense / Furrowed")
        self.assertTrue(len(overlay["movementGraph"]) >= 1)


if __name__ == "__main__":
    unittest.main()
