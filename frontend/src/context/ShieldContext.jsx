import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import { connectSocket, disconnectSocket } from '../services/socket';
import { useNotifications } from '../hooks/useNotifications';

const ShieldContext = createContext(null);

export function ShieldProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('cs_token') || '');
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem('cs_user');
    return raw ? JSON.parse(raw) : null;
  });
  const [protectionOn, setProtectionOn] = useState(false);
  const [activeSession, setActiveSession] = useState(null);
  const [latestAnalysis, setLatestAnalysis] = useState(null);
  const [transcriptFeed, setTranscriptFeed] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [activeWarning, setActiveWarning] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [incidents, setIncidents] = useState([]);

  const { permission: notifPermission, enableNotifications, notifyScam } = useNotifications();

  const refreshData = useCallback(async (authToken) => {
    if (!authToken) return;
    try {
      const [alertsRes, contactsRes, incidentsRes] = await Promise.all([
        api.getAlerts(authToken),
        api.getContacts(authToken),
        api.getIncidents(authToken)
      ]);
      setAlerts(alertsRes.alerts || []);
      setContacts(contactsRes.contacts || []);
      setIncidents(incidentsRes.incidents || []);
    } catch {
      // ignore initial load errors
    }
  }, []);

  useEffect(() => {
    if (!token || !user) {
      disconnectSocket();
      return;
    }

    refreshData(token);
    const sock = connectSocket(user.id);

    sock.on('transcript:update', (payload) => {
      setTranscriptFeed((prev) => [{ ...payload }, ...prev].slice(0, 30));
    });

    sock.on('risk:update', (payload) => {
      if (payload.analysis) {
        setLatestAnalysis(payload.analysis);
      }
      refreshData(token);
    });

    sock.on('alert:triggered', (payload) => {
      setActiveWarning(payload);
      notifyScam({
        title: payload.title,
        body: `Risk Score ${payload.riskScore}/100: ${(payload.detectedLabels || []).join(', ')}`
      });
      refreshData(token);
    });

    return () => {
      disconnectSocket();
    };
  }, [token, user, notifyScam, refreshData]);

  const saveAuth = useCallback((authData) => {
    localStorage.setItem('cs_token', authData.token);
    localStorage.setItem('cs_user', JSON.stringify(authData.user));
    setToken(authData.token);
    setUser(authData.user);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('cs_token');
    localStorage.removeItem('cs_user');
    setToken('');
    setUser(null);
    setProtectionOn(false);
    setActiveSession(null);
    disconnectSocket();
  }, []);

  const toggleProtection = useCallback(async () => {
    if (!token) return;
    if (!protectionOn) {
      const res = await api.startSession(token, {
        sourceType: 'microphone',
        deviceInfo: navigator.userAgent.slice(0, 80)
      });
      setActiveSession(res.session);
      setProtectionOn(true);
    } else {
      if (activeSession?.id || activeSession?._id) {
        await api.stopSession(token, activeSession.id || activeSession._id).catch(() => {});
      }
      setActiveSession(null);
      setProtectionOn(false);
    }
  }, [token, protectionOn, activeSession]);

  const analyzeTextSubmission = useCallback(
    async (text, source = 'text_input') => {
      const res = await api.analyzeText(token, {
        text,
        source,
        sessionId: activeSession?.id || activeSession?._id
      });
      setLatestAnalysis(res.analysis);
      if (res.alert) {
        setActiveWarning({
          ...res.alert,
          incidentId: res.incidentId
        });
      }
      await refreshData(token);
      return res;
    },
    [token, activeSession, refreshData]
  );

  const analyzeAudioSubmission = useCallback(
    async (file, fallbackTranscript = '') => {
      const res = await api.analyzeAudio(token, file, {
        sessionId: activeSession?.id || activeSession?._id,
        fallbackTranscript,
        source: 'audio_upload'
      });
      setLatestAnalysis(res.analysis);
      if (res.alert) {
        setActiveWarning({
          ...res.alert,
          incidentId: res.incidentId
        });
      }
      await refreshData(token);
      return res;
    },
    [token, activeSession, refreshData]
  );

  return (
    <ShieldContext.Provider
      value={{
        token,
        user,
        saveAuth,
        logout,
        protectionOn,
        toggleProtection,
        activeSession,
        latestAnalysis,
        transcriptFeed,
        alerts,
        activeWarning,
        setActiveWarning,
        contacts,
        incidents,
        refreshData: () => refreshData(token),
        analyzeTextSubmission,
        analyzeAudioSubmission,
        notifPermission,
        enableNotifications
      }}
    >
      {children}
    </ShieldContext.Provider>
  );
}

export function useShield() {
  return useContext(ShieldContext);
}
