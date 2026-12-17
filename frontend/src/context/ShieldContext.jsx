import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { setUnauthorizedHandler } from '../services/api';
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

const INITIAL_DEMO_ALERTS = [
  {
    id: 'demo-alert-1',
    title: 'Fake CBI / Digital Arrest Coercion',
    riskScore: 92,
    riskLevel: 'HIGH',
    detectedLabels: ['Pay immediately', 'you will be arrested', 'Do not tell anyone'],
    createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
  },
];

export function ShieldProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('dacs_token') || '');
  const [user, setUser] = useState(readStoredUser);
  const [isDemoMode, setIsDemoMode] = useState(() => localStorage.getItem('dacs_demo') === 'true');
  const [protectionOn, setProtectionOn] = useState(false);
  const [activeSession, setActiveSession] = useState(null);
  const [latestAnalysis, setLatestAnalysis] = useState(() =>
    runDemoRiskAnalysis('Pay immediately or you will be arrested. Do not tell anyone.')
  );
  const [transcriptFeed, setTranscriptFeed] = useState([]);
  const [alerts, setAlerts] = useState(INITIAL_DEMO_ALERTS);
  const [contacts, setContacts] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [spamCallHistory, setSpamCallHistory] = useState([]);
  const [activeSpamAlert, setActiveSpamAlert] = useState(null);
  const [spamSoundEnabled, setSpamSoundEnabled] = useState(false);
  const [activeWarning, setActiveWarning] = useState(null);
  const [privacySettings, setPrivacySettings] = useState({
    storeLocalHistory: true,
    requireEmergencyConfirm: true,
  });

  const { permission: notifPermission, enableNotifications, notifyScam } = useNotifications();

  const logout = useCallback(() => {
    localStorage.removeItem('dacs_token');
    localStorage.removeItem('dacs_user');
    localStorage.removeItem('dacs_demo');
    setToken('');
    setUser(null);
    setIsDemoMode(false);
    setProtectionOn(false);
    setActiveSession(null);
    setActiveWarning(null);
    disconnectSocket();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const refreshData = useCallback(async () => {
    if (!token) return;
    try {
      const [contactsRes, incidentsRes, spamRes] = await Promise.all([
        getContacts(),
        getIncidents(),
        getSpamCallHistory(),
      ]);
      setContacts(contactsRes.contacts || []);
      setIncidents(incidentsRes.incidents || []);
      setSpamCallHistory(spamRes.history || []);
      if (contactsRes.isDemo || incidentsRes.isDemo || spamRes.isDemo) {
        setIsDemoMode(true);
      }
    } catch {
      // handled gracefully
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
        setActiveWarning(payload);
        setAlerts((prev) => [payload, ...prev].slice(0, 20));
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
      const res = await startMonitoringSession({
        sourceType,
        deviceInfo: navigator.userAgent.slice(0, 80),
      });
      setActiveSession(res.session);
      setProtectionOn(true);
      emitMonitoringStatus({ active: true, sessionId: res.session?.id });
      return res.session;
    },
    []
  );

  const stopMonitoring = useCallback(async () => {
    await stopMonitoringSession(activeSession?.id || activeSession?._id);
    emitMonitoringStatus({ active: false, sessionId: activeSession?.id });
    setActiveSession(null);
    setProtectionOn(false);
  }, [activeSession]);

  const analyzeText = useCallback(
    async (text, source = 'text_input') => {
      const res = await analyzeConversation(text, {
        source,
        sessionId: activeSession?.id || activeSession?._id,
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
        setAlerts((prev) => [alertObj, ...prev]);
        setActiveWarning(alertObj);
      }

      return res;
    },
    [activeSession, privacySettings.storeLocalHistory]
  );

  const analyzeAudio = useCallback(
    async (file, fallbackTranscript = '') => {
      const res = await submitAudioForAnalysis(file, {
        sessionId: activeSession?.id || activeSession?._id,
        fallbackTranscript,
      });
      const normalized = normalizeRiskResult(res.analysis || res, fallbackTranscript);
      setLatestAnalysis(normalized);
      await refreshData();
      return { ...res, analysis: normalized };
    },
    [activeSession, refreshData]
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
    setIncidents([]);
    setAlerts([]);
    setTranscriptFeed([]);
    setSpamCallHistory([]);
  }, []);

  const simulateIncomingCall = useCallback(
    (caseType = 'spam') => {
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
    [spamSoundEnabled]
  );

  const checkCaller = useCallback(
    async (phoneNumber) => {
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
    [spamSoundEnabled]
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
