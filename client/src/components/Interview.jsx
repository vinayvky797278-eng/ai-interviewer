import { useState, useEffect, useRef, useCallback } from 'react';
import useFaceDetection from '../hooks/useFaceDetection';

const API = `${import.meta.env.VITE_API_URL || 'http://localhost:3001'}/api`;
const QUESTION_TIME = 120;
const WARN_COUNTDOWN = 10;
const PASTE_THRESHOLD = 50; // chars — below this is likely manual typing

function browserSpeak(text) {
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = 0.95;
  utter.pitch = 1;
  window.speechSynthesis.speak(utter);
}

async function speakText(text) {
  try {
    const res = await fetch(`${API}/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) throw new Error('TTS unavailable');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.play();
    audio.onended = () => URL.revokeObjectURL(url);
  } catch {
    browserSpeak(text);
  }
}

export default function Interview({ config, onComplete, onRestart }) {
  const [question, setQuestion] = useState('');
  const [acknowledgment, setAcknowledgment] = useState('');
  const [answer, setAnswer] = useState('');
  const [history, setHistory] = useState([]);
  const [transcript, setTranscript] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [questionNum, setQuestionNum] = useState(0);
  const [status, setStatus] = useState('loading');
  const [timeLeft, setTimeLeft] = useState(QUESTION_TIME);
  const [timerActive, setTimerActive] = useState(false);

  // Webcam
  const [camStatus, setCamStatus] = useState('requesting');
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  // Focus proctoring
  const [warningVisible, setWarningVisible] = useState(false);
  const [warningCount, setWarningCount] = useState(0);
  const [warnTimeLeft, setWarnTimeLeft] = useState(WARN_COUNTDOWN);
  const warnTimerRef = useRef(null);

  // Integrity flags (sent to report)
  const [pasteCount, setPasteCount] = useState(0);
  const [pasteWarning, setPasteWarning] = useState(false);
  const pasteWarningTimer = useRef(null);
  const multiFaceCountRef = useRef(0);

  // Retry (once per interview)
  const [retryUsed, setRetryUsed] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const recognitionRef = useRef(null);
  const timerRef = useRef(null);

  // Face detection hook
  const { faceCount, modelReady } = useFaceDetection(videoRef, camStatus === 'granted');

  // Track multi-face events
  useEffect(() => {
    if (!modelReady || status !== 'ready') return;
    if (faceCount > 1) {
      multiFaceCountRef.current += 1;
    }
  }, [faceCount, modelReady, status]);

  // ── Webcam setup ──
  useEffect(() => {
    navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      .then(stream => {
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setCamStatus('granted');
        startInterview();
      })
      .catch(() => setCamStatus('denied'));

    return () => streamRef.current?.getTracks().forEach(t => t.stop());
  }, []);

  // ── Focus / visibility detection ──
  useEffect(() => {
    if (camStatus !== 'granted') return;

    const handleBlur = () => {
      if (status === 'complete' || (status === 'loading' && questionNum === 0)) return;
      triggerWarning();
    };

    const handleVisibility = () => { if (document.hidden) handleBlur(); };

    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [camStatus, status, questionNum, warningCount]);

  const triggerWarning = useCallback(() => {
    const newCount = warningCount + 1;
    setWarningCount(newCount);
    if (newCount >= 2) { endInterview('terminated'); return; }
    setWarningVisible(true);
    setWarnTimeLeft(WARN_COUNTDOWN);
    setTimerActive(false);
    warnTimerRef.current = setInterval(() => {
      setWarnTimeLeft(prev => {
        if (prev <= 1) { clearInterval(warnTimerRef.current); endInterview('terminated'); return 0; }
        return prev - 1;
      });
    }, 1000);
  }, [warningCount]);

  const dismissWarning = () => {
    clearInterval(warnTimerRef.current);
    setWarningVisible(false);
    setTimerActive(true);
  };

  const endInterview = (reason) => {
    clearInterval(warnTimerRef.current);
    setWarningVisible(false);
    window.speechSynthesis.cancel();
    streamRef.current?.getTracks().forEach(t => t.stop());
    if (reason === 'terminated') setStatus('terminated');
  };

  // ── Question timer ──
  const startTimer = useCallback(() => { setTimeLeft(QUESTION_TIME); setTimerActive(true); }, []);
  const stopTimer = useCallback(() => { setTimerActive(false); clearInterval(timerRef.current); }, []);

  useEffect(() => {
    if (!timerActive) return;
    timerRef.current = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) { clearInterval(timerRef.current); setTimerActive(false); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [timerActive]);

  // ── Copy-paste detection ──
  const handlePaste = (e) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted.length >= PASTE_THRESHOLD) {
      clearTimeout(pasteWarningTimer.current);
      setPasteCount(prev => prev + 1);
      setPasteWarning(true);
      pasteWarningTimer.current = setTimeout(() => setPasteWarning(false), 5000);
    }
  };

  // ── Interview logic ──
  const startInterview = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobRole: config.jobRole, resume: config.resume, difficulty: config.difficulty, interviewType: config.interviewType }),
      });
      const data = await res.json();
      setQuestion(data.question);
      setQuestionNum(1);
      setHistory([{ role: 'assistant', content: JSON.stringify(data) }]);
      setStatus('ready');
      startTimer();
      speakText(data.question);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const submitAnswer = async () => {
    if (!answer.trim() || loading) return;
    stopTimer();

    const userAnswer = answer.trim();
    setAnswer('');
    setLoading(true);
    setStatus('loading');

    if (recognitionRef.current) { recognitionRef.current.stop(); setListening(false); }

    const updatedHistory = [...history, { role: 'user', content: userAnswer }];
    const updatedTranscript = [...transcript, { q: question, a: userAnswer }];
    setTranscript(updatedTranscript);

    try {
      const res = await fetch(`${API}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobRole: config.jobRole, resume: config.resume, difficulty: config.difficulty, interviewType: config.interviewType, history: updatedHistory, answer: userAnswer }),
      });
      const data = await res.json();

      if (data.isComplete) {
        setStatus('complete');
        speakText(data.acknowledgment || 'Thank you. Generating your report now.');
        streamRef.current?.getTracks().forEach(t => t.stop());
        await generateReport(updatedTranscript);
        return;
      }

      setAcknowledgment(data.acknowledgment);
      setQuestion(data.question);
      setQuestionNum(prev => prev + 1);
      setHistory([...updatedHistory, { role: 'assistant', content: JSON.stringify(data) }]);
      setStatus('ready');
      startTimer();
      speakText(data.acknowledgment ? `${data.acknowledgment} ${data.question}` : data.question);
    } catch (err) {
      console.error(err);
      setStatus('ready');
      startTimer();
    } finally {
      setLoading(false);
    }
  };

  const generateReport = async (fullTranscript) => {
    const transcriptText = fullTranscript.map((t, i) => `Q${i + 1}: ${t.q}\nAnswer: ${t.a}`).join('\n\n');
    const integrityFlags = {
      tabSwitches: warningCount,
      copyPasteAttempts: pasteCount,
      multipleFaceDetections: multiFaceCountRef.current,
    };
    const res = await fetch(`${API}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobRole: config.jobRole, transcript: transcriptText, difficulty: config.difficulty, interviewType: config.interviewType, integrityFlags }),
    });
    const data = await res.json();
    onComplete({ ...data, integrityFlags });
  };

  const handleRetry = async () => {
    if (retryUsed || loading) return;
    setRetryUsed(true);
    setRetrying(true);
    setAnswer('');
    try {
      const res = await fetch(`${API}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobRole: config.jobRole, resume: config.resume,
          difficulty: config.difficulty, interviewType: config.interviewType,
          history, answer: 'I would like to retry this question please.',
        }),
      });
      const data = await res.json();
      setAcknowledgment(data.acknowledgment);
      setQuestion(data.question);
      speakText(data.question);
    } catch (err) {
      console.error(err);
    } finally {
      setRetrying(false);
    }
  };

  const toggleMic = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { alert('Use Chrome for mic support.'); return; }
    if (listening) { recognitionRef.current?.stop(); setListening(false); return; }
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    recognition.onresult = (e) => setAnswer(Array.from(e.results).map(r => r[0].transcript).join(''));
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognition.start();
    recognitionRef.current = recognition;
    setListening(true);
  };

  const timerPct = (timeLeft / QUESTION_TIME) * 100;
  const timerColor = timeLeft > 60 ? '#22c55e' : timeLeft > 30 ? '#f59e0b' : '#ef4444';
  const timerLabel = `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}`;

  const multipleFaces = faceCount > 1;
  const noFace = modelReady && faceCount === 0 && status === 'ready';

  // ── Screens ──

  if (camStatus === 'requesting') {
    return (
      <div className="screen center-screen">
        <div className="loader-wrap">
          <div className="spinner" />
          <p>Requesting webcam access...</p>
          <p className="hint">Please allow camera access to proceed with the interview.</p>
        </div>
      </div>
    );
  }

  if (camStatus === 'denied') {
    return (
      <div className="screen center-screen">
        <div className="cam-denied-card">
          <span style={{ fontSize: 48 }}>📷</span>
          <h2>Camera Access Required</h2>
          <p>This interview requires webcam access. Please allow camera permissions in your browser and refresh the page.</p>
          <button className="btn-primary" style={{ width: 'auto', marginTop: 8 }} onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (status === 'terminated') {
    return (
      <div className="screen center-screen">
        <div className="cam-denied-card terminated">
          <span style={{ fontSize: 48 }}>🚫</span>
          <h2>Interview Terminated</h2>
          <p>You left the interview screen multiple times. The interview has been ended.</p>
          <p className="hint">Questions answered: {transcript.length} / 8</p>
          <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
            <button className="btn-secondary" onClick={onRestart}>← Back to Setup</button>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'loading' && questionNum === 0) {
    return (
      <div className="screen center-screen">
        <div className="loader-wrap">
          <div className="spinner" />
          <p>Starting your interview for <strong>{config.jobRole}</strong>...</p>
        </div>
        <video ref={videoRef} autoPlay muted playsInline style={{ display: 'none' }} />
      </div>
    );
  }

  if (status === 'complete') {
    return (
      <div className="screen center-screen">
        <div className="loader-wrap">
          <div className="spinner" />
          <p>Interview complete! Generating your report...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="screen interview-screen">

      {/* Tab switch warning overlay */}
      {warningVisible && (
        <div className="modal-overlay">
          <div className="modal warning-modal">
            <span className="warning-icon">⚠️</span>
            <h3>You left the interview!</h3>
            <p>Switching tabs or windows during an interview is not allowed.</p>
            <p className="warn-note">Warning <strong>{warningCount} of 2</strong> — next offence terminates the interview.</p>
            <div className="warn-countdown">{warnTimeLeft}s</div>
            <button className="btn-primary" style={{ width: '100%' }} onClick={dismissWarning}>
              Return to Interview
            </button>
          </div>
        </div>
      )}

      {/* Webcam preview with face status */}
      <div className="cam-wrap">
        <video ref={videoRef} autoPlay muted playsInline className={`cam-preview ${multipleFaces ? 'cam-alert' : ''}`} />
        {multipleFaces && (
          <div className="cam-badge cam-badge-danger">⚠️ Multiple faces</div>
        )}
        {noFace && (
          <div className="cam-badge cam-badge-warn">👤 No face detected</div>
        )}
        {modelReady && !multipleFaces && !noFace && (
          <div className="cam-badge cam-badge-ok">✓ Verified</div>
        )}
      </div>

      {/* Copy-paste warning toast */}
      {pasteWarning && (
        <div className="toast toast-warn">
          ⚠️ Large paste detected — answers should be in your own words. <strong>({pasteCount} flag{pasteCount > 1 ? 's' : ''})</strong>
        </div>
      )}

      <div className="interview-header">
        <span className="role-badge">{config.jobRole}</span>
        <span className="question-counter">Question {questionNum} / 8</span>
        <div className="progress-bar">
          <div className="progress-fill" style={{ width: `${(questionNum / 8) * 100}%` }} />
        </div>
      </div>

      {status === 'ready' && (
        <div className="timer-wrap">
          <div className="timer-row">
            <span className="timer-label">Time remaining</span>
            <span className="timer-value" style={{ color: timerColor }}>{timerLabel}</span>
          </div>
          <div className="timer-bar-bg">
            <div className="timer-bar-fill" style={{ width: `${timerPct}%`, background: timerColor, transition: 'width 1s linear, background 0.5s' }} />
          </div>
          {timeLeft === 0 && <p className="timer-warning">Time's up — wrap up your answer!</p>}
          {timeLeft <= 30 && timeLeft > 0 && <p className="timer-warning">30 seconds left!</p>}
        </div>
      )}

      <div className="interview-body">
        <div className="ai-bubble">
          <span className="ai-avatar">🤖</span>
          <div className="bubble-content">
            {acknowledgment && <p className="acknowledgment">{acknowledgment}</p>}
            <p className="question-text">{loading && questionNum > 0 ? 'Thinking...' : question}</p>
            {!loading && (
              <button className="speak-btn" onClick={() => speakText(question)}>🔊 Replay</button>
            )}
          </div>
        </div>

        {!retryUsed && status === 'ready' && questionNum > 1 && (
          <div className="retry-wrap">
            <button className="retry-btn" onClick={handleRetry} disabled={retrying}>
              {retrying ? 'Retrying...' : '↩ Retry this question'}
            </button>
            <span className="retry-hint">1 retry allowed per interview</span>
          </div>
        )}
        {retryUsed && <p className="retry-used">Retry already used for this interview</p>}

        <div className="answer-area">
          <textarea
            className="answer-textarea"
            rows={5}
            placeholder="Type your answer here... (or use the mic button below)"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && e.ctrlKey) submitAnswer(); }}
            onPaste={handlePaste}
            disabled={loading}
          />
          <div className="answer-actions">
            <button className={`mic-btn ${listening ? 'mic-active' : ''}`} onClick={toggleMic}>
              {listening ? '🔴 Listening...' : '🎙️ Use Mic'}
            </button>
            <button className="btn-primary submit-btn" onClick={submitAnswer} disabled={!answer.trim() || loading}>
              {loading ? 'Processing...' : 'Submit Answer →'}
            </button>
          </div>
          <p className="hint">Tip: Press Ctrl+Enter to submit</p>
        </div>
      </div>

      {transcript.length > 0 && (
        <div className="transcript-panel">
          <h4>Interview so far</h4>
          {transcript.map((t, i) => (
            <div key={i} className="transcript-item">
              <p className="t-question">Q{i + 1}: {t.q}</p>
              <p className="t-answer">You: {t.a}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
