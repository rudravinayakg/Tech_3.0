import fs from 'fs';
import { analyzeTextWithAI, transcribeAudioWithAI } from '../services/aiService.js';
import { dataStore } from '../services/dataStore.js';
import { emitToUser } from '../sockets/socketHandler.js';
import { evaluateRiskAndCreateAlert, getRiskTier } from './alertController.js';

export async function persistAndEmitAnalysis({ userId, sessionId, source, analysis }) {
  let previousMaxRiskScore = 0;
  if (sessionId) {
    const existingSession = await dataStore.getSession({ sessionId, userId });
    previousMaxRiskScore = existingSession?.maxRiskScore || 0;
  }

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
      riskScore: analysis.riskScore,
      riskLevel: analysis.riskLevel,
      source,
      event: 'analysis',
      summary: analysis.summary || ''
    });
  }

  const threatLabels = (analysis.detectedCategories || []).map((c) => c.label);
  const severityTier = getRiskTier(analysis.riskScore);
  const timestamp = new Date().toISOString();

  emitToUser(userId, 'transcript:update', {
    sessionId: sessionId || null,
    text: analysis.transcript,
    source,
    timestamp
  });

  const riskPayload = {
    sessionId: sessionId || null,
    incidentId: String(incident.id || incident._id),
    riskScore: analysis.riskScore,
    riskLevel: analysis.riskLevel,
    severityTier,
    threatLabels,
    detectedCategories: analysis.detectedCategories || [],
    transcript: analysis.transcript,
    analysis,
    timestamp
  };

  emitToUser(userId, 'risk:update', riskPayload);
  emitToUser(userId, 'analysis:update', riskPayload);

  const alert = await evaluateRiskAndCreateAlert({
    userId,
    incident,
    sessionId,
    analysis,
    previousMaxRiskScore
  });

  return { incident, alert, threatLabels, severityTier };
}

export async function analyzeText(req, res, next) {
  try {
    const { text, source = 'text_input', sessionId, faceRiskScore, emblemRiskScore, faceReasons } =
      req.body || {};
    if (!text || !String(text).trim()) {
      return res.status(400).json({ error: 'text is required for analysis.' });
    }

    const hasVisual =
      (faceRiskScore !== undefined && faceRiskScore !== null) ||
      (emblemRiskScore !== undefined && emblemRiskScore !== null);
    const faceContext = hasVisual ? { faceRiskScore, emblemRiskScore, faceReasons } : null;
    const analysis = await analyzeTextWithAI(String(text).trim(), source, faceContext);
    const { incident, alert, threatLabels, severityTier } = await persistAndEmitAnalysis({
      userId: req.user.id,
      sessionId,
      source,
      analysis
    });

    return res.json({
      incidentId: String(incident.id || incident._id),
      riskScore: analysis.riskScore,
      riskLevel: analysis.riskLevel,
      severityTier,
      threatLabels,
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

    const {
      sessionId,
      fallbackTranscript,
      source = 'audio_upload',
      faceRiskScore,
      emblemRiskScore,
      faceReasons
    } = req.body || {};
    const transcription = await transcribeAudioWithAI(
      file.path,
      file.originalname,
      file.mimetype,
      fallbackTranscript
    );

    const parsedFaceReasons =
      typeof faceReasons === 'string'
        ? faceReasons.split(',').map((s) => s.trim()).filter(Boolean)
        : Array.isArray(faceReasons)
        ? faceReasons
        : [];
    const hasVisual =
      (faceRiskScore !== undefined && faceRiskScore !== null) ||
      (emblemRiskScore !== undefined && emblemRiskScore !== null);
    const faceContext = hasVisual
      ? {
          faceRiskScore: faceRiskScore !== undefined ? Number(faceRiskScore) : undefined,
          emblemRiskScore: emblemRiskScore !== undefined ? Number(emblemRiskScore) : undefined,
          faceReasons: parsedFaceReasons
        }
      : null;
    const analysis = await analyzeTextWithAI(transcription.transcript, source, faceContext);
    const { incident, alert, threatLabels, severityTier } = await persistAndEmitAnalysis({
      userId: req.user.id,
      sessionId,
      source,
      analysis
    });

    return res.json({
      incidentId: String(incident.id || incident._id),
      riskScore: analysis.riskScore,
      riskLevel: analysis.riskLevel,
      severityTier,
      threatLabels,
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

export async function analyzeVoice(req, res, next) {
  if (req.body && !req.body.source) {
    req.body.source = 'voice_chunk';
  }
  return analyzeAudio(req, res, next);
}
