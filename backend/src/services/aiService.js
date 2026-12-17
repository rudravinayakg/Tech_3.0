import fs from 'fs';

const getAiUrl = () => process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000';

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
  const riskLevel = score >= 65 ? 'High' : score >= 30 ? 'Medium' : 'Low';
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

export async function analyzeTextWithAI(text, source = 'text_input') {
  const aiUrl = `${getAiUrl()}/ai/analyze`;
  try {
    const response = await fetch(aiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, source }),
      signal: AbortSignal.timeout(8000)
    });

    if (!response.ok) {
      const errBody = await response.text();
      throw new Error(`AI service returned ${response.status}: ${errBody}`);
    }
    return await response.json();
  } catch (err) {
    if (process.env.USE_MOCK_AI_FALLBACK === 'false') {
      throw err;
    }
    console.warn(`[AI] FastAPI unavailable (${err.message}). Using local mock AI fallback.`);
    return localMockAnalyze(text);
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
      signal: AbortSignal.timeout(25000)
    });

    if (!response.ok) {
      const errBody = await response.text();
      throw new Error(`AI transcribe returned ${response.status}: ${errBody}`);
    }
    return await response.json();
  } catch (err) {
    if (process.env.USE_MOCK_AI_FALLBACK === 'false') {
      throw err;
    }
    console.warn(`[AI] FastAPI transcribe unavailable (${err.message}). Using fallback transcript.`);
    return {
      transcript:
        fallbackText?.trim() ||
        'I am calling from cyber crime branch. Do not disconnect this call and transfer Rs 25,000 immediately or you will be arrested.',
      language: 'en',
      mode: fallbackText?.trim() ? 'client_transcript' : 'fallback_mock',
      filename: originalName,
      note: 'Backend mock transcription fallback (Python AI service offline).'
    };
  }
}
