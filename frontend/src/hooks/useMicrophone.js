import { useCallback, useEffect, useRef, useState } from 'react';
import { createAudioLevelMonitor } from '../monitoring/audioProcessor';

/**
 * Explicit permission-based microphone capture + Web Speech API live transcript hook.
 */
export function useMicrophone({ onTranscriptChunk, onAudioReady, onRecordingChange } = {}) {
  const [permissionState, setPermissionState] = useState('prompt'); // prompt | granted | denied
  const [isRecording, setIsRecording] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveSpeechText, setLiveSpeechText] = useState('');
  const [speechSupported, setSpeechSupported] = useState(false);
  const [error, setError] = useState('');

  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const recognitionRef = useRef(null);
  const stopLevelMonitorRef = useRef(null);
  const liveTextRef = useRef('');
  const isRecordingRef = useRef(false);
  const onTranscriptChunkRef = useRef(onTranscriptChunk);
  const onAudioReadyRef = useRef(onAudioReady);
  const onRecordingChangeRef = useRef(onRecordingChange);
  const skipNextAudioReadyRef = useRef(false);

  useEffect(() => {
    onTranscriptChunkRef.current = onTranscriptChunk;
  }, [onTranscriptChunk]);

  useEffect(() => {
    onAudioReadyRef.current = onAudioReady;
  }, [onAudioReady]);

  useEffect(() => {
    onRecordingChangeRef.current = onRecordingChange;
  }, [onRecordingChange]);

  const stopRecording = useCallback((skipAudioCallback = false) => {
    isRecordingRef.current = false;
    skipNextAudioReadyRef.current = Boolean(skipAudioCallback);

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }

    if (stopLevelMonitorRef.current) {
      stopLevelMonitorRef.current();
      stopLevelMonitorRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    setAudioLevel(0);
    setIsRecording(false);
    onRecordingChangeRef.current?.(false);
  }, []);

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    setSpeechSupported(Boolean(SR));
    return () => {
      stopRecording();
    };
  }, [stopRecording]);

  const startRecording = useCallback(async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone capture is not supported in this browser (requires HTTPS or localhost).');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setPermissionState('granted');
      streamRef.current = stream;
      chunksRef.current = [];
      liveTextRef.current = '';
      setLiveSpeechText('');
      isRecordingRef.current = true;

      stopLevelMonitorRef.current = createAudioLevelMonitor(stream, setAudioLevel);

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const shouldSkip = skipNextAudioReadyRef.current;
        skipNextAudioReadyRef.current = false;
        if (!shouldSkip && chunksRef.current.length > 0 && onAudioReadyRef.current) {
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          const file = new File([blob], `mic-session-${Date.now()}.webm`, { type: blob.type });
          onAudioReadyRef.current(file, liveTextRef.current);
        }
      };

      recorder.start(1000);

      // Start Web Speech API live captioning when supported (Chrome/Edge)
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SR) {
        const recognition = new SR();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-IN';

        recognition.onresult = (event) => {
          let full = '';
          let latestFinal = '';
          for (let i = 0; i < event.results.length; i += 1) {
            const seg = event.results[i][0].transcript;
            full += `${seg} `;
            if (event.results[i].isFinal && i >= event.resultIndex) {
              latestFinal = seg.trim();
            }
          }
          const cleanFull = full.trim();
          liveTextRef.current = cleanFull;
          setLiveSpeechText(cleanFull);
          if (latestFinal && onTranscriptChunkRef.current) {
            onTranscriptChunkRef.current(latestFinal);
          }
        };

        recognition.onerror = () => {
          // SpeechRecognition may pause on silence; MediaRecorder still captures audio
        };

        recognition.onend = () => {
          if (isRecordingRef.current && recognitionRef.current === recognition) {
            try {
              recognition.start();
            } catch {
              // ignore restart error if mic already closed
            }
          }
        };

        recognition.start();
        recognitionRef.current = recognition;
      }

      setIsRecording(true);
      onRecordingChangeRef.current?.(true);
      return true;
    } catch (err) {
      isRecordingRef.current = false;
      setPermissionState('denied');
      setError(err.message || 'Microphone permission was denied.');
      return false;
    }
  }, []);

  const clearLiveSpeechText = useCallback(() => {
    liveTextRef.current = '';
    setLiveSpeechText('');
  }, []);

  return {
    permissionState,
    isRecording,
    audioLevel,
    liveSpeechText,
    speechSupported,
    error,
    startRecording,
    stopRecording,
    clearLiveSpeechText
  };
}
