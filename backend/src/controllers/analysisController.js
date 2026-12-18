import crypto from 'crypto';
import fs from 'fs';
import { analyzeTextWithAI, transcribeAudioWithAI } from '../services/aiService.js';
import { dataStore } from '../services/dataStore.js';
import { emitToUser } from '../sockets/socketHandler.js';
import { evaluateRiskAndCreateAlert, getRiskTier } from './alertController.js';

function computeAnalysisMetadata(analysis) {
  const categories = Array.isArray(analysis?.detectedCategories) ? analysis.detectedCategories : [];
  const threats = Array.isArray(analysis?.detected_threats) ? analysis.detected_threats : [];

  const confidences = [
    ...categories.map((c) => Number(c?.confidence || 0)),
    ...threats.map((t) => Number(t?.confidence || 0))
  ].filter((n) => Number.isFinite(n) && n > 0);

  const confidenceScore = confidences.length ? Math.max(...confidences) : 0;

  const evidenceSet = new Set();
  for (const c of categories) {
    for (const p of c?.matchedPhrases || []) {
      const clean = String(p || '').trim();
      if (clean) evidenceSet.add(clean);
    }
  }
  for (const t of threats) {
    const ev = String(t?.evidence || '').trim();
    if (ev) evidenceSet.add(ev);
  }

  return {
    confidenceScore: confidences.length ? Number(Math.max(...confidences).toFixed(2)) : null,
    evidence: Array.from(evidenceSet)
  };
}

function mergeCategoryLists(existingCats = [], incomingCats = []) {
  const byKey = new Map();
  for (const cat of [...existingCats, ...incomingCats]) {
    const key = cat?.category || cat?.label;
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, {
        ...cat,
        matchedPhrases: Array.from(new Set(cat.matchedPhrases || []))
      });
    } else {
      byKey.set(key, {
        ...prev,
        confidence: Math.max(Number(prev.confidence || 0), Number(cat.confidence || 0)),
        severity: prev.severity === 'high' || cat.severity === 'high' ? 'high' : prev.severity || cat.severity,
        matchedPhrases: Array.from(new Set([...(prev.matchedPhrases || []), ...(cat.matchedPhrases || [])])),
        explanation: prev.explanation || cat.explanation
      });
    }
  }
  return Array.from(byKey.values());
}

export async function persistAndEmitAnalysis({
  userId,
  sessionId,
  source,
  analysis,
  transcriptionMode = ''
}) {
  let previousMaxRiskScore = 0;
  if (sessionId) {
    const existingSession = await dataStore.getSession({ sessionId, userId });
    previousMaxRiskScore = existingSession?.maxRiskScore || 0;
  }

  const user = userId ? await dataStore.findUserById(userId) : null;
  const shouldSaveTranscript = user ? user.saveTranscripts !== false : true;
  const rawTranscript = String(analysis.transcript || '');
  const storedTranscript = shouldSaveTranscript
    ? rawTranscript
    : '[Transcript omitted per user privacy preference]';

  const contentHash = crypto
    .createHash('sha256')
    .update(`${userId || 'anon'}|${source}|${rawTranscript.trim().toLowerCase()}`)
    .digest('hex');

  const { confidenceScore, evidence } = computeAnalysisMetadata(analysis);
  const existingDuplicate = await dataStore.findRecentDuplicateIncident({
    userId,
    contentHash,
    windowMs: 15000
  });

  const existingSessionIncident =
    !existingDuplicate && sessionId
      ? await dataStore.findActiveSessionIncident({ userId, sessionId })
      : null;

  let incident = existingDuplicate;
  let deduplicated = Boolean(existingDuplicate);
  let sessionUpdated = false;
  let skipAlertDueToLowAfterThreat = false;

  if (!incident && existingSessionIncident) {
    const prevTranscript = String(existingSessionIncident.transcript || '');
    const normalizedIncoming = rawTranscript.trim().toLowerCase();
    const prevEvidenceSet = new Set(
      (existingSessionIncident.evidence || []).map((item) => String(item).trim().toLowerCase())
    );
    const hasNewEvidence = evidence.some((item) => !prevEvidenceSet.has(item.toLowerCase()));
    const isExactRepeatInSession =
      normalizedIncoming &&
      prevTranscript.toLowerCase().includes(normalizedIncoming) &&
      !hasNewEvidence &&
      Number(analysis.riskScore || 0) <= Number(existingSessionIncident.riskScore || 0);

    if (isExactRepeatInSession) {
      incident = existingSessionIncident;
      deduplicated = true;
    } else {
      const mergedScore = Math.max(
        Number(existingSessionIncident.riskScore || 0),
        Number(analysis.riskScore || 0)
      );
      const mergedRiskLevel = mergedScore >= 70 ? 'High' : mergedScore >= 30 ? 'Medium' : 'Low';
      const mergedCategories = mergeCategoryLists(
        existingSessionIncident.detectedCategories,
        analysis.detectedCategories || []
      );
      const mergedEvidence = Array.from(
        new Set([...(existingSessionIncident.evidence || []), ...evidence])
      );
      const mergedConfidence =
        typeof existingSessionIncident.confidenceScore === 'number' ||
        typeof confidenceScore === 'number'
          ? Number(
              Math.max(
                Number(existingSessionIncident.confidenceScore || 0),
                Number(confidenceScore || 0)
              ).toFixed(2)
            )
          : null;
      const mergedTranscript = shouldSaveTranscript
        ? prevTranscript && !prevTranscript.includes(rawTranscript.trim())
          ? `${prevTranscript}\n${rawTranscript}`.trim()
          : prevTranscript || storedTranscript
        : '[Transcript omitted per user privacy preference]';
      const mergedActions = Array.from(
        new Set([
          ...(analysis.recommendedActions || []),
          ...(existingSessionIncident.recommendedActions || [])
        ])
      );

      skipAlertDueToLowAfterThreat =
        Number(existingSessionIncident.riskScore || 0) >= 30 && Number(analysis.riskScore || 0) < 30;

      const useNewNarrative =
        Number(analysis.riskScore || 0) >= Number(existingSessionIncident.riskScore || 0) ||
        hasNewEvidence;

      incident = await dataStore.mergeSessionIncident({
        incidentId: existingSessionIncident.id || existingSessionIncident._id,
        userId,
        updates: {
          transcript: mergedTranscript,
          riskScore: mergedScore,
          riskLevel: mergedRiskLevel,
          confidenceScore: mergedConfidence,
          detectedCategories: mergedCategories,
          evidence: mergedEvidence,
          explanation: useNewNarrative
            ? analysis.explanation || analysis.summary || existingSessionIncident.explanation
            : existingSessionIncident.explanation,
          summary: useNewNarrative
            ? analysis.summary || existingSessionIncident.summary
            : existingSessionIncident.summary,
          overallAssessment:
            analysis.overallAssessment ||
            analysis.overall_assessment ||
            existingSessionIncident.overallAssessment ||
            '',
          status: mergedRiskLevel === 'Low' ? 'safe' : 'flagged',
          contentHash,
          recommendedActions: mergedActions
        }
      });
      sessionUpdated = Boolean(incident && (hasNewEvidence || mergedScore > existingSessionIncident.riskScore));
      if (
        Number(existingSessionIncident.riskScore || 0) >= 30 &&
        !hasNewEvidence &&
        mergedScore <= Number(existingSessionIncident.riskScore || 0)
      ) {
        skipAlertDueToLowAfterThreat = true;
      }
    }
  }

  if (!incident) {
    incident = await dataStore.createIncident({
      userId,
      sessionId: sessionId || undefined,
      source,
      transcript: storedTranscript,
      riskScore: analysis.riskScore,
      riskLevel: analysis.riskLevel,
      confidenceScore,
      detectedCategories: analysis.detectedCategories || [],
      evidence,
      explanation: analysis.explanation || analysis.summary || '',
      summary: analysis.summary || '',
      overallAssessment: analysis.overallAssessment || analysis.overall_assessment || '',
      transcriptionMode,
      status: analysis.riskLevel === 'Low' ? 'safe' : 'flagged',
      contentHash,
      recommendedActions: analysis.recommendedActions || []
    });
  }

  if (sessionId) {
    await dataStore.appendSessionChunk({
      sessionId,
      userId,
      text: storedTranscript,
      riskScore: analysis.riskScore,
      riskLevel: analysis.riskLevel,
      source,
      event: 'analysis',
      summary: analysis.summary || ''
    });
  }

  const threatLabels = (incident.detectedCategories || analysis.detectedCategories || []).map((c) => c.label);
  const severityTier = getRiskTier(analysis.riskScore);
  const timestamp = new Date().toISOString();

  emitToUser(userId, 'transcript:update', {
    sessionId: sessionId || null,
    text: rawTranscript,
    source,
    timestamp
  });

  const riskPayload = {
    sessionId: sessionId || null,
    incidentId: String(incident.id || incident._id),
    riskScore: analysis.riskScore,
    riskLevel: analysis.riskLevel,
    confidenceScore,
    evidence,
    explanation: analysis.explanation || analysis.summary || '',
    summary: analysis.summary || '',
    recommendedActions: analysis.recommendedActions || [],
    severityTier,
    threatLabels,
    detectedCategories: analysis.detectedCategories || [],
    transcript: rawTranscript,
    source,
    deduplicated,
    updated: sessionUpdated,
    analysis,
    timestamp
  };

  emitToUser(userId, 'risk:update', riskPayload);
  emitToUser(userId, 'analysis:update', riskPayload);

  const shouldEvaluateAlert =
    !deduplicated && !skipAlertDueToLowAfterThreat && Number(incident.riskScore || 0) >= 30;

  const alert = shouldEvaluateAlert
    ? await evaluateRiskAndCreateAlert({
        userId,
        incident,
        sessionId,
        analysis,
        previousMaxRiskScore,
        evidence: incident.evidence || evidence,
        confidenceScore: incident.confidenceScore ?? confidenceScore,
        source,
        updated: sessionUpdated
      })
    : null;

  return {
    incident,
    alert,
    confidenceScore,
    evidence,
    threatLabels,
    severityTier,
    deduplicated
  };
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
    const { incident, alert, confidenceScore, evidence, threatLabels, severityTier, deduplicated } =
      await persistAndEmitAnalysis({
        userId: req.user.id,
        sessionId,
        source,
        analysis
      });

    return res.json({
      incidentId: String(incident.id || incident._id),
      riskScore: analysis.riskScore,
      riskLevel: analysis.riskLevel,
      confidenceScore,
      evidence,
      severityTier,
      threatLabels,
      analysis,
      alert,
      deduplicated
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
    const { incident, alert, confidenceScore, evidence, threatLabels, severityTier, deduplicated } =
      await persistAndEmitAnalysis({
        userId: req.user.id,
        sessionId,
        source,
        analysis,
        transcriptionMode: transcription.mode || ''
      });

    return res.json({
      incidentId: String(incident.id || incident._id),
      riskScore: analysis.riskScore,
      riskLevel: analysis.riskLevel,
      confidenceScore,
      evidence,
      severityTier,
      threatLabels,
      transcription,
      analysis,
      alert,
      deduplicated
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
