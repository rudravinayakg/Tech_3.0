/**
 * On-device browser Face Movement & Expression Analyzer.
 *
 * Uses the browser FaceDetector API when available and falls back to an on-canvas
 * skin-tone + facial-zone luminance/motion estimator. Frames remain strictly in memory.
 */

const ANALYSIS_WIDTH = 160;
const ANALYSIS_HEIGHT = 120;
const WINDOW_MS = 12000;
const HISTORY_LIMIT = 24;

const REASON_MESSAGES = {
  LOW_BLINK: 'The caller is blinking abnormally infrequently.',
  FROZEN_EXPRESSION: 'The caller\'s facial expression remains unnaturally frozen.',
  STATIC_FACE: 'The caller\'s head and facial features show almost no natural movement (possible photo or loop).',
  ARTIFACTS: 'Visual face-boundary flicker or unnatural head-pose jitter detected.',
};

function clamp(val, min = 0, max = 1) {
  return Math.max(min, Math.min(max, val));
}

function variance(values) {
  if (!values || values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
}

function isSkinPixel(r, g, b) {
  if (r <= 60 || g <= 35 || b <= 20) return false;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  return r > g && r > b && maxC - minC > 12 && Math.abs(r - g) > 10;
}

function detectSkinRoi(rgba, width, height) {
  let sumX = 0;
  let sumY = 0;
  let count = 0;
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  // Scan central 85% region first to avoid border noise
  const xStart = Math.floor(width * 0.08);
  const xEnd = Math.floor(width * 0.92);
  const yStart = Math.floor(height * 0.06);
  const yEnd = Math.floor(height * 0.94);

  for (let y = yStart; y < yEnd; y += 2) {
    for (let x = xStart; x < xEnd; x += 2) {
      const idx = (y * width + x) * 4;
      if (isSkinPixel(rgba[idx], rgba[idx + 1], rgba[idx + 2])) {
        sumX += x;
        sumY += y;
        count += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const totalSampled = ((xEnd - xStart) / 2) * ((yEnd - yStart) / 2);
  const skinRatio = count / Math.max(1, totalSampled);
  if (skinRatio < 0.035 || count < 25) {
    return null;
  }

  const cx = sumX / count / width;
  const cy = sumY / count / height;
  const rawW = (maxX - minX) / width;
  const rawH = (maxY - minY) / height;
  const w = clamp(Math.max(0.22, rawW * 0.9), 0.18, 0.72);
  const h = clamp(Math.max(0.28, rawH * 0.9), 0.22, 0.82);

  return {
    x: clamp(cx - w / 2, 0.02, 0.98 - w),
    y: clamp(cy - h / 2, 0.02, 0.98 - h),
    width: w,
    height: h,
    cx,
    cy,
    mode: 'RegionROI',
  };
}

function zoneStats(luma, width, height, box, y0Frac, y1Frac, x0Frac = 0.2, x1Frac = 0.8) {
  const x0 = Math.max(0, Math.floor((box.x + box.width * x0Frac) * width));
  const x1 = Math.min(width - 1, Math.ceil((box.x + box.width * x1Frac) * width));
  const y0 = Math.max(0, Math.floor((box.y + box.height * y0Frac) * height));
  const y1 = Math.min(height - 1, Math.ceil((box.y + box.height * y1Frac) * height));

  let sum = 0;
  let edgeSum = 0;
  let count = 0;
  let minVal = 255;
  let maxVal = 0;

  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const val = luma[y * width + x];
      sum += val;
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
      if (x > x0 && y > y0) {
        const dx = Math.abs(val - luma[y * width + (x - 1)]);
        const dy = Math.abs(val - luma[(y - 1) * width + x]);
        edgeSum += (dx + dy) * 0.5;
      }
      count += 1;
    }
  }

  if (count === 0) {
    return { mean: 0, edge: 0, contrast: 0 };
  }
  return {
    mean: sum / count / 255,
    edge: edgeSum / count / 255,
    contrast: (maxVal - minVal) / 255,
  };
}

export class FaceMotionAnalyzer {
  constructor() {
    this.canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (this.canvas) {
      this.canvas.width = ANALYSIS_WIDTH;
      this.canvas.height = ANALYSIS_HEIGHT;
    }
    this.ctx = this.canvas ? this.canvas.getContext('2d', { willReadFrequently: true }) : null;
    this.nativeDetector =
      typeof window !== 'undefined' && 'FaceDetector' in window
        ? new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 })
        : null;
    this.reset();
  }

  reset() {
    this.prevLuma = null;
    this.prevBox = null;
    this.window = [];
    this.mouthHistory = [];
    this.movementHistory = [];
    this.blinkTimestamps = [];
    this.eyeDipActive = false;
    this.baselineEyeEdge = null;
  }

  async analyzeVideoFrame(videoEl, timestampMs = performance.now()) {
    if (!this.ctx || !videoEl || videoEl.readyState < 2 || !videoEl.videoWidth || !videoEl.videoHeight) {
      return null;
    }

    this.ctx.drawImage(videoEl, 0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
    const frame = this.ctx.getImageData(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
    const rgba = frame.data;
    const totalPixels = ANALYSIS_WIDTH * ANALYSIS_HEIGHT;
    const luma = new Float32Array(totalPixels);

    for (let i = 0; i < totalPixels; i += 1) {
      const p = i * 4;
      luma[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
    }

    // 1. Locate largest face (native FaceDetector if supported, else skin/ROI detector)
    let box = null;
    if (this.nativeDetector) {
      try {
        const faces = await this.nativeDetector.detect(this.canvas);
        if (faces && faces.length > 0) {
          const largest = faces.reduce((best, cur) =>
            cur.boundingBox.width * cur.boundingBox.height >
            best.boundingBox.width * best.boundingBox.height
              ? cur
              : best
          );
          const bb = largest.boundingBox;
          const x = clamp(bb.x / ANALYSIS_WIDTH, 0, 0.95);
          const y = clamp(bb.y / ANALYSIS_HEIGHT, 0, 0.95);
          const w = clamp(bb.width / ANALYSIS_WIDTH, 0.08, 1 - x);
          const h = clamp(bb.height / ANALYSIS_HEIGHT, 0.08, 1 - y);
          box = { x, y, width: w, height: h, cx: x + w / 2, cy: y + h / 2, mode: 'FaceDetector' };
        }
      } catch {
        // Fallback smoothly to ROI detector
      }
    }

    if (!box) {
      box = detectSkinRoi(rgba, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
    }

    if (!box) {
      this.prevLuma = luma;
      this.prevBox = null;
      return this._buildResult({
        faceDetected: false,
        detectorMode: this.nativeDetector ? 'FaceDetector' : 'RegionROI',
        bbox: null,
      });
    }

    // 2. Compute frame-to-frame motion inside face ROI & boundary flicker
    let faceMotion = 0;
    let boundaryFlicker = 0;
    if (this.prevLuma) {
      const x0 = Math.floor(box.x * ANALYSIS_WIDTH);
      const x1 = Math.min(ANALYSIS_WIDTH - 1, Math.ceil((box.x + box.width) * ANALYSIS_WIDTH));
      const y0 = Math.floor(box.y * ANALYSIS_HEIGHT);
      const y1 = Math.min(ANALYSIS_HEIGHT - 1, Math.ceil((box.y + box.height) * ANALYSIS_HEIGHT));
      let motionSum = 0;
      let motionCount = 0;
      let edgeDiffSum = 0;
      let edgeCount = 0;

      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          const diff = Math.abs(luma[y * ANALYSIS_WIDTH + x] - this.prevLuma[y * ANALYSIS_WIDTH + x]) / 255;
          const isBorder = x <= x0 + 2 || x >= x1 - 2 || y <= y0 + 2 || y >= y1 - 2;
          if (isBorder) {
            edgeDiffSum += diff;
            edgeCount += 1;
          } else {
            motionSum += diff;
            motionCount += 1;
          }
        }
      }
      faceMotion = motionCount > 0 ? motionSum / motionCount : 0;
      boundaryFlicker = edgeCount > 0 ? edgeDiffSum / edgeCount : 0;
    }

    const dx = this.prevBox ? box.cx - this.prevBox.cx : 0;
    const dy = this.prevBox ? box.cy - this.prevBox.cy : 0;
    const centroidShift = Math.hypot(dx, dy);
    const movementIntensity = clamp(centroidShift * 6.5 + faceMotion * 4.5, 0, 1);

    let headDirection = 'Centered';
    if (dx > 0.014) headDirection = 'Moving Right';
    else if (dx < -0.014) headDirection = 'Moving Left';
    else if (dy > 0.014) headDirection = 'Nodding Down';
    else if (dy < -0.014) headDirection = 'Tilting Up';

    // 3. Extract anatomical expression zones (brow, eye, mouth)
    const browStats = zoneStats(luma, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, box, 0.16, 0.34, 0.22, 0.78);
    const eyeStats = zoneStats(luma, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, box, 0.32, 0.50, 0.18, 0.82);
    const mouthStats = zoneStats(luma, ANALYSIS_WIDTH, ANALYSIS_HEIGHT, box, 0.64, 0.88, 0.26, 0.74);

    // Track eye-zone blink dips relative to rolling baseline
    if (this.baselineEyeEdge === null) {
      this.baselineEyeEdge = eyeStats.edge;
    } else {
      this.baselineEyeEdge = this.baselineEyeEdge * 0.92 + eyeStats.edge * 0.08;
    }
    const eyeDipRatio = this.baselineEyeEdge > 0.01 ? eyeStats.edge / this.baselineEyeEdge : 1.0;
    if (eyeDipRatio < 0.78 && !this.eyeDipActive) {
      this.eyeDipActive = true;
      this.blinkTimestamps.push(timestampMs);
    } else if (eyeDipRatio >= 0.86) {
      this.eyeDipActive = false;
    }

    const mouthOpenness = clamp(mouthStats.edge * 4.5 + mouthStats.contrast * 0.35, 0, 1);
    const browTension = clamp(browStats.edge * 5.0, 0, 1);
    const smileScore = clamp((mouthStats.contrast - browStats.edge * 0.7) * 1.4, 0, 1);

    // Push into rolling 12-second window
    this.window.push({
      timestamp: timestampMs,
      movementIntensity,
      faceMotion,
      boundaryFlicker,
      mouthOpenness,
      browTension,
      smileScore,
      eyeEdge: eyeStats.edge,
      dx,
      dy,
    });

    const cutoff = timestampMs - WINDOW_MS;
    while (this.window.length > 0 && this.window[0].timestamp < cutoff) {
      this.window.shift();
    }
    while (this.blinkTimestamps.length > 0 && this.blinkTimestamps[0] < cutoff) {
      this.blinkTimestamps.shift();
    }

    this.mouthHistory.push(mouthOpenness);
    if (this.mouthHistory.length > HISTORY_LIMIT) this.mouthHistory.shift();
    this.movementHistory.push(movementIntensity);
    if (this.movementHistory.length > HISTORY_LIMIT) this.movementHistory.shift();

    this.prevLuma = luma;
    this.prevBox = box;

    return this._buildResult({
      faceDetected: true,
      detectorMode: box.mode,
      bbox: { x: box.x, y: box.y, width: box.width, height: box.height },
      headDirection,
      latestMouthOpenness: mouthOpenness,
      latestMovement: movementIntensity,
      browTension,
      smileScore,
    });
  }

  _buildResult({
    faceDetected,
    detectorMode,
    bbox,
    headDirection = 'Centered',
    latestMouthOpenness = 0,
    latestMovement = 0,
    browTension = 0,
    smileScore = 0,
  }) {
    if (!faceDetected || this.window.length === 0) {
      return {
        faceDetected: false,
        detectorMode,
        bbox: null,
        faceRiskScore: 0,
        reasonTags: [],
        humanReasons: [],
        movementLevel: 'No Face',
        movementIntensity: 0,
        headDirection: 'No Face',
        expressionState: 'No Face Detected',
        expressionVariance: 0,
        blinkCount: 0,
        blinkRatePerMin: 0,
        latestMouthOpenness: 0,
        mouthHistory: [...this.mouthHistory],
        movementHistory: [...this.movementHistory],
        windowFrames: this.window.length,
      };
    }

    const spanSec = Math.max(
      1,
      (this.window[this.window.length - 1].timestamp - this.window[0].timestamp) / 1000
    );
    const avgMovement =
      this.window.reduce((sum, item) => sum + item.movementIntensity, 0) / this.window.length;
    const avgFlicker =
      this.window.reduce((sum, item) => sum + item.boundaryFlicker, 0) / this.window.length;

    const mouthVar = variance(this.window.map((w) => w.mouthOpenness));
    const browVar = variance(this.window.map((w) => w.browTension));
    const smileVar = variance(this.window.map((w) => w.smileScore));
    const expressionVariance = Math.max(mouthVar, browVar, smileVar);

    const blinkCount = this.blinkTimestamps.length;
    const blinkRatePerMin = Number(((blinkCount / spanSec) * 60).toFixed(1));

    const reasonTags = [];
    let riskScore = 0;

    if (spanSec >= 8 && blinkRatePerMin < 5) {
      reasonTags.push('LOW_BLINK');
      riskScore += 25;
    }

    if (this.window.length >= 10 && spanSec >= 4 && expressionVariance < 0.0012) {
      reasonTags.push('FROZEN_EXPRESSION');
      riskScore += 25;
    }

    if (this.window.length >= 12 && spanSec >= 6 && avgMovement < 0.025 && expressionVariance < 0.0015) {
      reasonTags.push('STATIC_FACE');
      riskScore += 25;
    }

    if (avgFlicker > 0.22 || avgMovement > 0.68) {
      reasonTags.push('ARTIFACTS');
      riskScore += 25;
    }

    let movementLevel = 'Natural';
    if (reasonTags.includes('ARTIFACTS')) movementLevel = 'Erratic / Jittery';
    else if (avgMovement < 0.025) movementLevel = 'Static';

    let expressionState = 'Neutral / Calm';
    if (reasonTags.includes('FROZEN_EXPRESSION')) {
      expressionState = 'Frozen / Flat';
    } else if (browTension > 0.42 && mouthOpennessSlope(this.window) < 0.1) {
      expressionState = 'Tense / Furrowed';
    } else if (latestMouthOpenness > 0.34 || mouthVar > 0.006) {
      expressionState = 'Speaking / Jaw Active';
    } else if (smileScore > 0.45) {
      expressionState = 'Expressive / Smiling';
    }

    const cappedRisk = Math.min(100, Math.max(0, riskScore));
    const humanReasons = reasonTags.map((tag) => REASON_MESSAGES[tag]).filter(Boolean);

    return {
      faceDetected: true,
      detectorMode,
      bbox,
      faceRiskScore: cappedRisk,
      reasonTags,
      humanReasons,
      movementLevel,
      movementIntensity: Number(avgMovement.toFixed(3)),
      latestMovement: Number(latestMovement.toFixed(3)),
      headDirection,
      expressionState,
      expressionVariance: Number(expressionVariance.toFixed(5)),
      blinkCount,
      blinkRatePerMin,
      latestMouthOpenness: Number(latestMouthOpenness.toFixed(3)),
      mouthHistory: [...this.mouthHistory],
      movementHistory: [...this.movementHistory],
      windowFrames: this.window.length,
    };
  }
}

function mouthOpennessSlope(window) {
  if (window.length < 3) return 0;
  const recent = window.slice(-4);
  return Math.max(...recent.map((w) => w.mouthOpenness)) - Math.min(...recent.map((w) => w.mouthOpenness));
}
