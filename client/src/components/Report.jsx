import { useState } from 'react';

export default function Report({ report, jobRole, config, onRestart }) {
  const [email, setEmail] = useState(config?.email || '');
  const [sending, setSending] = useState(false);
  const [emailStatus, setEmailStatus] = useState(''); // '' | 'sent' | 'error'

  if (!report) return null;

  const scoreColor = (s, max = 10) => {
    const pct = s / max;
    if (pct >= 0.75) return '#22c55e';
    if (pct >= 0.5) return '#f59e0b';
    return '#ef4444';
  };

  const recommendationColor = {
    'Strong Hire': '#22c55e', 'Hire': '#86efac', 'Maybe': '#f59e0b', 'No Hire': '#ef4444',
  };

  const downloadReport = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `interview-report-${jobRole.replace(/\s+/g, '-')}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sendEmail = async () => {
    if (!email.trim()) return;
    setSending(true);
    setEmailStatus('');
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:3001'}/api/send-report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email, report, jobRole,
          difficulty: config?.difficulty,
          interviewType: config?.interviewType,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setEmailStatus('sent');
    } catch (err) {
      setEmailStatus('error:' + err.message);
    } finally {
      setSending(false);
    }
  };

  const skills = report.skillsAssessed || {};
  const flags = report.integrityFlags || {};
  const improvementPlan = report.improvementPlan || [];

  return (
    <div className="screen report-screen">
      <div className="report-header">
        <h1>Interview Report</h1>
        <span className="role-badge">{jobRole}</span>
      </div>

      <div className="report-grid">

        {/* Score */}
        <div className="card score-card">
          <div className="big-score" style={{ color: scoreColor(report.overallScore, 100) }}>
            {report.overallScore}<span className="score-max">/100</span>
          </div>
          <div className="recommendation-badge" style={{ background: recommendationColor[report.recommendation] || '#94a3b8' }}>
            {report.recommendation}
          </div>
          <p className="summary-text">{report.summary}</p>
        </div>

        {/* Skills */}
        <div className="card skills-card">
          <h3>Skills Assessment</h3>
          {Object.entries(skills).map(([skill, score]) => (
            <div key={skill} className="skill-row">
              <span className="skill-label">{skill.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase())}</span>
              <div className="skill-bar-bg">
                <div className="skill-bar-fill" style={{ width: `${score * 10}%`, background: scoreColor(score) }} />
              </div>
              <span className="skill-score">{score}/10</span>
            </div>
          ))}
        </div>

        {/* Strengths */}
        <div className="card">
          <h3>Strengths</h3>
          <ul className="feedback-list">
            {(report.strengths || []).map((s, i) => <li key={i}><span className="icon">✅</span>{s}</li>)}
          </ul>
        </div>

        {/* Improvements */}
        <div className="card">
          <h3>Areas to Improve</h3>
          <ul className="feedback-list">
            {(report.improvements || []).map((s, i) => <li key={i}><span className="icon">📌</span>{s}</li>)}
          </ul>
        </div>

        {/* Improvement Plan */}
        {improvementPlan.length > 0 && (
          <div className="card improvement-plan-card">
            <h3>🚀 Your Personal Improvement Plan</h3>
            <p className="plan-subtitle">Specific steps to improve before your next interview</p>
            {improvementPlan.map((item, i) => (
              <div key={i} className="plan-item">
                <div className="plan-header">
                  <span className="plan-num">{i + 1}</span>
                  <span className="plan-area">{item.area}</span>
                </div>
                <p className="plan-current">{item.currentLevel}</p>
                <div className="plan-row">
                  <span className="plan-tag action-tag">Action</span>
                  <span className="plan-text">{item.action}</span>
                </div>
                <div className="plan-row">
                  <span className="plan-tag resource-tag">Resource</span>
                  <span className="plan-text">{item.resource}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Integrity */}
        {(flags.tabSwitches > 0 || flags.copyPasteAttempts > 0 || flags.multipleFaceDetections > 0) && (
          <div className="card integrity-card">
            <h3>Integrity Report</h3>
            <div className="integrity-flags">
              <div className={`integrity-item ${flags.tabSwitches > 0 ? 'flag-warn' : 'flag-ok'}`}>
                <span>{flags.tabSwitches > 0 ? '⚠️' : '✅'}</span>
                <span>Tab switches</span>
                <span className="flag-count">{flags.tabSwitches ?? 0}</span>
              </div>
              <div className={`integrity-item ${flags.copyPasteAttempts > 0 ? 'flag-warn' : 'flag-ok'}`}>
                <span>{flags.copyPasteAttempts > 0 ? '⚠️' : '✅'}</span>
                <span>Copy-paste attempts</span>
                <span className="flag-count">{flags.copyPasteAttempts ?? 0}</span>
              </div>
              <div className={`integrity-item ${flags.multipleFaceDetections > 0 ? 'flag-danger' : 'flag-ok'}`}>
                <span>{flags.multipleFaceDetections > 0 ? '🚨' : '✅'}</span>
                <span>Multiple faces detected</span>
                <span className="flag-count">{flags.multipleFaceDetections ?? 0}</span>
              </div>
            </div>
          </div>
        )}

        {/* Question Breakdown */}
        <div className="card breakdown-card">
          <h3>Question Breakdown</h3>
          {(report.questionBreakdown || []).map((item, i) => (
            <div key={i} className="breakdown-item">
              <div className="breakdown-header">
                <span className="q-num">Q{i + 1}</span>
                <span className="q-score" style={{ color: scoreColor(item.score) }}>{item.score}/10</span>
              </div>
              <p className="q-text">{item.question}</p>
              <p className="a-text"><strong>Your answer:</strong> {item.answer}</p>
              <p className="feedback-text">{item.feedback}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Email section */}
      <div className="card email-card">
        <h3>📧 Get this report by email</h3>
        <div className="email-row">
          <input
            className="text-input"
            type="email"
            placeholder="your@email.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
          <button className="btn-primary email-send-btn" onClick={sendEmail} disabled={!email.trim() || sending}>
            {sending ? 'Sending...' : 'Send Report'}
          </button>
        </div>
        {emailStatus === 'sent' && <p className="email-success">✅ Report sent to {email}</p>}
        {emailStatus.startsWith('error') && <p className="email-error">⚠️ {emailStatus.replace('error:', '')}</p>}
      </div>

      <div className="report-actions">
        <button className="btn-secondary" onClick={downloadReport}>Download (JSON)</button>
        <button className="btn-primary" onClick={onRestart}>Start New Interview →</button>
      </div>
    </div>
  );
}
