import fs from 'fs';

const getAiUrl = () =>
  String(process.env.AI_SERVICE_URL || process.env.AI_ENGINE_URL || 'http://127.0.0.1:8000').replace(
    /\/+$/,
    ''
  );

export async function checkAiHealth() {
  try {
    const response = await fetch(`${getAiUrl()}/ai/health`, {
      signal: AbortSignal.timeout(3000)
    });
    if (!response.ok) {
      return { reachable: false, whisperAvailable: false };
    }
    const data = await response.json();
    return {
      reachable: data?.status === 'ok',
      whisperAvailable: Boolean(data?.whisperAvailable),
      transcriptionMode: data?.transcriptionMode || 'unknown'
    };
  } catch {
    return { reachable: false, whisperAvailable: false };
  }
}

/**
 * Local mock fallback used ONLY when the Python AI FastAPI service is offline
 * and USE_MOCK_AI_FALLBACK=true so frontend/backend teams can develop independently.
 */
function localMockAnalyze(text) {
  const lower = text.toLowerCase();
  const isBenignPoliceNews =
    /\bthe police arrested\b|\byesterday\b|\bnewspaper\b|\bmovie\b/.test(lower) &&
    !/\bi am\b|\btransfer\b|\botp\b|\bdo not disconnect\b|\byou will be arrested\b/.test(lower);

  if (isBenignPoliceNews) {
    return {
      transcript: text,
      normalizedText: text.trim(),
      riskScore: 8,
      riskLevel: 'Low',
      isCoercionDetected: false,
      summary: 'No coercion detected (benign third-person/reporting context). [Mock AI Fallback]',
      scoreNote: 'Heuristic risk severity index (0-100), not a statistical probability of fraud.',
      contextSignals: ['Mock fallback detected third-person reporting context.'],
      detectedCategories: [],
      recommendedActions: [
        'No immediate coercion patterns detected.',
        'Stay cautious with unsolicited callers requesting money or personal details.'
      ]
    };
  }

  const detectedCategories = [];
  let score = 5;

  const rules = [
    {
      category: 'police_govt_impersonation',
      label: 'Fake Police / Government Authority',
      regex: /\b(i am|this is|calling from).{0,25}(police|inspector|cyber\s*crime|customs|trai)\b/i,
      weight: 24,
      confidence: 0.86,
      severity: 'high',
      explanation: 'Speaker claims law-enforcement or government authority.'
    },
    {
      category: 'cbi_ed_authority_claim',
      label: 'Fake CBI / ED / NCB Authority Claim',
      regex: /\b(cbi|enforcement directorate|ed officer|money laundering|aadhaar)\b/i,
      weight: 26,
      confidence: 0.88,
      severity: 'high',
      explanation: 'References federal investigative agencies or fabricated money-laundering charges.'
    },
    {
      category: 'arrest_imprisonment_threat',
      label: 'Threat of Arrest or Imprisonment',
      regex: /\b(you will be arrested|digital arrest|arrest warrant|jail)\b/i,
      weight: 26,
      confidence: 0.9,
      severity: 'high',
      explanation: 'Threatens arrest or detention against the recipient.'
    },
    {
      category: 'credential_otp_request',
      label: 'Request for OTP / PIN / Banking Credentials',
      regex: /\b(otp|upi pin|cvv|password|screen share|anydesk)\b/i,
      weight: 28,
      confidence: 0.89,
      severity: 'high',
      explanation: 'Requests banking credentials or OTP.'
    },
    {
      category: 'financial_demand',
      label: 'Financial Transfer / Escrow Demand',
      regex: /\b(transfer|send|pay|deposit)\b.{0,25}\b(money|rs|inr|rupees|fine|escrow|safe account)\b/i,
      weight: 28,
      confidence: 0.89,
      severity: 'high',
      explanation: 'Demands money transfer or verification deposit.'
    },
    {
      category: 'call_isolation_instruction',
      label: 'Instruction Not to Disconnect Call',
      regex: /\b(do not disconnect|don't hang up|stay on (?:the )?(?:video )?call)\b/i,
      weight: 20,
      confidence: 0.85,
      severity: 'high',
      explanation: 'Pressures victim to stay continuously on call.'
    },
    {
      category: 'social_isolation_instruction',
      label: 'Instruction Not to Contact Family / Others',
      regex: /\b(do not tell|don't inform|not to contact).{0,20}\b(anyone|family|parents|friends)\b/i,
      weight: 20,
      confidence: 0.85,
      severity: 'high',
      explanation: 'Attempts to isolate victim from trusted contacts.'
    }
  ];

  for (const r of rules) {
    const match = text.match(r.regex);
    if (match) {
      score += Math.round(r.weight * r.confidence);
      detectedCategories.push({
        category: r.category,
        label: r.label,
        confidence: r.confidence,
        severity: r.severity,
        matchedPhrases: [match[0]],
        explanation: r.explanation
      });
    }
  }

  score = Math.min(100, score);
  const riskLevel = score >= 70 ? 'High' : score >= 30 ? 'Medium' : 'Low';
  return {
    transcript: text,
    normalizedText: text.trim(),
    riskScore: score,
    riskLevel,
    isCoercionDetected: score >= 30,
    summary:
      riskLevel === 'High'
        ? 'WARNING: High-risk digital arrest or coercion pattern detected. [Mock AI Fallback]'
        : riskLevel === 'Medium'
        ? 'Suspicious pressure detected. Verify independently. [Mock AI Fallback]'
        : 'Low risk detected. [Mock AI Fallback]',
    scoreNote: 'Heuristic risk severity index (0-100), not a statistical probability of fraud.',
    contextSignals: ['Computed via backend mock AI fallback (Python AI service unreachable).'],
    detectedCategories,
    recommendedActions:
      riskLevel === 'High'
        ? [
            'Do not transfer money.',
            'Do not share OTP or banking details.',
            'Independently verify the caller.',
            'Contact a trusted person.'
          ]
        : ['Verify independently before sharing personal or financial information.']
  };
}

async function parseAiError(response, fallbackMessage) {
  const errBody = await response.text().catch(() => '');
  let detail = '';
  try {
    const parsed = JSON.parse(errBody);
    detail = parsed?.detail || parsed?.error || '';
  } catch {
    detail = errBody;
  }
  const err = new Error(detail || `${fallbackMessage} (HTTP ${response.status})`);
  err.status = response.status >= 400 && response.status < 500 ? response.status : 503;
  return err;
}

function applyFaceFusion(result, faceContext) {
  if (
    !faceContext ||
    ((faceContext.faceRiskScore === undefined || faceContext.faceRiskScore === null) &&
      (faceContext.emblemRiskScore === undefined || faceContext.emblemRiskScore === null))
  ) {
    return result;
  }
  const faceScore = Math.max(0, Math.min(100, Number(faceContext.faceRiskScore || 0)));
  const emblemScore = Math.max(0, Math.min(100, Number(faceContext.emblemRiskScore || 0)));
  const combinedVisualScore = Math.max(faceScore, emblemScore);
  const faceReasons = Array.isArray(faceContext.faceReasons) ? faceContext.faceReasons : [];
  const baseScore = Math.max(0, Math.min(100, Number(result.riskScore || 0)));

  if (baseScore < 30) {
    return {
      ...result,
      faceAuthenticity: { faceRiskScore: faceScore, emblemRiskScore: emblemScore, applied: false, reasons: [] }
    };
  }

  const fusedScore = Math.min(100, baseScore + Math.round(combinedVisualScore * 0.18));
  const riskLevel = fusedScore >= 70 ? 'High' : fusedScore >= 30 ? 'Medium' : 'Low';
  return {
    ...result,
    riskScore: fusedScore,
    riskLevel,
    faceAuthenticity: { faceRiskScore: faceScore, emblemRiskScore: emblemScore, applied: true, reasons: faceReasons }
  };
}

export async function analyzeTextWithAI(text, source = 'text_input', faceContext = null) {
  const aiUrl = `${getAiUrl()}/ai/analyze`;
  const payload = { text, source };
  if (faceContext) {
    if (faceContext.faceRiskScore !== undefined && faceContext.faceRiskScore !== null) {
      payload.faceRiskScore = faceContext.faceRiskScore;
    }
    if (faceContext.emblemRiskScore !== undefined && faceContext.emblemRiskScore !== null) {
      payload.emblemRiskScore = faceContext.emblemRiskScore;
    }
    if (Array.isArray(faceContext.faceReasons)) {
      payload.faceReasons = faceContext.faceReasons;
    }
  }

  try {
    const response = await fetch(aiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw await parseAiError(response, 'AI analysis failed');
    }
    const parsed = await response.json();
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Number.isFinite(Number(parsed.riskScore ?? parsed.risk_score))
    ) {
      const invalidErr = new Error('AI detection service returned an invalid analysis payload.');
      invalidErr.status = 502;
      throw invalidErr;
    }
    return parsed;
  } catch (err) {
    const mockDisabled =
      process.env.USE_MOCK_AI_FALLBACK === 'false' ||
      (process.env.NODE_ENV === 'production' && process.env.USE_MOCK_AI_FALLBACK !== 'true');
    if (mockDisabled || (err.status && err.status < 500)) {
      if (!err.status) {
        const unavailableErr = new Error(
          'AI detection service is currently unavailable. Ensure the Python AI engine is running on port 8000 and retry.'
        );
        unavailableErr.status = 503;
        throw unavailableErr;
      }
      throw err;
    }
    console.warn(`[AI] FastAPI unavailable (${err.message}). Using local mock AI fallback.`);
    return applyFaceFusion(localMockAnalyze(text), faceContext);
  }
}

export async function transcribeAudioWithAI(filePath, originalName, mimetype, fallbackText) {
  const aiUrl = `${getAiUrl()}/ai/transcribe`;
  try {
    const buffer = fs.readFileSync(filePath);
    const form = new FormData();
    const blob = new Blob([buffer], { type: mimetype || 'audio/webm' });
    form.append('audio', blob, originalName || 'recording.webm');
    if (fallbackText) {
      form.append('fallback_text', fallbackText);
    }

    const response = await fetch(aiUrl, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(60000)
    });

    if (!response.ok) {
      throw await parseAiError(response, 'Audio transcription failed');
    }
    return await response.json();
  } catch (err) {
    if (err.status && err.status < 500) {
      throw err;
    }
    if (process.env.USE_MOCK_AI_FALLBACK !== 'true') {
      const unavailableErr = new Error(
        'Audio transcription service is currently unavailable. Ensure the Python AI engine is running and retry.'
      );
      unavailableErr.status = err.status || 503;
      throw unavailableErr;
    }
    if (fallbackText?.trim()) {
      console.warn(`[AI] FastAPI transcribe unavailable (${err.message}). Using client transcript.`);
      return {
        transcript: fallbackText.trim(),
        language: 'en',
        mode: 'client_transcript',
        filename: originalName,
        note: 'Using browser speech transcript while offline AI test mode is active.'
      };
    }
    const missingErr = new Error('No speech transcript available and Python AI service is offline.');
    missingErr.status = 503;
    throw missingErr;
  }
}
