import apiClient from './api';

/**
 * Spam Call Detection & Caller Risk Service
 *
 * Proposed Backend Endpoints (Member 2 - Node.js/Express):
 * - GET  /calls/incoming -> { calls: [...] }
 * - POST /calls/check    -> { phoneNumber } => { callResult }
 * - GET  /calls/history  -> { history: [...] }
 * - POST /calls/report   -> { phoneNumber, reason, riskScore } => { ok: true }
 *
 * IMPORTANT MOBILE LIMITATION:
 * A browser-based React app cannot intercept cellular calls or read the native Android dialer.
 * Real incoming call screening requires a native Android CallScreeningService integration.
 * Until connected to Member 2's backend / native bridge, this service provides clearly labeled
 * DEMO simulation and lookup data.
 */

const LOCAL_SPAM_HISTORY_KEY = 'dacs_demo_spam_calls';

export const DEMO_CALL_CASES = {
  safe: {
    id: 'demo-case-safe',
    phoneNumber: '+91 98201 11223',
    callerName: 'Rahul Verma (Verified Contact)',
    riskScore: 10,
    category: 'Safe',
    status: 'SAFE',
    reason: 'DEMO: Known safe caller with no spam or impersonation reports.',
    isDemo: true,
  },
  suspicious: {
    id: 'demo-case-suspicious',
    phoneNumber: '+91 80452 77890',
    callerName: 'Unknown Telemarketer',
    riskScore: 58,
    category: 'Suspicious',
    status: 'SUSPICIOUS',
    reason: 'DEMO: Frequent outbound calls and unverified financial/KYC verification claims.',
    isDemo: true,
  },
  spam: {
    id: 'demo-case-spam',
    phoneNumber: '+91 99104 88321',
    callerName: 'Potential Scam Caller',
    riskScore: 92,
    category: 'Spam',
    status: 'HIGH RISK',
    reason: 'DEMO: Multiple citizen reports for fake Police/CBI "Digital Arrest" coercion.',
    isDemo: true,
  },
};

const INITIAL_DEMO_HISTORY = [
  {
    ...DEMO_CALL_CASES.spam,
    id: 'demo-call-1',
    timestamp: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
    reported: false,
  },
  {
    ...DEMO_CALL_CASES.suspicious,
    id: 'demo-call-2',
    timestamp: new Date(Date.now() - 1000 * 60 * 95).toISOString(),
    reported: false,
  },
  {
    ...DEMO_CALL_CASES.safe,
    id: 'demo-call-3',
    timestamp: new Date(Date.now() - 1000 * 60 * 240).toISOString(),
    reported: false,
  },
];

export function readLocalSpamHistory() {
  try {
    const raw = localStorage.getItem(LOCAL_SPAM_HISTORY_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_SPAM_HISTORY_KEY, JSON.stringify(INITIAL_DEMO_HISTORY));
      return INITIAL_DEMO_HISTORY;
    }
    return JSON.parse(raw);
  } catch {
    return INITIAL_DEMO_HISTORY;
  }
}

export function writeLocalSpamHistory(list) {
  localStorage.setItem(LOCAL_SPAM_HISTORY_KEY, JSON.stringify(list.slice(0, 60)));
}

const ENABLE_CALLS_API = import.meta.env.VITE_ENABLE_CALLS_API === 'true';

export async function getIncomingCallEvents() {
  if (!ENABLE_CALLS_API) {
    return { calls: readLocalSpamHistory().slice(0, 5), isDemo: true };
  }
  try {
    const { data } = await apiClient.get('/calls/incoming');
    return { calls: data.calls || [], isDemo: false };
  } catch (err) {
    if (!err.isNetworkError && err.status !== 404) throw err;
    return { calls: readLocalSpamHistory().slice(0, 5), isDemo: true };
  }
}

export async function getSpamCallHistory() {
  if (!ENABLE_CALLS_API) {
    return { history: readLocalSpamHistory(), isDemo: true };
  }
  try {
    const { data } = await apiClient.get('/calls/history');
    return { history: data.history || [], isDemo: false };
  } catch (err) {
    if (!err.isNetworkError && err.status !== 404) throw err;
    return { history: readLocalSpamHistory(), isDemo: true };
  }
}

export async function checkCallerRisk(phoneNumber) {
  const cleaned = phoneNumber.trim();
  const buildDemoResult = () => {
    const digits = cleaned.replace(/\D/g, '');
    const lastDigit = Number(digits.slice(-1) || 0);

    if (cleaned.includes('99104') || lastDigit >= 8) {
      return {
        ...DEMO_CALL_CASES.spam,
        id: `demo-check-${Date.now()}`,
        phoneNumber: cleaned,
        timestamp: new Date().toISOString(),
        reported: false,
      };
    }
    if (cleaned.includes('80452') || lastDigit >= 4) {
      return {
        ...DEMO_CALL_CASES.suspicious,
        id: `demo-check-${Date.now()}`,
        phoneNumber: cleaned,
        timestamp: new Date().toISOString(),
        reported: false,
      };
    }
    return {
      ...DEMO_CALL_CASES.safe,
      id: `demo-check-${Date.now()}`,
      phoneNumber: cleaned,
      callerName: 'Checked Caller (Demo)',
      timestamp: new Date().toISOString(),
      reported: false,
    };
  };

  if (!ENABLE_CALLS_API) {
    return buildDemoResult();
  }
  try {
    const { data } = await apiClient.post('/calls/check', { phoneNumber: cleaned });
    return { ...(data.callResult || data), isDemo: false };
  } catch (err) {
    if (!err.isNetworkError && err.status !== 404) throw err;
    return buildDemoResult();
  }
}

export async function reportSuspiciousNumber(callRecord) {
  const saveLocalReport = () => {
    const history = readLocalSpamHistory().map((item) =>
      item.id === callRecord.id || item.phoneNumber === callRecord.phoneNumber
        ? { ...item, reported: true }
        : item
    );
    writeLocalSpamHistory(history);
    return {
      ok: true,
      message: `DEMO: Reported ${callRecord.phoneNumber} to local spam registry.`,
      isDemo: true,
    };
  };

  if (!ENABLE_CALLS_API) {
    return saveLocalReport();
  }
  try {
    const { data } = await apiClient.post('/calls/report', {
      phoneNumber: callRecord.phoneNumber,
      reason: callRecord.reason,
      riskScore: callRecord.riskScore,
    });
    return { ...data, isDemo: false };
  } catch (err) {
    if (!err.isNetworkError && err.status !== 404) throw err;
    return saveLocalReport();
  }
}

/**
 * Play a short Web Audio warning chime only when user has enabled alert sound.
 */
export function playWarningSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, ctx.currentTime);
    osc.frequency.setValueAtTime(540, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // ignore audio autoplay restrictions
  }
}
