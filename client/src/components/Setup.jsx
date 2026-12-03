import { useState, useRef } from 'react';

const JOB_TEMPLATES = [
  'Frontend Developer', 'Backend Developer', 'Full Stack Developer',
  'Data Scientist', 'DevOps Engineer', 'Product Manager',
  'UX Designer', 'Machine Learning Engineer', 'QA Engineer',
  'Mobile Developer (React Native)',
];

const DIFFICULTIES = [
  { id: 'junior', label: 'Junior', desc: '0–2 years, conceptual & foundational' },
  { id: 'mid', label: 'Mid-level', desc: '2–5 years, practical & problem-solving' },
  { id: 'senior', label: 'Senior', desc: '5+ years, architecture & tradeoffs' },
];

const INTERVIEW_TYPES = [
  { id: 'technical', label: '💻 Technical', desc: 'Coding, system design, tools' },
  { id: 'hr', label: '🤝 HR / Behavioral', desc: 'STAR method, culture fit' },
  { id: 'mixed', label: '🔀 Mixed', desc: 'Both technical and behavioral' },
];

const ACCEPTED = '.pdf,.docx,.txt';

export default function Setup({ onStart }) {
  const [jobRole, setJobRole] = useState('');
  const [customRole, setCustomRole] = useState('');
  const [resume, setResume] = useState('');
  const [useCustom, setUseCustom] = useState(false);
  const [difficulty, setDifficulty] = useState('mid');
  const [interviewType, setInterviewType] = useState('mixed');
  const [email, setEmail] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef(null);

  const finalRole = useCustom ? customRole : jobRole;

  const parseFile = async (file) => {
    setUploadError('');
    setUploading(true);
    setUploadedFileName(file.name);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:3001'}/api/parse-cv`, { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setResume(data.text);
    } catch (err) {
      setUploadError(err.message);
      setUploadedFileName('');
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = (e) => { const f = e.target.files?.[0]; if (f) parseFile(f); };
  const handleDrop = (e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files?.[0]; if (f) parseFile(f); };
  const clearFile = () => { setResume(''); setUploadedFileName(''); setUploadError(''); if (fileInputRef.current) fileInputRef.current.value = ''; };

  const handleStart = () => {
    if (!finalRole.trim()) return;
    onStart(finalRole.trim(), resume.trim(), difficulty, interviewType, email.trim());
  };

  return (
    <div className="screen setup-screen">
      <div className="setup-card">
        <div className="logo-area">
          <span className="logo-icon">🎙️</span>
          <h1>AI Interview Caller</h1>
          <p className="subtitle">Practice interviews powered by AI — completely free</p>
        </div>

        {/* Job Role */}
        <div className="form-group">
          <label>Select Job Role</label>
          <div className="template-grid">
            {JOB_TEMPLATES.map(role => (
              <button key={role} className={`template-btn ${jobRole === role && !useCustom ? 'active' : ''}`}
                onClick={() => { setJobRole(role); setUseCustom(false); }}>
                {role}
              </button>
            ))}
            <button className={`template-btn custom-btn ${useCustom ? 'active' : ''}`} onClick={() => setUseCustom(true)}>
              + Custom Role
            </button>
          </div>
          {useCustom && (
            <input className="text-input mt-sm" type="text" placeholder="e.g. Senior React Developer"
              value={customRole} onChange={e => setCustomRole(e.target.value)} autoFocus />
          )}
        </div>

        {/* Difficulty */}
        <div className="form-group">
          <label>Experience Level</label>
          <div className="option-row">
            {DIFFICULTIES.map(d => (
              <button key={d.id} className={`option-card ${difficulty === d.id ? 'active' : ''}`}
                onClick={() => setDifficulty(d.id)}>
                <span className="option-label">{d.label}</span>
                <span className="option-desc">{d.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Interview Type */}
        <div className="form-group">
          <label>Interview Type</label>
          <div className="option-row">
            {INTERVIEW_TYPES.map(t => (
              <button key={t.id} className={`option-card ${interviewType === t.id ? 'active' : ''}`}
                onClick={() => setInterviewType(t.id)}>
                <span className="option-label">{t.label}</span>
                <span className="option-desc">{t.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* CV Upload */}
        <div className="form-group">
          <label>Resume / CV <span className="optional">(optional — tailors questions to your background)</span></label>
          <div className={`drop-zone ${dragging ? 'drag-over' : ''} ${uploading ? 'uploading' : ''}`}
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => !uploading && fileInputRef.current?.click()}>
            <input ref={fileInputRef} type="file" accept={ACCEPTED} onChange={handleFileChange} style={{ display: 'none' }} />
            {uploading ? (
              <div className="drop-uploading"><div className="spinner-sm" /><span>Parsing {uploadedFileName}...</span></div>
            ) : uploadedFileName ? (
              <div className="drop-success">
                <span className="drop-icon">✅</span>
                <div>
                  <p className="drop-filename">{uploadedFileName}</p>
                  <p className="drop-sub">CV parsed — {resume.length} characters extracted</p>
                </div>
                <button className="clear-file-btn" onClick={e => { e.stopPropagation(); clearFile(); }}>✕</button>
              </div>
            ) : (
              <div className="drop-idle">
                <span className="drop-icon">📄</span>
                <div>
                  <p className="drop-title">Drop your CV here or <span className="drop-link">browse</span></p>
                  <p className="drop-sub">PDF, DOCX, TXT — max 5MB</p>
                </div>
              </div>
            )}
          </div>
          {uploadError && <p className="upload-error">⚠️ {uploadError}</p>}
          <details className="paste-toggle">
            <summary>Or paste resume text manually</summary>
            <textarea className="textarea mt-sm" rows={5}
              placeholder="Paste your resume text, skills, or background..."
              value={resume} onChange={e => { setResume(e.target.value); setUploadedFileName(''); }} />
          </details>
        </div>

        {/* Email */}
        <div className="form-group">
          <label>Email <span className="optional">(optional — receive your report by email)</span></label>
          <input
            className="text-input"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </div>

        <button className="btn-primary" onClick={handleStart} disabled={!finalRole.trim() || uploading}>
          Start Interview →
        </button>
        <p className="hint">The AI will ask 8 questions. Answer by typing or using your mic.</p>
      </div>
    </div>
  );
}
