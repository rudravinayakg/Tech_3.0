/**
 * Audio stream analyzer helper for computing live mic volume levels
 * during explicit user-started monitoring sessions.
 */
export function createAudioLevelMonitor(stream, onLevel) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return () => {};
  }

  const audioCtx = new AudioCtx();
  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  source.connect(analyser);

  const dataArray = new Uint8Array(analyser.frequencyBinCount);
  let rafId = null;

  function tick() {
    analyser.getByteFrequencyData(dataArray);
    const avg = dataArray.reduce((sum, v) => sum + v, 0) / dataArray.length;
    const normalized = Math.min(100, Math.round((avg / 128) * 100));
    onLevel(normalized);
    rafId = requestAnimationFrame(tick);
  }

  tick();

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    source.disconnect();
    audioCtx.close().catch(() => {});
  };
}
