"""Debug overlay showing live blink count, mouth openness graph, correlation, and FaceRiskScore."""

from collections import deque
from typing import Deque, Dict, List

from .analyzer import FaceRiskResult


class DebugOverlayState:
    """Maintains rolling mouth-openness history and renders text/dict debug HUD."""

    def __init__(self, max_points: int = 24) -> None:
        self.mouth_history: Deque[float] = deque(maxlen=max_points)

    def update(self, result: FaceRiskResult) -> Dict[str, object]:
        self.mouth_history.append(result.latest_mouth_openness)
        return {
            "blinkCount": result.blink_count,
            "blinkRatePerMin": result.blink_rate_per_min,
            "mouthOpennessGraph": self.render_mouth_graph(),
            "lipAudioCorrelation": result.lip_audio_correlation,
            "faceRiskScore": result.face_risk_score,
            "reasonTags": result.reason_tags,
        }

    def render_mouth_graph(self) -> str:
        bars = "▁▂▃▄▅▆▇█"
        chars: List[str] = []
        for val in self.mouth_history:
            idx = min(len(bars) - 1, max(0, int(round(min(1.0, val) * (len(bars) - 1)))))
            chars.append(bars[idx])
        return "".join(chars)

    def format_hud_lines(self, result: FaceRiskResult) -> List[str]:
        state = self.update(result)
        return [
            f"FaceRiskScore: {state['faceRiskScore']}/100 | Tags: {', '.join(result.reason_tags) or 'NONE'}",
            f"Blinks: {state['blinkCount']} ({state['blinkRatePerMin']}/min)",
            f"Lip-Audio Corr: {state['lipAudioCorrelation']}",
            f"Mouth Graph: [{state['mouthOpennessGraph']}]",
        ]
