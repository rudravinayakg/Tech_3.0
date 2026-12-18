import apiClient from './api';
import { runDemoRiskAnalysis } from './riskService';

/**
 * Live Monitoring Service
 *
 * Proposed Backend Endpoints (Member 2 - Node.js/Express):
 * - POST /sessions/start -> { sourceType, deviceInfo } => { session }
 * - POST /sessions/stop  -> { sessionId } => { ok: true }
 * - POST /analysis/audio -> FormData(audio, sessionId, fallbackTranscript)
 */

export async function startMonitoringSession({ sourceType = 'microphone', deviceInfo = '' } = {}) {
  try {
    const { data } = await apiClient.post('/sessions/start', { sourceType, deviceInfo });
    return { session: data.session || data, isDemo: false };
  } catch (err) {
    if (!err.isNetworkError) throw err;
    return {
      session: {
        id: `demo-session-${Date.now()}`,
        sourceType,
        startedAt: new Date().toISOString(),
        status: 'active',
      },
      isDemo: true,
    };
  }
}

export async function stopMonitoringSession(sessionId) {
  if (!sessionId) return { ok: true };
  try {
    const { data } = await apiClient.post('/sessions/stop', { sessionId });
    return data;
  } catch {
    return { ok: true, isDemo: true };
  }
}

export async function submitAudioForAnalysis(
  file,
  { sessionId, fallbackTranscript = '', faceContext = null } = {}
) {
  const isOfflineDemoSession = localStorage.getItem('dacs_demo') === 'true';
  if (isOfflineDemoSession) {
    const cleanTranscript = String(fallbackTranscript || '').trim();
    if (!cleanTranscript) {
      const err = new Error(
        'No live backend is connected in Demo Mode and no browser speech transcript was captured. Please speak clearly or paste text on the right.'
      );
      err.status = 422;
      throw err;
    }
    const analysis = runDemoRiskAnalysis(cleanTranscript, faceContext);
    return {
      incidentId: `demo-inc-${Date.now()}`,
      transcription: {
        transcript: cleanTranscript,
        language: 'en',
        mode: 'browser_speech_demo',
      },
      analysis,
      alert: null,
      isDemo: true,
    };
  }

  const form = new FormData();
  form.append('audio', file);
  if (sessionId) form.append('sessionId', sessionId);
  if (fallbackTranscript) form.append('fallbackTranscript', fallbackTranscript);
  form.append('source', 'audio_upload');
  if (faceContext && (faceContext.faceRiskScore !== undefined || faceContext.emblemRiskScore !== undefined)) {
    if (faceContext.faceRiskScore !== undefined && faceContext.faceRiskScore !== null) {
      form.append('faceRiskScore', String(Math.round(Number(faceContext.faceRiskScore))));
    }
    if (faceContext.emblemRiskScore !== undefined && faceContext.emblemRiskScore !== null) {
      form.append('emblemRiskScore', String(Math.round(Number(faceContext.emblemRiskScore))));
    }
    if (Array.isArray(faceContext.faceReasons) && faceContext.faceReasons.length > 0) {
      form.append('faceReasons', faceContext.faceReasons.join(', '));
    }
  }

  // Never manually override multipart Content-Type; the browser adds the required boundary automatically.
  const { data } = await apiClient.post('/analysis/audio', form, {
    timeout: 60000,
  });
  return data;
}
