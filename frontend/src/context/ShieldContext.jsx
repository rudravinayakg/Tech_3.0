import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import apiClient, { setUnauthorizedHandler } from '../services/api';
import { startMonitoringSession, stopMonitoringSession, submitAudioForAnalysis } from '../services/monitoringService';
import { analyzeConversation, normalizeRiskResult, runDemoRiskAnalysis } from '../services/riskService';
import {
  addContact,
  deleteContact,
  getContacts,
  sendEmergencyAlert,
  updateContact,
} from '../services/contactService';
import { getIncidents, saveLocalIncident } from '../services/reportService';
import {
  checkCallerRisk,
  DEMO_CALL_CASES,
  getSpamCallHistory,
  playWarningSound,
  reportSuspiciousNumber,
  writeLocalSpamHistory,
} from '../services/spamCallService';
import { connectSocket, disconnectSocket, emitMonitoringStatus } from '../services/socketService';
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

function readStoredFaceReport() {
  try {
    const raw = localStorage.getItem('dacs_last_face_report');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function ShieldProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('dacs_token') || '');
  const [user, setUser] = useState(readStoredUser);
  const [isDemoMode, setIsDemoMode] = useState(() => localStorage.getItem('dacs_demo') === 'true');
  const [protectionOn, setProtectionOn] = useState(false);
  const [activeSession, setActiveSession] = useState(null);
  const [latestAnalysis, setLatestAnalysis] = useState(null);
  const [transcriptFeed, setTranscriptFeed] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [spamCallHistory, setSpamCallHistory] = useState([]);
  const [activeSpamAlert, setActiveSpamAlert] = useState(null);
  const [spamSoundEnabled, setSpamSoundEnabled] = useState(false);
  const [activeWarning, setActiveWarning] = useState(null);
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
  const [privacySettings, setPrivacySettings] = useState({
    storeLocalHistory: true,
    requireEmergencyConfirm: true,
  });

  const { permission: notifPermission, enableNotifications, notifyScam } = useNotifications();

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
    localStorage.removeItem('dacs_token');
    localStorage.removeItem('dacs_user');
    localStorage.removeItem('dacs_demo');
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
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const refreshData = useCallback(async () => {
    if (!token) return;
    const isDemoToken = token.startsWith('demo-token-');
    const [contactsRes, incidentsRes, alertsRes, spamRes] = await Promise.allSettled([
      getContacts(),
      getIncidents(),
      isDemoToken ? Promise.resolve({ data: { alerts: [] } }) : apiClient.get('/alerts'),
      getSpamCallHistory(),
    ]);

    let anyDemo = false;
    if (contactsRes.status === 'fulfilled') {
      setContacts(contactsRes.value.contacts || []);
      if (contactsRes.value.isDemo) anyDemo = true;
    }
    if (incidentsRes.status === 'fulfilled') {
      setIncidents(incidentsRes.value.incidents || []);
      if (incidentsRes.value.isDemo) anyDemo = true;
    }
    if (alertsRes.status === 'fulfilled' && Array.isArray(alertsRes.value?.data?.alerts)) {
      setAlerts(alertsRes.value.data.alerts);
    }
    if (spamRes.status === 'fulfilled') {
      setSpamCallHistory(spamRes.value.history || []);
    }
    if (anyDemo) {
      setIsDemoMode(true);
    }
  }, [token]);

  useEffect(() => {
    if (!token || !user) {
      disconnectSocket();
      return;
    }

    refreshData();

    // Connect Socket.IO only when not in forced offline demo mode
    if (!token.startsWith('demo-token-')) {
      const sock = connectSocket(user.id);

      const handleTranscript = (payload) => {
        setTranscriptFeed((prev) => [{ ...payload }, ...prev].slice(0, 30));
      };
      const handleRisk = (payload) => {
        if (payload?.analysis || payload?.riskScore !== undefined) {
          setLatestAnalysis(normalizeRiskResult(payload.analysis || payload));
        }
      };
      const handleAlert = (payload) => {
        const incomingId = String(payload?.alertId || payload?.id || payload?._id || '');
        setAlerts((prev) => {
          if (incomingId && prev.some((a) => String(a?.alertId || a?.id || a?._id || '') === incomingId)) {
            return prev;
          }
          return [payload, ...prev].slice(0, 20);
        });
        setActiveWarning((prev) => {
          const prevId = String(prev?.alertId || prev?.id || prev?._id || '');
          if (incomingId && prevId === incomingId) return prev;
          return payload;
        });
        notifyScam({
          title: payload.title || 'High-Risk Scam Alert',
          body: `Risk Score ${payload.riskScore}/100`,
        });
      };

      sock.on('live-transcript', handleTranscript);
      sock.on('transcript:update', handleTranscript);
      sock.on('risk-alert', handleAlert);
      sock.on('alert:triggered', handleAlert);
      sock.on('risk:update', handleRisk);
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
  }, [token, user, notifyScam, refreshData]);

  const saveAuth = useCallback((authData) => {
    localStorage.setItem('dacs_token', authData.token);
    localStorage.setItem('dacs_user', JSON.stringify(authData.user));
    localStorage.setItem('dacs_demo', authData.isDemo ? 'true' : 'false');
    setToken(authData.token);
    setUser(authData.user);
    setIsDemoMode(Boolean(authData.isDemo));
  }, []);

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
      setProtectionOn(true);
      emitMonitoringStatus({ active: true, sessionId: res.session?.id });
      return res.session;
    },
    [clearLastFaceReport, isFaceStreamActive]
  );

  const stopMonitoring = useCallback(async () => {
    await stopMonitoringSession(activeSession?.id || activeSession?._id);
    emitMonitoringStatus({ active: false, sessionId: activeSession?.id });
    setActiveSession(null);
    setProtectionOn(false);
  }, [activeSession]);

  const analyzeText = useCallback(
    async (text, source = 'text_input', overrideFaceContext = null) => {
      const effectiveFaceContext = overrideFaceContext || faceMonitorContext;
      const res = await analyzeConversation(text, {
        source,
        sessionId: activeSession?.id || activeSession?._id,
        faceContext: effectiveFaceContext,
      });
      setLatestAnalysis(res.analysis);

      const newIncident = {
        id: res.incidentId || `inc-${Date.now()}`,
        transcript: res.analysis.transcript,
        riskScore: res.analysis.riskScore,
        riskLevel: res.analysis.riskLevel,
        suspiciousPhrases: res.analysis.suspiciousPhrases,
        explanation: res.analysis.explanation,
        source: source === 'microphone' ? 'Live Microphone' : 'Text Analysis',
        createdAt: new Date().toISOString(),
      };

      if (privacySettings.storeLocalHistory) {
        saveLocalIncident(newIncident);
      }
      setIncidents((prev) => [newIncident, ...prev]);

      if (res.analysis.riskLevel === 'HIGH') {
        const alertObj = res.alert || {
          id: `alert-${Date.now()}`,
          title: 'High-Risk Coercion Pattern Detected',
          riskScore: res.analysis.riskScore,
          riskLevel: res.analysis.riskLevel,
          detectedLabels: res.analysis.suspiciousPhrases,
          createdAt: new Date().toISOString(),
        };
        const incomingId = String(alertObj.alertId || alertObj.id || alertObj._id || '');
        setAlerts((prev) => {
          if (incomingId && prev.some((a) => String(a?.alertId || a?.id || a?._id || '') === incomingId)) {
            return prev;
          }
          return [alertObj, ...prev].slice(0, 20);
        });
        setActiveWarning((prev) => {
          const prevId = String(prev?.alertId || prev?.id || prev?._id || '');
          if (incomingId && prevId === incomingId) return prev;
          return alertObj;
        });
      }

      return res;
    },
    [activeSession, faceMonitorContext, privacySettings.storeLocalHistory]
  );

  const analyzeAudio = useCallback(
    async (file, fallbackTranscript = '', overrideFaceContext = null) => {
      const effectiveFaceContext = overrideFaceContext || faceMonitorContext;
      const res = await submitAudioForAnalysis(file, {
        sessionId: activeSession?.id || activeSession?._id,
        fallbackTranscript,
        faceContext: effectiveFaceContext,
      });
      const transcriptText = res.transcription?.transcript || fallbackTranscript;
      const normalized = normalizeRiskResult(
        {
          ...(res.analysis || res),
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

      if (normalized.riskLevel === 'HIGH') {
        const alertObj = res.alert || {
          id: `alert-${Date.now()}`,
          title: 'High-Risk Coercion Pattern Detected (Audio)',
          riskScore: normalized.riskScore,
          riskLevel: normalized.riskLevel,
          detectedLabels: normalized.suspiciousPhrases,
          createdAt: new Date().toISOString(),
        };
        const incomingId = String(alertObj.alertId || alertObj.id || alertObj._id || '');
        setAlerts((prev) => {
          if (incomingId && prev.some((a) => String(a?.alertId || a?.id || a?._id || '') === incomingId)) {
            return prev;
          }
          return [alertObj, ...prev].slice(0, 20);
        });
        setActiveWarning((prev) => {
          const prevId = String(prev?.alertId || prev?.id || prev?._id || '');
          if (incomingId && prevId === incomingId) return prev;
          return alertObj;
        });
        notifyScam({
          title: alertObj.title || 'High-Risk Scam Alert',
          body: `Risk Score ${alertObj.riskScore}/100`,
        });
      }

      await refreshData();
      return { ...res, analysis: normalized };
    },
    [activeSession, faceMonitorContext, notifyScam, refreshData]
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
        activeSession,
        latestAnalysis,
        transcriptFeed,
        alerts,
        contacts,
        incidents,
        analyzedCount: incidents.length,
        suspiciousCount,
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
