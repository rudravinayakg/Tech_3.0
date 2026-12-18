/**
 * Audio stream analyzer helper for computing live mic volume levels
 * during explicit user-started monitoring sessions.
 */
export function createAudioLevelMonitor(stream, onLevel) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return () => {};
  }

  let audioCtx;
  let source;
  let rafId = null;

  try {
    audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    function tick() {
      analyser.getByteFrequencyData(dataArray);
      const avg = dataArray.reduce((sum, v) => sum + v, 0) / dataArray.length;
      const normalized = Math.min(100, Math.round((avg / 128) * 100));
      onLevel(normalized);
      rafId = requestAnimationFrame(tick);
    }

    tick();
  } catch {
    return () => {};
  }

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    try {
      source?.disconnect();
    } catch {
      // ignore
    }
    audioCtx?.close().catch(() => {});
  };
}
