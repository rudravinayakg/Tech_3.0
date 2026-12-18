FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    WHISPER_MODE=auto \
    WHISPER_MODEL=tiny \
    ENABLE_ML_CLASSIFIER=true

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Pre-cache lightweight Whisper STT weights so first audio upload never times out
ARG PRELOAD_WHISPER=true
RUN if [ "$PRELOAD_WHISPER" = "true" ]; then \
      python -c "from faster_whisper import WhisperModel; WhisperModel('${WHISPER_MODEL}', device='cpu', compute_type='int8')"; \
    fi

COPY app ./app
COPY artifacts ./artifacts
COPY data ./data

EXPOSE 8000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
