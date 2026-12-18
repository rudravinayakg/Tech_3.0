"""Background-threaded, privacy-preserving Face Authenticity pipeline."""

import queue
import threading
import time
from typing import Callable, Optional

from . import load_config
from .analyzer import FaceAuthenticityAnalyzer, FaceObservation, FaceRiskResult
from .frame_source import FramePacket


class FaceAuthenticityPipeline:
    """
    Processes frames in a background thread, skips frames if processing falls behind,
    keeps frames strictly in memory, and supports toggling off at runtime.
    """

    def __init__(
        self,
        extractor: Callable[[FramePacket], Optional[FaceObservation]],
        config_path: Optional[str] = None,
        on_result: Optional[Callable[[FaceRiskResult], None]] = None,
    ) -> None:
        self.config = load_config(config_path)
        self.enabled = bool(self.config.get("enabled", True))
        self._extractor = extractor
        self._on_result = on_result
        self._analyzer = FaceAuthenticityAnalyzer(self.config)
        self._queue: queue.Queue[Optional[FramePacket]] = queue.Queue(maxsize=2)
        self._stop_event = threading.Event()
        self._worker: Optional[threading.Thread] = None
        self.skipped_frames = 0
        self.last_latency_ms = 0.0

    def set_enabled(self, enabled: bool) -> None:
        self.enabled = bool(enabled)

    def start(self) -> None:
        if self._worker is not None and self._worker.is_alive():
            return
        self._stop_event.clear()
        self._worker = threading.Thread(target=self._run, name="FaceAuthWorker", daemon=True)
        self._worker.start()

    def stop(self) -> None:
        self._stop_event.set()
        try:
            self._queue.put_nowait(None)
        except queue.Full:
            pass
        if self._worker is not None:
            self._worker.join(timeout=1.0)

    def submit_frame(self, packet: Optional[FramePacket]) -> bool:
        """Non-blocking submit; drops/skips frame if module is off or worker is behind."""
        if not self.enabled or packet is None:
            return False
        try:
            self._queue.put_nowait(packet)
            return True
        except queue.Full:
            self.skipped_frames += 1
            return False

    def _run(self) -> None:
        while not self._stop_event.is_set():
            packet = self._queue.get()
            if packet is None:
                break
            start_ns = time.perf_counter_ns()
            try:
                if self.enabled:
                    obs = self._extractor(packet)
                    result = self._analyzer.add_observation(obs)
                    if self._on_result:
                        self._on_result(result)
            finally:
                # Explicitly drop raw frame reference immediately after analysis
                packet.frame = None
                del packet
                self.last_latency_ms = (time.perf_counter_ns() - start_ns) / 1_000_000.0
