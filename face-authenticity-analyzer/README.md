# Face Authenticity Analyzer (SHIELD AI Add-On Module)

On-device, privacy-preserving face authenticity analyzer for detecting deepfake/spoofed video callers during live digital arrest calls.

## Architecture Overview
- **Frame Source (`face_analyzer/frame_source.py`):**
  - `ScreenCaptureFrameSource` samples 2–5 fps from the caller's video call screen capture (`MediaProjection` on Android or desktop screen capture).
  - `OptionalFrontCameraSource` is **disabled by default** and only requests camera access when `enable_user_distress_camera` is enabled AND explicit user consent is granted.
- **On-Device Face Analysis (`face_analyzer/analyzer.py`):**
  - Selects the largest face per frame (ignores frames with no face).
  - Computes rolling 12-second window metrics: EAR blink rate (`LOW_BLINK`, `REGULAR_BLINK`), blendshape expression variance (`FROZEN_EXPRESSION`), lip-audio Pearson correlation (`LIP_SYNC_MISMATCH`), and boundary flicker / head-pose jitter (`ARTIFACTS`).
  - Supports MediaPipe Face Landmarker (468 landmarks + blendshapes) via `MediaPipeLandmarkerAdapter`.
- **Fusion (`face_analyzer/fusion.py`):**
  - Blends `FaceRiskScore` into the existing coercion risk score at a small weight (`0.18` / 18%).
  - **Never triggers the full-screen warning alone**—only raises the score when scam language is already detected (`base_coercion_score >= 30`).
- **Privacy & Performance (`face_analyzer/pipeline.py`):**
  - Frames stay strictly in memory and are dereferenced immediately after analysis (`packet.frame = None`).
  - Background worker thread drops frames if processing falls behind.
- **Calibration (`config.json`):**
  - All normal-person baseline thresholds (15–20 blinks/min, lip-audio correlation threshold, fusion weight) are configurable in `config.json`.

## Setup & Tests
```bash
cd face-authenticity-analyzer
python -m unittest discover -s tests -v
```

## Limitations & False Positives
- These signals are **heuristic indicators**, not forensic deepfake proof.
- Poor lighting, heavy video compression, low frame rates (< 2 fps), occlusions (hands/glasses), or audio-video network lag on cellular calls can cause false positives (`LOW_BLINK`, `LIP_SYNC_MISMATCH`, or `ARTIFACTS`).
- That is why `FaceRiskScore` is weighted at 18% and **cannot** trigger a full-screen scam warning without corroborating scam language from the speech pipeline.
