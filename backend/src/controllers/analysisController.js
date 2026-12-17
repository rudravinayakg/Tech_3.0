import fs from 'fs';
import { analyzeTextWithAI, transcribeAudioWithAI } from '../services/aiService.js';
import { dataStore } from '../services/dataStore.js';
import { emitToUser } from '../sockets/socketHandler.js';

async function persistAndEmitAnalysis({ userId, sessionId, source, analysis }) {
  const incident = await dataStore.createIncident({
    userId,
    sessionId: sessionId || undefined,
    source,
    transcript: analysis.transcript,
    riskScore: analysis.riskScore,
    riskLevel: analysis.riskLevel,
    detectedCategories: analysis.detectedCategories || [],
    recommendedActions: analysis.recommendedActions || []
  });

  if (sessionId) {
    await dataStore.appendSessionChunk({
      sessionId,
      userId,
      text: analysis.transcript,
      riskScore: analysis.riskScore
    });
  }

  emitToUser(userId, 'transcript:update', {
    sessionId: sessionId || null,
    text: analysis.transcript,
    source,
    timestamp: new Date().toISOString()
  });

  emitToUser(userId, 'risk:update', {
    sessionId: sessionId || null,
    incidentId: String(incident.id || incident._id),
    riskScore: analysis.riskScore,
    riskLevel: analysis.riskLevel,
    detectedCategories: analysis.detectedCategories || [],
    analysis
  });

  let alert = null;
  if (analysis.riskLevel === 'High' || analysis.riskScore >= 65) {
    const labels = (analysis.detectedCategories || []).map((c) => c.label);
    alert = await dataStore.createAlert({
      userId,
      incidentId: incident.id || incident._id,
      title: 'WARNING: POSSIBLE DIGITAL ARREST SCAM',
      riskScore: analysis.riskScore,
      riskLevel: analysis.riskLevel,
      detectedLabels: labels,
      recommendedActions: analysis.recommendedActions || []
    });

    emitToUser(userId, 'alert:triggered', {
      alertId: String(alert.id || alert._id),
      incidentId: String(incident.id || incident._id),
      title: alert.title,
      riskScore: alert.riskScore,
      riskLevel: alert.riskLevel,
      detectedLabels: labels,
      recommendedActions: alert.recommendedActions
    });
  }

  return { incident, alert };
}

export async function analyzeText(req, res, next) {
  try {
    const { text, source = 'text_input', sessionId } = req.body || {};
    if (!text || !String(text).trim()) {
      return res.status(400).json({ error: 'text is required for analysis.' });
    }

    const analysis = await analyzeTextWithAI(String(text).trim(), source);
    const { incident, alert } = await persistAndEmitAnalysis({
      userId: req.user.id,
      sessionId,
      source,
      analysis
    });

    return res.json({
      incidentId: String(incident.id || incident._id),
      analysis,
      alert
    });
  } catch (err) {
    emitToUser(req.user?.id, 'error:occurred', { code: 'ANALYSIS_ERROR', message: err.message });
    return next(err);
  }
}

export async function analyzeAudio(req, res, next) {
  const file = req.file;
  try {
    if (!file) {
      return res.status(400).json({ error: 'Audio file field "audio" is required.' });
    }

    const { sessionId, fallbackTranscript, source = 'audio_upload' } = req.body || {};
    const transcription = await transcribeAudioWithAI(
      file.path,
      file.originalname,
      file.mimetype,
      fallbackTranscript
    );

    const analysis = await analyzeTextWithAI(transcription.transcript, source);
    const { incident, alert } = await persistAndEmitAnalysis({
      userId: req.user.id,
      sessionId,
      source,
      analysis
    });

    return res.json({
      incidentId: String(incident.id || incident._id),
      transcription,
      analysis,
      alert
    });
  } catch (err) {
    emitToUser(req.user?.id, 'error:occurred', { code: 'AUDIO_ANALYSIS_ERROR', message: err.message });
    return next(err);
  } finally {
    if (file?.path && fs.existsSync(file.path)) {
      fs.unlink(file.path, () => {});
    }
  }
}
