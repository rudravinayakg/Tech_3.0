import apiClient from './api';

/**
 * AI Risk Detection Service (Member 3 - AI/ML Integration Point)
 *
 * Expected AI/ML Result Contract:
 * {
 *   "transcript": "Sample conversation",
 *   "riskScore": 85,
 *   "riskLevel": "HIGH", // "LOW" | "MEDIUM" | "HIGH"
 *   "suspiciousPhrases": ["Pay immediately", "You will be arrested"],
 *   "explanation": "Threatening language and urgent payment demand",
 *   "recommendations": ["Do not transfer money", "Contact a trusted person"]
 * }
 *
 * Proposed Backend Endpoint (Member 2 + Member 3):
 * - POST /analysis/text -> { text, source, sessionId } => { analysis, alert, incidentId }
 *
 * IMPORTANT: When the AI/ML backend is offline, this service returns clearly labeled
 * demonstration results so the UI can be tested end-to-end without misrepresenting
 * simple demo rules as real AI intelligence.
 */

export const DEMO_SAMPLE_CASES = [
  {
    id: 'case-low',
    label: 'Case 1: Normal Conversation (Low Risk)',
    transcript: 'Hello, how are you?',
  },
  {
    id: 'case-medium',
    label: 'Case 2: Suspicious Investigation Claim (Medium Risk)',
    transcript: 'Your bank account is under police investigation.',
  },
  {
    id: 'case-high',
    label: 'Case 3: Digital Arrest & Coercion (High Risk)',
    transcript: 'Pay immediately or you will be arrested. Do not tell anyone.',
  },
];

/**
 * Normalize any AI/backend response into a consistent frontend model.
 */
export function normalizeRiskResult(raw, fallbackTranscript = '') {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid AI analysis response received.');
  }

  const rawScoreCandidate = raw?.riskScore ?? raw?.risk_score;
  if (rawScoreCandidate !== undefined && rawScoreCandidate !== null && !Number.isFinite(Number(rawScoreCandidate))) {
    throw new Error('Invalid risk score received from AI analysis service.');
  }
  const score = Math.max(0, Math.min(100, Number(rawScoreCandidate ?? 0)));
  const rawLevel = String(raw?.riskLevel || raw?.risk_level || '').toUpperCase();
  const riskLevel =
    rawLevel === 'HIGH' || rawLevel === 'MEDIUM' || rawLevel === 'LOW'
      ? rawLevel
      : score >= 70
      ? 'HIGH'
      : score >= 30
      ? 'MEDIUM'
      : 'LOW';

  const detectedCategories = Array.isArray(raw?.detectedCategories) ? raw.detectedCategories : [];
  const detectedThreats = Array.isArray(raw?.detected_threats) ? raw.detected_threats : [];

  const confCandidates = [
    raw?.confidenceScore,
    raw?.confidence,
    ...detectedCategories.map((cat) => cat?.confidence),
    ...detectedThreats.map((threat) => threat?.confidence),
  ]
    .map((val) => (val === null || val === undefined ? NaN : Number(val)))
    .filter((num) => Number.isFinite(num) && num >= 0 && num <= 1);
  const confidenceScore = confCandidates.length ? Number(Math.max(...confCandidates).toFixed(2)) : null;

  const phraseSet = new Set();
  const addPhrase = (val) => {
    const clean = String(val || '').trim();
    if (clean) phraseSet.add(clean);
  };

  if (Array.isArray(raw?.suspiciousPhrases)) {
    raw.suspiciousPhrases.forEach(addPhrase);
  }
  if (Array.isArray(raw?.detectedLabels)) {
    raw.detectedLabels.forEach(addPhrase);
  }
  if (Array.isArray(raw?.evidence)) {
    raw.evidence.forEach(addPhrase);
  }
  detectedCategories.forEach((cat) => {
    if (Array.isArray(cat?.matchedPhrases)) {
      cat.matchedPhrases.forEach(addPhrase);
    }
  });
  detectedThreats.forEach((threat) => {
    if (threat?.evidence) addPhrase(threat.evidence);
  });

  const recs =
    Array.isArray(raw?.recommendations) && raw.recommendations.length > 0
      ? raw.recommendations
      : Array.isArray(raw?.recommendedActions) && raw.recommendedActions.length > 0
      ? raw.recommendedActions
      : defaultRecommendations(riskLevel);

  return {
    incidentId: raw?.incidentId || null,
    sessionId: raw?.sessionId || null,
    transcript: raw?.transcript || fallbackTranscript,
    riskScore: score,
    riskLevel,
    confidenceScore,
    overallAssessment: raw?.overallAssessment || raw?.overall_assessment || '',
    conversationContext: raw?.conversation_context || raw?.conversationContext || null,
    contextSignals: Array.isArray(raw?.contextSignals) ? raw.contextSignals : [],
    detectedCategories,
    detectedThreats,
    suspiciousPhrases: Array.from(phraseSet),
    scoreNote: raw?.scoreNote || '',
    summary: raw?.summary || '',
    explanation:
      raw?.explanation ||
      raw?.summary ||
      (riskLevel === 'HIGH'
        ? 'High-risk coercion or impersonation pattern detected.'
        : riskLevel === 'MEDIUM'
        ? 'Potentially suspicious authority or financial claim detected.'
        : 'No coercive or digital-arrest scam indicators detected.'),
    recommendations: recs,
    audioTranscription: raw?.audioTranscription || null,
    faceAuthenticity: raw?.faceAuthenticity || null,
    isDemo: Boolean(raw?.isDemo),
    analyzedAt: raw?.analyzedAt || new Date().toISOString(),
  };
}

export function buildThreatWarningPayload({
  analysis,
  alert = null,
  incidentId = null,
  sessionId = null,
  source = 'text_input',
  timestamp = null,
  escalated = false,
} = {}) {
  const sourcePayload = { ...(analysis || {}), ...(alert || {}) };
  const rawScore = sourcePayload.riskScore ?? sourcePayload.risk_score;
  if (!Number.isFinite(Number(rawScore))) {
    return null;
  }

  const normalized = normalizeRiskResult(
    {
      ...analysis,
      ...alert,
      detectedCategories:
        (alert?.detectedCategories?.length ? alert.detectedCategories : analysis?.detectedCategories) || [],
      detected_threats: analysis?.detected_threats || [],
      evidence: (alert?.evidence?.length ? alert.evidence : analysis?.evidence) || [],
      recommendedActions:
        (alert?.recommendedActions?.length ? alert.recommendedActions : analysis?.recommendations) ||
        analysis?.recommendedActions,
      transcript: analysis?.transcript || alert?.transcript || alert?.transcriptExcerpt || '',
    },
    analysis?.transcript || alert?.transcript || alert?.transcriptExcerpt || ''
  );

  if (normalized.riskLevel !== 'HIGH' && normalized.riskLevel !== 'MEDIUM') {
    return null;
  }

  const isHigh = normalized.riskLevel === 'HIGH';
  const labelsFromCats = normalized.detectedCategories
    .map((c) => c?.label || c?.category)
    .filter(Boolean);
  const detectedLabels = Array.from(
    new Set([...(Array.isArray(alert?.detectedLabels) ? alert.detectedLabels : []), ...labelsFromCats])
  );

  const evidence = Array.from(
    new Set([
      ...(Array.isArray(alert?.evidence) ? alert.evidence : []),
      ...(normalized.suspiciousPhrases || []),
    ])
  ).filter(Boolean);

  return {
    id: String(alert?.alertId || alert?.id || alert?._id || `warn-${Date.now()}`),
    alertId: alert?.alertId || alert?.id || alert?._id || null,
    incidentId: incidentId || alert?.incidentId || normalized.incidentId || null,
    sessionId: sessionId || alert?.sessionId || normalized.sessionId || null,
    title: isHigh
      ? 'DANGER — POSSIBLE DIGITAL ARREST / FINANCIAL SCAM'
      : 'WARNING — SUSPICIOUS CONVERSATION DETECTED',
    riskScore: normalized.riskScore,
    riskLevel: normalized.riskLevel,
    confidenceScore: normalized.confidenceScore,
    detectedCategories: normalized.detectedCategories,
    detectedLabels,
    evidence,
    transcript: normalized.transcript,
    explanation: normalized.explanation,
    summary: normalized.summary,
    recommendedActions: normalized.recommendations,
    source: alert?.source || source,
    escalated: Boolean(escalated || alert?.escalated),
    timestamp: timestamp || alert?.timestamp || alert?.createdAt || normalized.analyzedAt,
  };
}

function defaultRecommendations(riskLevel) {
  if (riskLevel === 'HIGH') {
    return [
      'Do not transfer money, share OTPs, or reveal bank/UPI details.',
      'Disconnect the call immediately — real Police/CBI/ED never conduct "digital arrests".',
      'Contact a trusted family member right away to verify the situation.',
      'Report the incident on cybercrime.gov.in or call 1930.',
    ];
  }
  if (riskLevel === 'MEDIUM') {
    return [
      'Verify the caller identity independently via official bank or government numbers.',
      'Do not share Aadhaar, PAN, OTP, or account credentials over phone/video.',
      'Consult a trusted family member before taking any action.',
    ];
  }
  return [
    'Conversation appears safe. Continue staying vigilant against unsolicited calls.',
    'Never share OTPs or transfer money under pressure.',
  ];
}

/**
 * Demonstration-only risk estimator used when AI/ML backend is not connected.
 * Replace or bypass by connecting Member 3's AI/ML endpoint.
 */
export function runDemoRiskAnalysis(transcript, faceContext = null) {
  const text = (transcript || '').trim();
  const lower = text.toLowerCase();

  // Exact demo cases from specification
  if (lower === 'hello, how are you?' || lower === 'hello, how are you') {
    return normalizeRiskResult({
      transcript: text,
      riskScore: 8,
      riskLevel: 'LOW',
      suspiciousPhrases: [],
      explanation: 'Demo result: Friendly greeting with no threat, urgency, or payment demand.',
      recommendations: defaultRecommendations('LOW'),
      isDemo: true,
    });
  }

  if (lower.includes('your bank account is under police investigation')) {
    return normalizeRiskResult({
      transcript: text,
      riskScore: 54,
      riskLevel: 'MEDIUM',
      suspiciousPhrases: ['bank account', 'police investigation'],
      explanation:
        'Demo result: Mentions law enforcement investigation linked to a bank account, a common pretext in impersonation scams.',
      recommendations: defaultRecommendations('MEDIUM'),
      isDemo: true,
    });
  }

  if (
    lower.includes('pay immediately') &&
    (lower.includes('arrested') || lower.includes('do not tell anyone'))
  ) {
    return normalizeRiskResult({
      transcript: text,
      riskScore: 92,
      riskLevel: 'HIGH',
      suspiciousPhrases: ['Pay immediately', 'you will be arrested', 'Do not tell anyone'],
      explanation:
        'Demo result: Combines urgent payment demand, threat of arrest, and secrecy/isolation — classic Digital Arrest coercion.',
      recommendations: defaultRecommendations('HIGH'),
      isDemo: true,
    });
  }

  // General demo heuristic for arbitrary user input
  const rules = [
    { phrase: 'pay immediately', weight: 32 },
    { phrase: 'transfer money', weight: 28 },
    { phrase: 'you will be arrested', weight: 32 },
    { phrase: 'digital arrest', weight: 35 },
    { phrase: 'do not tell anyone', weight: 25 },
    { phrase: 'do not disconnect', weight: 22 },
    { phrase: 'cbi', weight: 20 },
    { phrase: 'police investigation', weight: 25 },
    { phrase: 'money laundering', weight: 25 },
    { phrase: 'aadhaar', weight: 15 },
    { phrase: 'otp', weight: 22 },
    { phrase: 'upi pin', weight: 25 },
    { phrase: 'account will be frozen', weight: 22 },
    { phrase: 'warrant', weight: 22 },
    { phrase: 'bank account', weight: 16 },
  ];

  const matched = [];
  let score = 5;
  for (const rule of rules) {
    if (lower.includes(rule.phrase)) {
      matched.push(rule.phrase);
      score += rule.weight;
    }
  }
  score = Math.min(98, score);

  const riskLevel = score >= 70 ? 'HIGH' : score >= 35 ? 'MEDIUM' : 'LOW';
  const explanation =
    matched.length > 0
      ? `Demo result: Detected ${matched.length} potentially coercive or impersonation indicator(s). Connect AI/ML backend for full NLP scoring.`
      : 'Demo result: No obvious scam indicators found in sample text.';

  let finalScore = score;
  let finalLevel = riskLevel;
  let faceAuthenticity = null;
  if (
    faceContext &&
    (faceContext.faceRiskScore !== undefined && faceContext.faceRiskScore !== null)
  ) {
    const faceScore = Math.max(0, Math.min(100, Number(faceContext.faceRiskScore || 0)));
    const reasons = Array.isArray(faceContext.faceReasons) ? faceContext.faceReasons : [];
    const applied = score >= 30 && faceScore > 0;
    if (applied) {
      finalScore = Math.min(100, score + Math.round(faceScore * 0.18));
      finalLevel = finalScore >= 70 ? 'HIGH' : finalScore >= 35 ? 'MEDIUM' : 'LOW';
    }
    faceAuthenticity = {
      faceRiskScore: faceScore,
      emblemRiskScore: Number(faceContext.emblemRiskScore || 0),
      applied,
      reasons: applied ? reasons : [],
      movementLevel: faceContext.movementLevel || '',
      expressionState: faceContext.expressionState || '',
    };
  }

  return normalizeRiskResult({
    transcript: text,
    riskScore: finalScore,
    riskLevel: finalLevel,
    suspiciousPhrases: matched,
    explanation,
    recommendations: defaultRecommendations(finalLevel),
    faceAuthenticity,
    isDemo: true,
  });
}

/**
 * Analyze conversation text via backend AI endpoint, with demo fallback if backend is offline.
 */
export async function analyzeConversation(
  transcript,
  { source = 'text_input', sessionId, faceContext = null } = {}
) {
  const isOfflineDemoSession = localStorage.getItem('dacs_demo') === 'true';
  if (isOfflineDemoSession) {
    const analysis = runDemoRiskAnalysis(transcript, faceContext);
    return {
      analysis,
      alert: null,
      incidentId: `demo-inc-${Date.now()}`,
      isDemo: true,
    };
  }

  const payload = {
    text: transcript,
    source,
    sessionId,
  };
  if (
    faceContext &&
    (faceContext.faceRiskScore !== undefined || faceContext.emblemRiskScore !== undefined)
  ) {
    if (faceContext.faceRiskScore !== undefined && faceContext.faceRiskScore !== null) {
      payload.faceRiskScore = Math.round(Number(faceContext.faceRiskScore));
    }
    if (faceContext.emblemRiskScore !== undefined && faceContext.emblemRiskScore !== null) {
      payload.emblemRiskScore = Math.round(Number(faceContext.emblemRiskScore));
    }
    if (Array.isArray(faceContext.faceReasons)) {
      payload.faceReasons = faceContext.faceReasons;
    }
  }

  const { data } = await apiClient.post('/analysis/text', payload);
  if (!data || typeof data !== 'object' || (!data.analysis && data.riskScore === undefined)) {
    throw new Error('Malformed analysis response from server.');
  }
  const rawAnalysis = data.analysis || data;
  const normalized = normalizeRiskResult(
    {
      ...rawAnalysis,
      incidentId: data.incidentId || rawAnalysis?.incidentId || null,
      sessionId: sessionId || rawAnalysis?.sessionId || null,
      confidenceScore: data.confidenceScore ?? rawAnalysis?.confidenceScore,
      evidence: data.evidence ?? rawAnalysis?.evidence,
      isDemo: false,
    },
    transcript
  );
  if (faceContext && (faceContext.movementLevel || faceContext.expressionState)) {
    normalized.faceAuthenticity = {
      ...(normalized.faceAuthenticity || {
        faceRiskScore: Math.round(Number(faceContext.faceRiskScore || 0)),
        emblemRiskScore: Math.round(Number(faceContext.emblemRiskScore || 0)),
        applied: false,
        reasons: [],
      }),
      movementLevel: faceContext.movementLevel || '',
      expressionState: faceContext.expressionState || '',
      observedReasons: Array.isArray(faceContext.faceReasons) ? faceContext.faceReasons : [],
    };
  }
  return {
    analysis: normalized,
    alert: data.alert || null,
    incidentId: data.incidentId || null,
    deduplicated: Boolean(data.deduplicated),
    isDemo: false,
  };
}
