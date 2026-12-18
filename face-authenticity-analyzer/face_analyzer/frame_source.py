"""Frame sources for Face Authenticity Analyzer (screen-capture primary, optional front camera)."""

from dataclasses import dataclass
from typing import Any, Callable, Optional
import time


CONSENT_PROMPT = (
    "Optional User Distress Camera: SHIELD AI can optionally use your front camera "
    "to detect signs of personal distress. Frames are processed strictly in memory, "
    "never saved to disk, and never sent to any server. Enable front camera?"
)


@dataclass
class FramePacket:
    """In-memory frame container. Deleted immediately after analysis."""
    frame: Any
    timestamp: float
    source: str = "screen_capture"
    audio_energy: float = 0.0


class ScreenCaptureFrameSource:
    """
    Samples frames (2-5 fps) from an existing screen-capture / MediaProjection pipeline.
    These frames contain the CALLER's face, not the local device camera.
    """

    def __init__(self, target_fps: float = 3.0) -> None:
        self.target_fps = max(1.0, min(5.0, float(target_fps)))
        self._min_interval = 1.0 / self.target_fps
        self._last_sample_ts = 0.0

    def should_sample(self, now: Optional[float] = None) -> bool:
        ts = now if now is not None else time.monotonic()
        if ts - self._last_sample_ts >= self._min_interval:
            self._last_sample_ts = ts
            return True
        return False

    def wrap_screen_frame(
        self,
        frame: Any,
        audio_energy: float = 0.0,
        timestamp: Optional[float] = None,
    ) -> Optional[FramePacket]:
        ts = timestamp if timestamp is not None else time.monotonic()
        if not self.should_sample(ts):
            return None
        return FramePacket(
            frame=frame,
            timestamp=ts,
            source="screen_capture",
            audio_energy=float(audio_energy),
        )


class OptionalFrontCameraSource:
    """
    Optional local front-camera source for a separate 'user_distress' signal.
    Disabled by default. Requests camera access ONLY when enabled AND user_consent_granted=True.
    """

    def __init__(self, enabled: bool = False, user_consent_granted: bool = False) -> None:
        self.enabled = bool(enabled)
        self.user_consent_granted = bool(user_consent_granted)
        self._cap = None

    @staticmethod
    def get_consent_prompt() -> str:
        return CONSENT_PROMPT

    def open(self, camera_index: int = 0) -> bool:
        if not self.enabled or not self.user_consent_granted:
            return False
        try:
            import cv2  # Optional dependency
            self._cap = cv2.VideoCapture(camera_index)
            return bool(self._cap and self._cap.isOpened())
        except Exception:
            self._cap = None
            return False

    def read_frame(self) -> Optional[FramePacket]:
        if not self.enabled or not self.user_consent_granted or self._cap is None:
            return None
        ok, frame = self._cap.read()
        if not ok or frame is None:
            return None
        return FramePacket(
            frame=frame,
            timestamp=time.monotonic(),
            source="front_camera_user_distress",
            audio_energy=0.0,
        )

    def close(self) -> None:
        if self._cap is not None:
            try:
                self._cap.release()
            finally:
                self._cap = None
