import { useCallback, useEffect, useRef, useState } from 'react';
import { FaceMotionAnalyzer } from '../monitoring/faceMotionAnalyzer';

export const INITIAL_FACE_METRICS = {
  faceDetected: false,
  detectorMode: 'RegionROI',
  bbox: null,
  faceRiskScore: 0,
  reasonTags: [],
  humanReasons: [],
  movementLevel: 'Inactive',
  movementIntensity: 0,
  headDirection: 'Inactive',
  expressionState: 'Inactive',
  expressionVariance: 0,
  blinkCount: 0,
  blinkRatePerMin: 0,
  latestMouthOpenness: 0,
  mouthHistory: [],
  movementHistory: [],
  windowFrames: 0,
  preserved: false,
  capturedAt: null,
  lastSourceMode: '',
};

function drawHudOverlay(canvas, video, metrics) {
  if (!canvas || !video || !video.videoWidth || !video.videoHeight) return;
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (metrics?.faceDetected && metrics.bbox) {
    const x = metrics.bbox.x * canvas.width;
    const y = metrics.bbox.y * canvas.height;
    const w = metrics.bbox.width * canvas.width;
    const h = metrics.bbox.height * canvas.height;

    const isRisky = metrics.faceRiskScore >= 25 || (metrics.reasonTags?.length || 0) > 0;
    const strokeColor = isRisky ? '#ef4444' : '#22c55e';

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);

    // Subtle brow, eye, and mouth region guides
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.75)';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(x + w * 0.22, y + h * 0.16, w * 0.56, h * 0.18); // Brow
    ctx.strokeRect(x + w * 0.18, y + h * 0.34, w * 0.64, h * 0.16); // Eyes
    ctx.strokeRect(x + w * 0.26, y + h * 0.64, w * 0.48, h * 0.24); // Mouth

    const label = `${metrics.expressionState} | ${metrics.movementLevel}`;
    ctx.font = '600 13px Inter, sans-serif';
    const textWidth = ctx.measureText(label).width;
    const pillY = Math.max(4, y - 26);
    ctx.fillStyle = isRisky ? 'rgba(185, 28, 28, 0.9)' : 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(x, pillY, textWidth + 14, 22);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label, x + 7, pillY + 15);
  }
}

export function useFaceMonitor({
  persistedReport = null,
  onPersistReport = null,
  onClearReport = null,
  onSuspicionAlert = null,
  onActiveChange = null,
} = {}) {
  const videoRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const objectUrlRef = useRef(null);
  const timerRef = useRef(null);
  const analyzerRef = useRef(null);
  const alertedTagsRef = useRef(new Set());
  const sourceModeRef = useRef('');
  const metricsRef = useRef(persistedReport || INITIAL_FACE_METRICS);

  const [isActive, setIsActive] = useState(false);
  const [sourceMode, setSourceMode] = useState(''); // 'webcam' | 'screen' | 'video_file' | ''
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState(() => persistedReport || INITIAL_FACE_METRICS);

  useEffect(() => {
    metricsRef.current = metrics;
  }, [metrics]);

  // If external call cleared persistedReport while video is inactive, reset display to idle
  useEffect(() => {
    if (!isActive && persistedReport === null) {
      setMetrics(INITIAL_FACE_METRICS);
      alertedTagsRef.current.clear();
    }
  }, [isActive, persistedReport]);

  useEffect(() => {
    onActiveChange?.(isActive);
  }, [isActive, onActiveChange]);

  const cleanupMedia = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }
    if (overlayCanvasRef.current) {
      const ctx = overlayCanvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, overlayCanvasRef.current.width, overlayCanvasRef.current.height);
    }
    sourceModeRef.current = '';
    setIsActive(false);
    setSourceMode('');
  }, []);

  const stopFaceMonitor = useCallback(() => {
    const modeAtStop = sourceModeRef.current;
    cleanupMedia();
    analyzerRef.current?.reset();
    // Preserve fetched video metrics until the next call or video check starts
    const prev = metricsRef.current;
    if (!prev || prev.windowFrames === 0) {
      return;
    }
    const preservedSnapshot = {
      ...prev,
      preserved: true,
      capturedAt: prev.capturedAt || new Date().toISOString(),
      lastSourceMode: modeAtStop || prev.lastSourceMode || '',
    };
    metricsRef.current = preservedSnapshot;
    setMetrics(preservedSnapshot);
    onPersistReport?.(preservedSnapshot);
  }, [cleanupMedia, onPersistReport]);

  const beginFreshSession = useCallback(
    (mode) => {
      alertedTagsRef.current.clear();
      onClearReport?.();
      metricsRef.current = INITIAL_FACE_METRICS;
      setMetrics(INITIAL_FACE_METRICS);
      sourceModeRef.current = mode;
      setSourceMode(mode);
      setIsActive(true);
    },
    [onClearReport]
  );

  const startLoop = useCallback(
    (mode) => {
      if (!analyzerRef.current) {
        analyzerRef.current = new FaceMotionAnalyzer();
      } else {
        analyzerRef.current.reset();
      }
      if (timerRef.current) clearInterval(timerRef.current);

      let busy = false;
      timerRef.current = setInterval(async () => {
        if (busy || !videoRef.current) return;
        busy = true;
        try {
          const res = await analyzerRef.current.analyzeVideoFrame(videoRef.current, performance.now());
          if (res) {
            const snapshot = {
              ...res,
              preserved: false,
              capturedAt: new Date().toISOString(),
              lastSourceMode: mode,
            };
            metricsRef.current = snapshot;
            setMetrics(snapshot);
            if (res.windowFrames > 0) {
              onPersistReport?.(snapshot);
            }
            drawHudOverlay(overlayCanvasRef.current, videoRef.current, snapshot);

            const hasSuspicion =
              res.faceDetected && (res.reasonTags.length > 0 || res.faceRiskScore >= 25);
            if (hasSuspicion) {
              const keysToCheck =
                res.reasonTags.length > 0 ? res.reasonTags : ['FACE_SUSPICION'];
              const hasNewTag = keysToCheck.some((tag) => !alertedTagsRef.current.has(tag));
              if (hasNewTag) {
                keysToCheck.forEach((tag) => alertedTagsRef.current.add(tag));
                onSuspicionAlert?.(snapshot);
              }
            }
          }
        } finally {
          busy = false;
        }
      }, 250);
    },
    [onPersistReport, onSuspicionAlert]
  );

  const startWebcam = useCallback(async () => {
    setError('');
    cleanupMedia();
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera capture requires a modern browser on localhost or HTTPS.');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      beginFreshSession('webcam');
      startLoop('webcam');
      return true;
    } catch (err) {
      setError(
        err?.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access or try Share Call Screen / Upload Video.'
          : err?.message || 'Could not access webcam.'
      );
      cleanupMedia();
      return false;
    }
  }, [beginFreshSession, cleanupMedia, startLoop]);

  const startScreenShare = useCallback(async () => {
    setError('');
    cleanupMedia();
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError('Screen capture is unavailable in this browser. Try Webcam or Upload Video.');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 10, max: 15 } },
        audio: false,
      });
      const [track] = stream.getVideoTracks();
      if (track) {
        track.onended = () => {
          stopFaceMonitor();
        };
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      beginFreshSession('screen');
      startLoop('screen');
      return true;
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Screen sharing was cancelled or blocked.');
      }
      cleanupMedia();
      return false;
    }
  }, [beginFreshSession, cleanupMedia, startLoop, stopFaceMonitor]);

  const startVideoFile = useCallback(
    async (file) => {
      if (!file) return false;
      setError('');
      cleanupMedia();
      try {
        const url = URL.createObjectURL(file);
        objectUrlRef.current = url;
        if (videoRef.current) {
          videoRef.current.src = url;
          videoRef.current.loop = true;
          await videoRef.current.play();
        }
        beginFreshSession('video_file');
        startLoop('video_file');
        return true;
      } catch (err) {
        setError(err?.message || 'Could not play the selected video file.');
        cleanupMedia();
        return false;
      }
    },
    [beginFreshSession, cleanupMedia, startLoop]
  );

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, [cleanupMedia]);

  return {
    videoRef,
    overlayCanvasRef,
    isActive,
    sourceMode,
    error,
    metrics,
    startWebcam,
    startScreenShare,
    startVideoFile,
    stopFaceMonitor,
  };
}
