import { useCallback, useEffect, useRef, useState } from 'react';
import { FaceMotionAnalyzer } from '../monitoring/faceMotionAnalyzer';

const INITIAL_METRICS = {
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

    const isRisky = metrics.faceRiskScore >= 40;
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
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(x, pillY, textWidth + 14, 22);
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label, x + 7, pillY + 15);
  }
}

export function useFaceMonitor() {
  const videoRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const objectUrlRef = useRef(null);
  const timerRef = useRef(null);
  const analyzerRef = useRef(null);

  const [isActive, setIsActive] = useState(false);
  const [sourceMode, setSourceMode] = useState(''); // 'webcam' | 'screen' | 'video_file' | ''
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState(INITIAL_METRICS);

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
    setIsActive(false);
    setSourceMode('');
  }, []);

  const stopFaceMonitor = useCallback(() => {
    cleanupMedia();
    analyzerRef.current?.reset();
    setMetrics(INITIAL_METRICS);
  }, [cleanupMedia]);

  const startLoop = useCallback(() => {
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
          setMetrics(res);
          drawHudOverlay(overlayCanvasRef.current, videoRef.current, res);
        }
      } finally {
        busy = false;
      }
    }, 250);
  }, []);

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
      setSourceMode('webcam');
      setIsActive(true);
      startLoop();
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
  }, [cleanupMedia, startLoop]);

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
      setSourceMode('screen');
      setIsActive(true);
      startLoop();
      return true;
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Screen sharing was cancelled or blocked.');
      }
      cleanupMedia();
      return false;
    }
  }, [cleanupMedia, startLoop, stopFaceMonitor]);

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
        setSourceMode('video_file');
        setIsActive(true);
        startLoop();
        return true;
      } catch (err) {
        setError(err?.message || 'Could not play the selected video file.');
        cleanupMedia();
        return false;
      }
    },
    [cleanupMedia, startLoop]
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
