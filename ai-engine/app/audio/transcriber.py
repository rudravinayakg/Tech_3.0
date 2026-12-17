"""Whisper Speech-to-Text wrapper with client speech fallback (no fake placeholder scam transcripts)."""

import os
import tempfile
from typing import Any, Dict, Optional
from app.models.schemas import TranscribeResponse

_WHISPER_MODEL_CACHE: Dict[str, Any] = {}


class TranscriptionUnavailableError(RuntimeError):
    """Raised cleanly when audio cannot be transcribed and no client transcript is supplied."""


def _detect_whisper_backend() -> Optional[str]:
    mode = os.getenv("WHISPER_MODE", "auto").lower()
    if mode == "mock":
        return None
    try:
        import faster_whisper  # noqa: F401
        return "faster_whisper"
    except ImportError:
        pass
    try:
        import whisper  # noqa: F401
        return "openai_whisper"
    except ImportError:
        pass
    return None


def _get_faster_whisper_model(model_name: str):
    cache_key = f"faster_whisper:{model_name}"
    if cache_key not in _WHISPER_MODEL_CACHE:
        from faster_whisper import WhisperModel

        _WHISPER_MODEL_CACHE[cache_key] = WhisperModel(model_name, device="cpu", compute_type="int8")
    return _WHISPER_MODEL_CACHE[cache_key]


def _decode_audio_float32(audio_path: str, sample_rate: int = 16000):
    """
    Decode audio bytes via PyAV into 16kHz mono float32 samples directly.
    Avoids faster-whisper's av.open(..., metadata_errors=...) bug on PyAV >= 19.
    """
    import av
    import numpy as np

    chunks = []
    with av.open(audio_path) as container:
        audio_streams = [s for s in container.streams if s.type == "audio"]
        if not audio_streams:
            raise ValueError("Uploaded file contains no audio stream.")
        resampler = av.AudioResampler(format="flt", layout="mono", rate=sample_rate)
        for frame in container.decode(audio=0):
            for resampled in resampler.resample(frame):
                arr = resampled.to_ndarray().reshape(-1)
                if arr.size > 0:
                    chunks.append(arr)
        for flushed in resampler.resample(None):
            arr = flushed.to_ndarray().reshape(-1)
            if arr.size > 0:
                chunks.append(arr)
    if not chunks:
        return np.zeros(0, dtype=np.float32)
    return np.concatenate(chunks).astype(np.float32)


def transcribe_audio_bytes(
    file_bytes: bytes,
    filename: Optional[str] = None,
    fallback_text: Optional[str] = None,
) -> TranscribeResponse:
    """
    Transcribe uploaded audio using local Whisper (faster-whisper / openai-whisper),
    or accept a browser-supplied SpeechRecognition transcript when provided.
    Never invents fake scam transcripts when speech recognition fails or audio is empty/silent.
    """
    size_bytes = len(file_bytes or b"")
    clean_fallback = (fallback_text or "").strip()
    prefer_whisper = os.getenv("PREFER_WHISPER_OVER_CLIENT", "false").lower() == "true"

    if clean_fallback and not prefer_whisper:
        return TranscribeResponse(
            transcript=clean_fallback,
            language="en",
            mode="client_transcript",
            filename=filename,
            sizeBytes=size_bytes,
            note="Using browser speech transcript supplied with recording.",
        )

    backend = _detect_whisper_backend()
    fallback_note = ""

    if backend and size_bytes > 0:
        suffix = os.path.splitext(filename or "audio.webm")[1] or ".webm"
        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                tmp.write(file_bytes)
                tmp_path = tmp.name

            model_name = os.getenv("WHISPER_MODEL", "base")
            if backend == "faster_whisper":
                audio_samples = _decode_audio_float32(tmp_path)
                if audio_samples.size == 0:
                    text = ""
                    lang = "en"
                else:
                    model = _get_faster_whisper_model(model_name)
                    segments, info = model.transcribe(audio_samples, vad_filter=False)
                    text = " ".join(seg.text.strip() for seg in segments if seg.text).strip()
                    lang = getattr(info, "language", "en") or "en"
            else:
                import whisper

                model = whisper.load_model(model_name)
                result = model.transcribe(tmp_path)
                text = (result.get("text") or "").strip()
                lang = result.get("language") or "en"

            if text:
                return TranscribeResponse(
                    transcript=text,
                    language=lang,
                    mode="whisper",
                    filename=filename,
                    sizeBytes=size_bytes,
                    note=f"Transcribed locally using {backend} ({model_name}).",
                )
            fallback_note = "No clear speech was detected in the uploaded audio."
        except Exception as exc:
            fallback_note = f"Whisper could not decode this audio file ({exc})."
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
    else:
        fallback_note = (
            "Local Whisper STT backend is unavailable in this environment. "
            "Install faster-whisper or use Chrome/Edge live microphone transcription."
        )

    if clean_fallback:
        return TranscribeResponse(
            transcript=clean_fallback,
            language="en",
            mode="client_transcript",
            filename=filename,
            sizeBytes=size_bytes,
            note=f"{fallback_note} Using browser speech transcript supplied with audio.",
        )

    raise TranscriptionUnavailableError(
        f"{fallback_note} Please upload a clear speech audio file (.wav, .mp3, .webm, .m4a, .ogg) "
        "or paste/review the transcript directly."
    )
