"""Debug overlay showing live blink count, face movements, expressions, mouth graph, and FaceRiskScore."""

from collections import deque
from typing import Deque, Dict, List

from .analyzer import FaceRiskResult


class DebugOverlayState:
    """Maintains rolling mouth & face-movement history and renders text/dict debug HUD."""

    def __init__(self, max_points: int = 24) -> None:
        self.mouth_history: Deque[float] = deque(maxlen=max_points)
        self.movement_history: Deque[float] = deque(maxlen=max_points)

    def update(self, result: FaceRiskResult) -> Dict[str, object]:
        self.mouth_history.append(result.latest_mouth_openness)
        self.movement_history.append(result.movement_intensity)
        return {
            "blinkCount": result.blink_count,
            "blinkRatePerMin": result.blink_rate_per_min,
            "mouthOpennessGraph": self.render_mouth_graph(),
            "movementGraph": self.render_movement_graph(),
            "faceMovementLevel": result.movement_level,
            "movementIntensity": result.movement_intensity,
            "headPose": result.head_pose,
            "expressionState": result.expression_state,
            "expressionVariance": result.expression_variance,
            "lipAudioCorrelation": result.lip_audio_correlation,
            "faceRiskScore": result.face_risk_score,
            "reasonTags": result.reason_tags,
        }

    def _render_sparkline(self, series: Deque[float], scale: float = 1.0) -> str:
        bars = "▁▂▃▄▅▆▇█"
        chars: List[str] = []
        for val in series:
            norm = min(1.0, max(0.0, val * scale))
            idx = min(len(bars) - 1, max(0, int(round(norm * (len(bars) - 1)))))
            chars.append(bars[idx])
        return "".join(chars)

    def render_mouth_graph(self) -> str:
        return self._render_sparkline(self.mouth_history, scale=1.0)

    def render_movement_graph(self) -> str:
        return self._render_sparkline(self.movement_history, scale=5.0)

    def format_hud_lines(self, result: FaceRiskResult) -> List[str]:
        state = self.update(result)
        return [
            f"FaceRiskScore: {state['faceRiskScore']}/100 | Expression: {state['expressionState']} | Movement: {state['faceMovementLevel']}",
            f"Blinks: {state['blinkCount']} ({state['blinkRatePerMin']}/min) | Lip-Audio Corr: {state['lipAudioCorrelation']}",
            f"Mouth Graph: [{state['mouthOpennessGraph']}] | Move Graph: [{state['movementGraph']}]",
            f"Tags: {', '.join(result.reason_tags) or 'NONE'}",
        ]
