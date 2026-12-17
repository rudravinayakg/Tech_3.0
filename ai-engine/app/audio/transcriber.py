"""Whisper Speech-to-Text wrapper with transparent fallback for lightweight environments."""

import os
import tempfile
from typing import Optional
from app.models.schemas import TranscribeResponse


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


def transcribe_audio_bytes(
    file_bytes: bytes,
    filename: Optional[str] = None,
    fallback_text: Optional[str] = None,
) -> TranscribeResponse:
    """
    Transcribe uploaded audio using Whisper if installed and ffmpeg is available.
    Otherwise falls back cleanly to client-provided transcript or a clearly labeled mock response.
    """
    size_bytes = len(file_bytes or b"")
    backend = _detect_whisper_backend()

    if backend and size_bytes > 0:
        suffix = os.path.splitext(filename or "audio.webm")[1] or ".webm"
        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
                tmp.write(file_bytes)
                tmp_path = tmp.name

            model_name = os.getenv("WHISPER_MODEL", "base")
            if backend == "faster_whisper":
                from faster_whisper import WhisperModel

                model = WhisperModel(model_name, device="cpu", compute_type="int8")
                segments, info = model.transcribe(tmp_path)
                text = " ".join(seg.text.strip() for seg in segments).strip()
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
        except Exception as exc:
            # Graceful fallback if ffmpeg or audio codec fails during hackathon demo
            fallback_note = f"Whisper runtime unavailable ({exc}); using fallback."
        else:
            fallback_note = "Whisper returned empty audio; using fallback."
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
    else:
        fallback_note = (
            "Whisper package/model not installed in this environment. "
            "Install faster-whisper or openai-whisper + ffmpeg for offline STT."
        )

    if fallback_text and fallback_text.strip():
        return TranscribeResponse(
            transcript=fallback_text.strip(),
            language="en",
            mode="client_transcript",
            filename=filename,
            sizeBytes=size_bytes,
            note=f"{fallback_note} Using browser speech transcript supplied with audio.",
        )

    # Sample fallback text so hackathon testers can verify end-to-end audio upload pipeline
    demo_transcript = (
        "This is a sample fallback transcript for uploaded audio. "
        "I am calling from cyber crime headquarters. Do not disconnect this call and transfer Rs 25,000 immediately or face arrest."
    )
    return TranscribeResponse(
        transcript=demo_transcript,
        language="en",
        mode="fallback_mock",
        filename=filename,
        sizeBytes=size_bytes,
        note=f"{fallback_note} Returned labeled demo fallback transcript.",
    )
