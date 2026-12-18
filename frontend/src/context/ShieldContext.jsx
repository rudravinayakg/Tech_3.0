import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import apiClient, { setUnauthorizedHandler } from '../services/api';
import { fetchCurrentUser, fetchSystemHealth, updateUserPreferences } from '../services/authService';
import { startMonitoringSession, stopMonitoringSession, submitAudioForAnalysis } from '../services/monitoringService';
import { analyzeConversation, buildThreatWarningPayload, normalizeRiskResult } from '../services/riskService';
import {
  addContact,
  deleteContact,
  getContacts,
  sendEmergencyAlert,
  updateContact,
} from '../services/contactService';
import { getIncidents, saveLocalIncident, updateIncidentStatus } from '../services/reportService';
import {
  checkCallerRisk,
  DEMO_CALL_CASES,
  getSpamCallHistory,
  playWarningSound,
  reportSuspiciousNumber,
  writeLocalSpamHistory,
} from '../services/spamCallService';
import { connectSocket, disconnectSocket, emitMonitoringStatus, getSocket } from '../services/socketService';
import { useNotifications } from '../hooks/useNotifications';

const ShieldContext = createContext(null);

function readStoredUser() {
  try {
    const raw = localStorage.getItem('dacs_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function getWarningStorageKey(uid) {
  return `cs_active_warning_${uid || 'anon'}`;
}

function readStoredWarning(uid) {
  try {
    const raw = sessionStorage.getItem(getWarningStorageKey(uid));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStoredWarning(uid, warning) {
  try {
    const key = getWarningStorageKey(uid);
    if (warning) {
      sessionStorage.setItem(key, JSON.stringify(warning));
    } else {
      sessionStorage.removeItem(key);
    }
  } catch {
    // ignore storage quota failures
  }
}

function readStoredFaceReport() {
  try {
    const raw = localStorage.getItem('dacs_last_face_report');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function mergeCategoryArrays(existingCats = [], incomingCats = []) {
  const map = new Map();
  for (const cat of [...existingCats, ...incomingCats]) {
    const key = cat?.category || cat?.label;
    if (!key) continue;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { ...cat, matchedPhrases: Array.from(new Set(cat.matchedPhrases || [])) });
    } else {
      map.set(key, {
        ...prev,
        confidence: Math.max(Number(prev.confidence || 0), Number(cat.confidence || 0)),
        matchedPhrases: Array.from(new Set([...(prev.matchedPhrases || []), ...(cat.matchedPhrases || [])])),
      });
    }
  }
  return Array.from(map.values());
}

function mergeThreatWarnings(prev, incoming) {
  if (!prev) return incoming;
  const prevHigh = prev.riskLevel === 'HIGH';
  const incHigh = incoming.riskLevel === 'HIGH';
  const finalLevel = prevHigh || incHigh ? 'HIGH' : 'MEDIUM';

  // Never downgrade a HIGH risk warning based on a later lower score chunk.
  const finalScore =
    prevHigh && !incHigh
      ? prev.riskScore
      : Math.max(Number(prev.riskScore || 0), Number(incoming.riskScore || 0));

  const mergedEvidence = Array.from(
    new Set([...(prev.evidence || []), ...(incoming.evidence || [])])
  ).filter(Boolean);
  const mergedLabels = Array.from(
    new Set([...(prev.detectedLabels || []), ...(incoming.detectedLabels || [])])
  ).filter(Boolean);
  const mergedCategories = mergeCategoryArrays(prev.detectedCategories, incoming.detectedCategories);
  const mergedActions = Array.from(
    new Set([...(incoming.recommendedActions || []), ...(prev.recommendedActions || [])])
  ).filter(Boolean);

  const prevTx = String(prev.transcript || '').trim();
  const incTx = String(incoming.transcript || '').trim();
  const mergedTranscript =
    incTx && !prevTx.toLowerCase().includes(incTx.toLowerCase())
      ? prevTx
        ? `${prevTx}\n${incTx}`
        : incTx
      : prevTx || incTx;

  const confCandidates = [prev.confidenceScore, incoming.confidenceScore].filter(
    (v) => typeof v === 'number' && Number.isFinite(v)
  );

  return {
    ...prev,
    ...incoming,
    id: incoming.id || prev.id,
    alertId: incoming.alertId || prev.alertId || null,
    incidentId: incoming.incidentId || prev.incidentId || null,
    sessionId: incoming.sessionId || prev.sessionId || null,
    title:
      finalLevel === 'HIGH'
        ? 'DANGER — POSSIBLE DIGITAL ARREST / FINANCIAL SCAM'
        : 'WARNING — SUSPICIOUS CONVERSATION DETECTED',
    riskScore: finalScore,
    riskLevel: finalLevel,
    confidenceScore: confCandidates.length ? Math.max(...confCandidates) : null,
    detectedCategories: mergedCategories,
    detectedLabels: mergedLabels,
    evidence: mergedEvidence,
    transcript: mergedTranscript,
    explanation:
      !prevHigh || incHigh ? incoming.explanation || prev.explanation : prev.explanation,
    summary: !prevHigh || incHigh ? incoming.summary || prev.summary : prev.summary,
    recommendedActions: mergedActions,
    escalated: Boolean((!prevHigh && incHigh) || prev.escalated || incoming.escalated),
    timestamp: incoming.timestamp || prev.timestamp,
  };
}

export function ShieldProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('dacs_token') || '');
  const [user, setUser] = useState(readStoredUser);
  const [isDemoMode, setIsDemoMode] = useState(() => localStorage.getItem('dacs_demo') === 'true');
  const [protectionOn, setProtectionOn] = useState(() => Boolean(readStoredUser()?.protectionEnabled));
  const [protectionBusy, setProtectionBusy] = useState(false);
  const [systemHealth, setSystemHealth] = useState({
    checked: false,
    backendReachable: true,
    aiServiceReachable: true,
    whisperAvailable: false,
    dbConnected: true,
  });
  const [activeSession, setActiveSession] = useState(null);
  const [isMicActive, setIsMicActive] = useState(false);
  const [latestAnalysis, setLatestAnalysis] = useState(null);
  const [transcriptFeed, setTranscriptFeed] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [spamCallHistory, setSpamCallHistory] = useState([]);
  const [activeSpamAlert, setActiveSpamAlert] = useState(null);
  const [spamSoundEnabled, setSpamSoundEnabled] = useState(false);
  const [activeWarning, setActiveWarning] = useState(() => {
    const stored = readStoredUser();
    return readStoredWarning(stored?.id || stored?._id);
  });
  const [lastFaceReport, setLastFaceReportState] = useState(readStoredFaceReport);
  const [isFaceStreamActive, setIsFaceStreamActive] = useState(false);
  const [faceMonitorContext, setFaceMonitorContext] = useState(() => {
    const saved = readStoredFaceReport();
    if (!saved || !saved.faceDetected) return null;
    return {
      faceRiskScore: saved.faceRiskScore,
      faceReasons: saved.humanReasons || [],
      movementLevel: saved.movementLevel,
      expressionState: saved.expressionState,
    };
  });
  const acknowledgedMapRef = useRef(new Map());
  const [privacySettings, setPrivacySettings] = useState(() => {
    const stored = readStoredUser();
    return {
      saveTranscripts: stored?.saveTranscripts !== false,
      notificationsEnabled: stored?.notificationsEnabled !== false,
      storeLocalHistory: true,
      requireEmergencyConfirm: true,
    };
  });
  const micStopperRef = useRef(null);

  const { permission: notifPermission, enableNotifications, notifyScam } = useNotifications();

  const registerMicStopper = useCallback((fn) => {
    micStopperRef.current = fn;
  }, []);

  const refreshSystemHealth = useCallback(async () => {
    if (localStorage.getItem('dacs_demo') === 'true') return null;
    try {
      const data = await fetchSystemHealth();
      setSystemHealth({
        checked: true,
        backendReachable: true,
        aiServiceReachable: Boolean(data?.aiServiceReachable),
        whisperAvailable: Boolean(data?.whisperAvailable),
        dbConnected: data?.dbConnected !== false,
      });
      return data;
    } catch {
      setSystemHealth({
        checked: true,
        backendReachable: false,
        aiServiceReachable: false,
        whisperAvailable: false,
        dbConnected: false,
      });
      return null;
    }
  }, []);

  const userId = user?.id || user?._id || '';

  useEffect(() => {
    if (userId) {
      writeStoredWarning(userId, activeWarning);
    }
  }, [activeWarning, userId]);

  const triggerWarningFromPayload = useCallback(
    ({
      analysis = null,
      alert = null,
      incidentId = null,
      sessionId = null,
      source = 'text_input',
      timestamp = null,
      escalated = false,
      deduplicated = false,
      shouldNotify = true,
    } = {}) => {
      if (deduplicated) return null;

      const candidate = buildThreatWarningPayload({
        analysis,
        alert,
        incidentId,
        sessionId,
        source,
        timestamp,
        escalated,
      });

      if (!candidate) return null;

      const incomingIsHigh = candidate.riskLevel === 'HIGH';
      const ackKeys = [
        candidate.alertId ? `alert:${candidate.alertId}` : null,
        candidate.incidentId ? `inc:${candidate.incidentId}` : null,
        candidate.transcript ? `tx:${candidate.transcript.trim().toLowerCase()}` : null,
      ].filter(Boolean);

      const wasSuppressedByAck = ackKeys.some((key) => {
        const ackLevel = acknowledgedMapRef.current.get(key);
        if (!ackLevel) return false;
        // High-risk alerts are NEVER suppressed by an earlier Medium acknowledgement.
        return ackLevel === 'HIGH' || !incomingIsHigh;
      });

      if (candidate.alertId) {
        setAlerts((prev) => {
          const existingIdx = prev.findIndex(
            (a) => String(a?.alertId || a?.id || a?._id || '') === String(candidate.alertId)
          );
          if (existingIdx !== -1) {
            const copy = [...prev];
            copy[existingIdx] = candidate;
            return copy;
          }
          return [candidate, ...prev].slice(0, 20);
        });
      }

      setActiveWarning((prev) => {
        if (!prev) {
          return wasSuppressedByAck ? null : candidate;
        }
        const prevTx = String(prev.transcript || '').trim().toLowerCase();
        const incTx = String(candidate.transcript || '').trim().toLowerCase();
        const prevEv = new Set((prev.evidence || []).map((e) => String(e).toLowerCase()));
        const hasNewEvidence = (candidate.evidence || []).some(
          (e) => !prevEv.has(String(e).toLowerCase())
        );
        if (
          prev.incidentId &&
          prev.incidentId === candidate.incidentId &&
          prev.riskLevel === candidate.riskLevel &&
          Number(prev.riskScore) === Number(candidate.riskScore) &&
          incTx === prevTx &&
          !hasNewEvidence
        ) {
          return prev;
        }
        return mergeThreatWarnings(prev, candidate);
      });

      if (shouldNotify && !wasSuppressedByAck && privacySettings.notificationsEnabled) {
        notifyScam({
          title: candidate.title,
          body: `Risk Score ${candidate.riskScore}/100 (${candidate.riskLevel})`,
        });
      }

      return candidate;
    },
    [notifyScam, privacySettings.notificationsEnabled]
  );

  const acknowledgeWarning = useCallback(async () => {
    const current = activeWarning;
    if (!current) return;

    const keysToMark = [
      current.alertId ? `alert:${current.alertId}` : null,
      current.incidentId ? `inc:${current.incidentId}` : null,
      current.transcript ? `tx:${current.transcript.trim().toLowerCase()}` : null,
    ].filter(Boolean);
    for (const key of keysToMark) {
      const existing = acknowledgedMapRef.current.get(key);
      acknowledgedMapRef.current.set(
        key,
        existing === 'HIGH' || current.riskLevel === 'HIGH' ? 'HIGH' : 'MEDIUM'
      );
    }

    setActiveWarning(null);
    writeStoredWarning(userId, null);

    if (current.alertId && !token?.startsWith('demo-token-')) {
      setAlerts((prev) =>
        prev.map((a) =>
          String(a?.alertId || a?.id || a?._id || '') === String(current.alertId)
            ? { ...a, acknowledged: true }
            : a
        )
      );
      await apiClient.patch(`/alerts/${current.alertId}/acknowledge`).catch(() => {});
    }
  }, [activeWarning, token, userId]);

  const updateLastFaceReport = useCallback((report) => {
    setLastFaceReportState(report);
    try {
      if (report) {
        localStorage.setItem('dacs_last_face_report', JSON.stringify(report));
      } else {
        localStorage.removeItem('dacs_last_face_report');
      }
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const clearLastFaceReport = useCallback(() => {
    setLastFaceReportState(null);
    setFaceMonitorContext(null);
    try {
      localStorage.removeItem('dacs_last_face_report');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const triggerFaceSuspicionAlert = useCallback(
    (faceReport) => {
      if (!faceReport) return null;
      const riskScore = Math.max(0, Math.min(100, Number(faceReport.faceRiskScore ?? 0)));
      const tags = Array.isArray(faceReport.reasonTags) ? faceReport.reasonTags : [];
      const reasons = Array.isArray(faceReport.humanReasons) ? faceReport.humanReasons : [];
      const alertObj = {
        id: `face-alert-${Date.now()}`,
        title: 'Emergency Alert: Suspicious Face Movement / Expression',
        riskScore,
        riskLevel: riskScore >= 50 ? 'HIGH' : 'MEDIUM',
        detectedLabels: tags,
        reasons,
        movementLevel: faceReport.movementLevel,
        expressionState: faceReport.expressionState,
        isVisualAlert: true,
        createdAt: new Date().toISOString(),
      };
      setAlerts((prev) => [alertObj, ...prev].slice(0, 20));
      setActiveWarning(alertObj);
      playWarningSound();
      notifyScam({
        title: alertObj.title,
        body: reasons[0] || `Face Risk ${riskScore}/100 (${tags.join(', ') || 'Suspicious pattern'})`,
      });
      return alertObj;
    },
    [notifyScam]
  );

  const logout = useCallback(() => {
    micStopperRef.current?.(true);
    setIsMicActive(false);
    localStorage.removeItem('dacs_token');
    localStorage.removeItem('dacs_user');
    localStorage.removeItem('dacs_demo');
    writeStoredWarning(userId, null);
    acknowledgedMapRef.current.clear();
    localStorage.removeItem('dacs_last_face_report');
    setToken('');
    setUser(null);
    setIsDemoMode(false);
    setProtectionOn(false);
    setActiveSession(null);
    setActiveWarning(null);
    setLastFaceReportState(null);
    setFaceMonitorContext(null);
    disconnectSocket();
  }, [userId]);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const refreshData = useCallback(async () => {
    if (!token) return;
    const isDemoToken = token.startsWith('demo-token-');
    const [meRes, healthRes, contactsRes, incidentsRes, alertsRes, spamRes] = await Promise.allSettled([
      isDemoToken ? Promise.resolve(null) : fetchCurrentUser(),
      refreshSystemHealth(),
      getContacts(),
      getIncidents(),
      isDemoToken ? Promise.resolve({ data: { alerts: [] } }) : apiClient.get('/alerts'),
      getSpamCallHistory(),
    ]);

    if (meRes.status === 'fulfilled' && meRes.value) {
      const freshUser = meRes.value;
      const serializedFresh = JSON.stringify(freshUser);
      setUser((prev) => (JSON.stringify(prev) === serializedFresh ? prev : freshUser));
      localStorage.setItem('dacs_user', serializedFresh);
      setProtectionOn(Boolean(freshUser.protectionEnabled));
      setPrivacySettings((prev) => ({
        ...prev,
        saveTranscripts: freshUser.saveTranscripts !== false,
        notificationsEnabled: freshUser.notificationsEnabled !== false,
      }));
    }
    if (contactsRes.status === 'fulfilled') {
      setContacts(contactsRes.value.contacts || []);
    }
    if (incidentsRes.status === 'fulfilled') {
      setIncidents(incidentsRes.value.incidents || []);
    }
    if (alertsRes.status === 'fulfilled' && Array.isArray(alertsRes.value?.data?.alerts)) {
      const fetchedAlerts = alertsRes.value.data.alerts;
      setAlerts(fetchedAlerts);
      setActiveWarning((prev) => {
        if (!prev?.alertId) return prev;
        const matched = fetchedAlerts.find(
          (a) => String(a?.id || a?._id || a?.alertId || '') === String(prev.alertId)
        );
        if (matched?.acknowledged) {
          return null;
        }
        return prev;
      });
    }
    if (spamRes.status === 'fulfilled') {
      setSpamCallHistory(spamRes.value.history || []);
    }
    void healthRes;
  }, [token, refreshSystemHealth]);

  useEffect(() => {
    if (!token || !userId) {
      disconnectSocket();
      return;
    }

    refreshData();

    // Connect Socket.IO only when not in forced offline demo mode
    if (!token.startsWith('demo-token-')) {
      const sock = connectSocket(userId);

      const handleTranscript = (payload) => {
        setTranscriptFeed((prev) => [{ ...payload }, ...prev].slice(0, 30));
      };
      const handleRisk = (payload) => {
        if (!payload || (payload.analysis === undefined && payload.riskScore === undefined)) return;
        try {
          const normalized = normalizeRiskResult(
            {
              ...(payload.analysis || payload),
              incidentId: payload.incidentId || payload.analysis?.incidentId,
              sessionId: payload.sessionId || payload.analysis?.sessionId,
              confidenceScore: payload.confidenceScore ?? payload.analysis?.confidenceScore,
              evidence: payload.evidence ?? payload.analysis?.evidence,
            },
            payload.transcript || ''
          );
          setLatestAnalysis(normalized);

          if (normalized.riskLevel === 'HIGH' || normalized.riskLevel === 'MEDIUM') {
            triggerWarningFromPayload({
              analysis: normalized,
              incidentId: payload.incidentId || normalized.incidentId,
              sessionId: payload.sessionId || normalized.sessionId,
              source: payload.source || 'live_monitoring',
              timestamp: payload.timestamp,
              deduplicated: Boolean(payload.deduplicated),
              shouldNotify: false,
            });
          }
        } catch {
          // ignore malformed socket analysis frames safely without crashing dashboard
        }
      };
      const handleAlert = (payload) => {
        if (!payload) return;
        triggerWarningFromPayload({
          analysis: null,
          alert: payload,
          incidentId: payload.incidentId || null,
          sessionId: payload.sessionId || null,
          source: payload.source || 'live_monitoring',
          timestamp: payload.timestamp,
          escalated: Boolean(payload.escalated),
          shouldNotify: true,
        });
        refreshData();
      };

      sock.on('live-transcript', handleTranscript);
      sock.on('transcript:update', handleTranscript);
      sock.on('risk-alert', handleAlert);
      sock.on('alert:triggered', handleAlert);
      sock.on('alert:escalated', handleAlert);
      sock.on('risk:update', handleRisk);
      sock.on('analysis:update', handleRisk);
      sock.on('monitoring-status', (payload) => {
        if (typeof payload?.active === 'boolean') {
          setProtectionOn(payload.active);
        }
      });

      const handleIncomingOrSpamCall = (payload) => {
        if (!payload) return;
        const callRecord = {
          id: payload.id || `call-${Date.now()}`,
          phoneNumber: payload.phoneNumber || 'Unknown Number',
          callerName: payload.callerName || 'Unknown Caller',
          riskScore: Number(payload.riskScore ?? 0),
          category: payload.category || (payload.riskScore >= 70 ? 'Spam' : payload.riskScore >= 35 ? 'Suspicious' : 'Safe'),
          status: payload.status || (payload.riskScore >= 70 ? 'HIGH RISK' : payload.riskScore >= 35 ? 'SUSPICIOUS' : 'SAFE'),
          reason: payload.reason || 'Flagged by caller risk engine.',
          timestamp: payload.timestamp || new Date().toISOString(),
          isDemo: Boolean(payload.isDemo),
        };
        setSpamCallHistory((prev) => [callRecord, ...prev]);
        if (callRecord.category === 'Spam' || callRecord.riskScore >= 70) {
          setActiveSpamAlert(callRecord);
        }
      };

      sock.on('incoming-call', handleIncomingOrSpamCall);
      sock.on('spam-alert', handleIncomingOrSpamCall);
      sock.on('caller-risk-update', handleIncomingOrSpamCall);

      return () => disconnectSocket();
    }
  }, [token, userId, refreshData, triggerWarningFromPayload]);

  const saveAuth = useCallback((authData) => {
    localStorage.setItem('dacs_token', authData.token);
    localStorage.setItem('dacs_user', JSON.stringify(authData.user));
    localStorage.setItem('dacs_demo', authData.isDemo ? 'true' : 'false');
    setToken(authData.token);
    setUser(authData.user);
    setIsDemoMode(Boolean(authData.isDemo));
    setProtectionOn(Boolean(authData.user?.protectionEnabled));
    setPrivacySettings((prev) => ({
      ...prev,
      saveTranscripts: authData.user?.saveTranscripts !== false,
      notificationsEnabled: authData.user?.notificationsEnabled !== false,
    }));
  }, []);

  const toggleProtection = useCallback(
    async (nextEnabled) => {
      setProtectionBusy(true);
      try {
        if (!token?.startsWith('demo-token-')) {
          const res = await updateUserPreferences({ protectionEnabled: nextEnabled });
          const updatedUser = res.user;
          setUser(updatedUser);
          localStorage.setItem('dacs_user', JSON.stringify(updatedUser));
          setProtectionOn(Boolean(updatedUser.protectionEnabled));
        } else {
          setProtectionOn(Boolean(nextEnabled));
        }

        if (nextEnabled) {
          await refreshSystemHealth();
          if (privacySettings.notificationsEnabled && notifPermission === 'default') {
            await enableNotifications();
          }
        } else {
          micStopperRef.current?.(true);
          setIsMicActive(false);
          if (activeSession) {
            await stopMonitoringSession(activeSession?.id || activeSession?._id).catch(() => {});
            emitMonitoringStatus({ active: false, sessionId: activeSession?.id });
            setActiveSession(null);
          }
        }
        return true;
      } finally {
        setProtectionBusy(false);
      }
    },
    [
      token,
      activeSession,
      privacySettings.notificationsEnabled,
      notifPermission,
      enableNotifications,
      refreshSystemHealth,
    ]
  );

  const updatePrivacyPreferences = useCallback(
    async (updates) => {
      setPrivacySettings((prev) => ({ ...prev, ...updates }));
      if (!token?.startsWith('demo-token-')) {
        const res = await updateUserPreferences(updates);
        if (res?.user) {
          setUser(res.user);
          localStorage.setItem('dacs_user', JSON.stringify(res.user));
        }
      }
    },
    [token]
  );

  const startMonitoring = useCallback(
    async (sourceType = 'microphone') => {
      if (!isFaceStreamActive) {
        clearLastFaceReport();
      }
      const res = await startMonitoringSession({
        sourceType,
        deviceInfo: navigator.userAgent.slice(0, 80),
      });
      setActiveSession(res.session);
      const sessionId = res.session?.id || res.session?._id;
      const sock = getSocket();
      if (sock?.connected && sessionId) {
        sock.emit('session:join', { sessionId });
      }
      emitMonitoringStatus({ active: true, sessionId });
      return res.session;
    },
    [clearLastFaceReport, isFaceStreamActive]
  );

  const stopMonitoring = useCallback(async () => {
    const sid = activeSession?.id || activeSession?._id;
    await stopMonitoringSession(sid);
    const sock = getSocket();
    if (sock?.connected && sid) {
      sock.emit('session:leave', { sessionId: sid });
    }
    emitMonitoringStatus({ active: false, sessionId: sid });
    setActiveSession(null);
  }, [activeSession]);

  const stopMonitoringFromWarning = useCallback(async () => {
    micStopperRef.current?.(true);
    setIsMicActive(false);
    const sid = activeSession?.id || activeSession?._id || activeWarning?.sessionId;
    if (sid) {
      await stopMonitoringSession(sid).catch(() => {});
      const sock = getSocket();
      if (sock?.connected) {
        sock.emit('session:leave', { sessionId: sid });
      }
      emitMonitoringStatus({ active: false, sessionId: sid });
    }
    setActiveSession(null);
  }, [activeSession, activeWarning]);

  const analyzeText = useCallback(
    async (text, source = 'text_input', overrideFaceContext = null) => {
      const sessionId = activeSession?.id || activeSession?._id || null;
      const effectiveFaceContext = overrideFaceContext || faceMonitorContext;
      const res = await analyzeConversation(text, {
        source,
        sessionId,
        faceContext: effectiveFaceContext,
      });
      setLatestAnalysis(res.analysis);

      if (res.isDemo && privacySettings.storeLocalHistory) {
        const localInc = {
          id: res.incidentId || `inc-${Date.now()}`,
          transcript: res.analysis.transcript,
          riskScore: res.analysis.riskScore,
          riskLevel: res.analysis.riskLevel,
          confidenceScore: res.analysis.confidenceScore,
          detectedCategories: res.analysis.detectedCategories,
          suspiciousPhrases: res.analysis.suspiciousPhrases,
          explanation: res.analysis.explanation,
          source: source === 'microphone' ? 'Live Microphone' : 'Text Analysis',
          createdAt: new Date().toISOString(),
        };
        saveLocalIncident(localInc);
        setIncidents((prev) => [localInc, ...prev]);
      } else {
        await refreshData();
      }

      if (res.analysis.riskLevel === 'HIGH' || res.analysis.riskLevel === 'MEDIUM') {
        triggerWarningFromPayload({
          analysis: res.analysis,
          alert: res.alert || null,
          incidentId: res.incidentId || res.analysis.incidentId,
          sessionId,
          source,
          deduplicated: Boolean(res.deduplicated),
          shouldNotify: true,
        });
      }

      return res;
    },
    [
      activeSession,
      faceMonitorContext,
      privacySettings.storeLocalHistory,
      refreshData,
      triggerWarningFromPayload,
    ]
  );

  const updateIncidentItem = useCallback(async (id, payload) => {
    const updated = await updateIncidentStatus(id, payload);
    setIncidents((prev) => prev.map((inc) => ((inc.id || inc._id) === id ? updated : inc)));
    return updated;
  }, []);

  const analyzeAudio = useCallback(
    async (file, fallbackTranscript = '', overrideFaceContext = null) => {
      const sessionId = activeSession?.id || activeSession?._id || null;
      const effectiveFaceContext = overrideFaceContext || faceMonitorContext;
      const res = await submitAudioForAnalysis(file, {
        sessionId,
        fallbackTranscript,
        faceContext: effectiveFaceContext,
      });
      const transcriptText = res.transcription?.transcript || fallbackTranscript;
      const normalized = normalizeRiskResult(
        {
          ...(res.analysis || res),
          incidentId: res.incidentId || res.analysis?.incidentId,
          sessionId,
          confidenceScore: res.confidenceScore ?? res.analysis?.confidenceScore,
          evidence: res.evidence ?? res.analysis?.evidence,
          audioTranscription: res.transcription || null,
          isDemo: false,
        },
        transcriptText
      );
      if (effectiveFaceContext && (effectiveFaceContext.movementLevel || effectiveFaceContext.expressionState)) {
        normalized.faceAuthenticity = {
          ...(normalized.faceAuthenticity || {
            faceRiskScore: Math.round(Number(effectiveFaceContext.faceRiskScore || 0)),
            emblemRiskScore: Math.round(Number(effectiveFaceContext.emblemRiskScore || 0)),
            applied: false,
            reasons: [],
          }),
          movementLevel: effectiveFaceContext.movementLevel || '',
          expressionState: effectiveFaceContext.expressionState || '',
          observedReasons: Array.isArray(effectiveFaceContext.faceReasons)
            ? effectiveFaceContext.faceReasons
            : [],
        };
      }
      setLatestAnalysis(normalized);

      if (normalized.riskLevel === 'HIGH' || normalized.riskLevel === 'MEDIUM') {
        triggerWarningFromPayload({
          analysis: normalized,
          alert: res.alert || null,
          incidentId: res.incidentId || normalized.incidentId,
          sessionId,
          source: 'audio_upload',
          deduplicated: Boolean(res.deduplicated),
          shouldNotify: true,
        });
      }

      await refreshData();
      return { ...res, analysis: normalized };
    },
    [activeSession, faceMonitorContext, refreshData, triggerWarningFromPayload]
  );

  const addContactItem = useCallback(async (payload) => {
    const res = await addContact(payload);
    setContacts((prev) => [res.contact, ...prev]);
    return res;
  }, []);

  const editContactItem = useCallback(async (id, payload) => {
    const res = await updateContact(id, payload);
    setContacts((prev) => prev.map((c) => ((c.id || c._id) === id ? res.contact : c)));
    return res;
  }, []);

  const removeContactItem = useCallback(async (id) => {
    await deleteContact(id);
    setContacts((prev) => prev.filter((c) => (c.id || c._id) !== id));
  }, []);

  const triggerEmergencyAlert = useCallback(
    async ({ userConfirmed, customMessage, includeSummary }) => {
      return sendEmergencyAlert({
        userConfirmed,
        customMessage,
        includeSummary,
        incidentId: incidents[0]?.id || incidents[0]?._id || null,
        contacts,
      });
    },
    [contacts, incidents]
  );

  const clearLocalDemoData = useCallback(() => {
    localStorage.removeItem('dacs_demo_incidents');
    localStorage.removeItem('dacs_demo_contacts');
    localStorage.removeItem('dacs_demo_spam_calls');
    localStorage.removeItem('dacs_last_face_report');
    setIncidents([]);
    setAlerts([]);
    setTranscriptFeed([]);
    setSpamCallHistory([]);
    setLastFaceReportState(null);
    setFaceMonitorContext(null);
  }, []);

  const simulateIncomingCall = useCallback(
    (caseType = 'spam') => {
      if (!isFaceStreamActive) {
        clearLastFaceReport();
      }
      const template = DEMO_CALL_CASES[caseType] || DEMO_CALL_CASES.spam;
      const simulatedCall = {
        ...template,
        id: `demo-sim-${Date.now()}`,
        timestamp: new Date().toISOString(),
        reported: false,
        isDemo: true,
      };
      setSpamCallHistory((prev) => {
        const updated = [simulatedCall, ...prev];
        writeLocalSpamHistory(updated);
        return updated;
      });
      if (simulatedCall.category === 'Spam' || simulatedCall.category === 'Suspicious') {
        setActiveSpamAlert(simulatedCall);
        if (spamSoundEnabled) {
          playWarningSound();
        }
      }
      return simulatedCall;
    },
    [clearLastFaceReport, isFaceStreamActive, spamSoundEnabled]
  );

  const checkCaller = useCallback(
    async (phoneNumber) => {
      if (!isFaceStreamActive) {
        clearLastFaceReport();
      }
      const result = await checkCallerRisk(phoneNumber);
      setSpamCallHistory((prev) => {
        const updated = [result, ...prev];
        writeLocalSpamHistory(updated);
        return updated;
      });
      if (result.category === 'Spam' || result.riskScore >= 70) {
        setActiveSpamAlert(result);
        if (spamSoundEnabled) {
          playWarningSound();
        }
      }
      return result;
    },
    [clearLastFaceReport, isFaceStreamActive, spamSoundEnabled]
  );

  const reportSpamNumber = useCallback(async (callRecord) => {
    const res = await reportSuspiciousNumber(callRecord);
    setSpamCallHistory((prev) =>
      prev.map((item) =>
        item.id === callRecord.id || item.phoneNumber === callRecord.phoneNumber
          ? { ...item, reported: true }
          : item
      )
    );
    setActiveSpamAlert((prev) => (prev ? { ...prev, reported: true } : null));
    return res;
  }, []);

  const dismissSpamAlert = useCallback(() => {
    setActiveSpamAlert(null);
  }, []);

  const suspiciousCount = incidents.filter(
    (inc) => String(inc.riskLevel).toUpperCase() !== 'LOW'
  ).length;
  const highRiskCount = incidents.filter((inc) => String(inc.riskLevel).toUpperCase() === 'HIGH').length;
  const mediumRiskCount = incidents.filter((inc) => String(inc.riskLevel).toUpperCase() === 'MEDIUM').length;
  const lowRiskCount = incidents.filter((inc) => String(inc.riskLevel).toUpperCase() === 'LOW').length;

  const protectionStatus =
    systemHealth.checked && (!systemHealth.backendReachable || !systemHealth.aiServiceReachable)
      ? 'Service Unavailable'
      : !protectionOn
      ? 'Protection Disabled'
      : notifPermission === 'denied'
      ? 'Permission Required'
      : 'Protection Active';

  const totalCallsChecked = spamCallHistory.length;
  const spamCallsDetected = spamCallHistory.filter((c) => c.category === 'Spam').length;
  const safeCallersCount = spamCallHistory.filter((c) => c.category === 'Safe').length;
  const highRiskCallersCount = spamCallHistory.filter(
    (c) => c.riskScore >= 70 || c.category === 'Spam'
  ).length;

  return (
    <ShieldContext.Provider
      value={{
        token,
        user,
        isDemoMode,
        protectionOn,
        protectionBusy,
        protectionStatus,
        systemHealth,
        refreshSystemHealth,
        toggleProtection,
        updatePrivacyPreferences,
        registerMicStopper,
        updateIncidentItem,
        activeSession,
        isMicActive,
        setIsMicActive,
        latestAnalysis,
        transcriptFeed,
        alerts,
        contacts,
        incidents,
        analyzedCount: incidents.length,
        suspiciousCount,
        highRiskCount,
        mediumRiskCount,
        lowRiskCount,
        spamCallHistory,
        activeSpamAlert,
        spamSoundEnabled,
        setSpamSoundEnabled,
        totalCallsChecked,
        spamCallsDetected,
        safeCallersCount,
        highRiskCallersCount,
        simulateIncomingCall,
        checkCaller,
        reportSpamNumber,
        dismissSpamAlert,
        activeWarning,
        setActiveWarning,
        acknowledgeWarning,
        stopMonitoringFromWarning,
        lastFaceReport,
        updateLastFaceReport,
        clearLastFaceReport,
        isFaceStreamActive,
        setIsFaceStreamActive,
        triggerFaceSuspicionAlert,
        faceMonitorContext,
        setFaceMonitorContext,
        notifPermission,
        enableNotifications,
        privacySettings,
        setPrivacySettings,
        saveAuth,
        logout,
        refreshData,
        startMonitoring,
        stopMonitoring,
        analyzeText,
        analyzeAudio,
        addContactItem,
        editContactItem,
        removeContactItem,
        triggerEmergencyAlert,
        clearLocalDemoData,
      }}
    >
      {children}
    </ShieldContext.Provider>
  );
}

export function useShield() {
  const ctx = useContext(ShieldContext);
  if (!ctx) throw new Error('useShield must be used within ShieldProvider');
  return ctx;
}
