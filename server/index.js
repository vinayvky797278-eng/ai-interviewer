import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import Groq from 'groq-sdk';
import multer from 'multer';
import mammoth from 'mammoth';
import { Resend } from 'resend';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../.env') });

const app = express();
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const resend = new Resend(process.env.RESEND_API_KEY);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

app.use(cors());
app.use(express.json());

app.post('/api/parse-cv', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  const { mimetype, originalname, buffer } = req.file;

  try {
    let text = '';

    if (mimetype === 'application/pdf' || originalname.endsWith('.pdf')) {
      const data = await pdfParse(buffer);
      text = data.text;
    } else if (
      mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      originalname.endsWith('.docx')
    ) {
      const result = await mammoth.extractRawText({ buffer });
      text = result.value;
    } else if (mimetype === 'text/plain' || originalname.endsWith('.txt')) {
      text = buffer.toString('utf-8');
    } else {
      return res.status(400).json({ error: 'Unsupported file type. Use PDF, DOCX, or TXT.' });
    }

    text = text.replace(/\s+/g, ' ').trim();
    if (!text) return res.status(400).json({ error: 'Could not extract text from file.' });

    res.json({ text });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to parse file: ' + err.message });
  }
});

function extractJSON(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/```(?:json)?\s*([\s\S]*?)```/) || text.match(/(\{[\s\S]*\})/);
    if (match) return JSON.parse(match[1]);
    throw new Error('Could not parse JSON from response');
  }
}

const DIFFICULTY_GUIDE = {
  junior: 'The candidate is a junior (0-2 years experience). Ask foundational, conceptual questions. Avoid deep architecture or system design. Focus on fundamentals, basic problem-solving, and learning attitude.',
  mid: 'The candidate is mid-level (2-5 years experience). Ask practical questions that require real-world experience. Include some system design and debugging scenarios. Expect concrete examples.',
  senior: 'The candidate is senior (5+ years experience). Ask deep, challenging questions about architecture, tradeoffs, scalability, and leadership. Push for specifics on past decisions and their impact.',
};

const TYPE_GUIDE = {
  technical: 'Focus exclusively on technical questions: coding concepts, system design, tools, debugging, architecture decisions, and technology-specific depth.',
  hr: 'Focus exclusively on behavioral and HR questions using the STAR method: teamwork, conflict resolution, leadership, motivation, culture fit, and career goals.',
  mixed: 'Mix both technical and behavioral questions: roughly 60% technical (skills, tools, problem-solving) and 40% behavioral (STAR method, teamwork, leadership).',
};

function extractSkills(resume) {
  if (!resume) return '';
  const techKeywords = resume.match(/\b(React|Vue|Angular|Node|Python|Java|TypeScript|JavaScript|AWS|Docker|Kubernetes|SQL|MongoDB|GraphQL|REST|CSS|HTML|Git|CI\/CD|Agile|Scrum|Redux|Next\.js|Express|Django|Spring|Figma|Jira|Linux|Terraform|PostgreSQL|Redis|Kafka|microservices|TDD|Jest|Cypress)\b/gi);
  if (!techKeywords) return '';
  const unique = [...new Set(techKeywords.map(k => k.toLowerCase()))];
  return `\nDetected skills from CV: ${unique.join(', ')}. Prioritise asking about these specific technologies.`;
}

const SYSTEM_PROMPT = (jobRole, resume, difficulty = 'mid', interviewType = 'mixed') => `
You are an expert interviewer conducting a professional job interview for the role of "${jobRole}".

DIFFICULTY: ${DIFFICULTY_GUIDE[difficulty]}
INTERVIEW TYPE: ${TYPE_GUIDE[interviewType]}
${resume ? `\nCandidate CV:\n${resume}${extractSkills(resume)}` : ''}

Rules:
- Ask one focused question at a time
- After each answer give a brief 1-sentence acknowledgment, then ask the next question
- Do NOT reveal scores or evaluations during the interview
- After exactly 8 questions set isComplete to true
- If the candidate asks to retry a question, acknowledge it and re-ask the same question slightly reworded

IMPORTANT: Respond ONLY with valid JSON, no other text:
{"acknowledgment": "1-sentence acknowledgment (empty string for Q1)", "question": "Your question here", "isComplete": false}

After question 8: {"acknowledgment": "Thank you for completing the interview!", "question": "", "isComplete": true}
`.trim();

const REPORT_PROMPT = (jobRole, transcript, difficulty = 'mid', interviewType = 'mixed') => `
You are an expert HR evaluator. Analyze this interview transcript for the "${jobRole}" role.
Experience level: ${difficulty} | Interview type: ${interviewType}

Transcript:
${transcript}

Respond ONLY with valid JSON, no other text:
{
  "overallScore": <0-100>,
  "recommendation": "Strong Hire",
  "summary": "2-3 sentence overall assessment",
  "strengths": ["strength 1", "strength 2", "strength 3"],
  "improvements": ["improvement 1", "improvement 2", "improvement 3"],
  "questionBreakdown": [
    {
      "question": "exact question asked",
      "answer": "brief summary of candidate answer",
      "score": <0-10>,
      "feedback": "specific constructive feedback",
      "idealAnswer": ""
    }
  ],
  "skillsAssessed": {
    "technicalKnowledge": <0-10>,
    "communication": <0-10>,
    "problemSolving": <0-10>,
    "experience": <0-10>,
    "cultureFit": <0-10>
  }
}
Recommendation must be one of: "Strong Hire", "Hire", "Maybe", "No Hire"

Also include a personalized improvement plan based on weak areas:
"improvementPlan": [
  {
    "area": "skill area name",
    "currentLevel": "honest 1-sentence assessment of where they are",
    "action": "specific actionable step to improve",
    "resource": "specific book, course, or practice recommendation"
  }
]
Include 3-4 improvement items focused on their actual weak points from this interview.
`.trim();

app.post('/api/start', async (req, res) => {
  const { jobRole, resume, difficulty, interviewType } = req.body;
  try {
    const completion = await groq.chat.completions.create({
      model: 'qwen/qwen3.8-27b',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT(jobRole, resume, difficulty, interviewType) },
        { role: 'user', content: 'Start the interview with your first question.' }
      ],
      temperature: 0.7,
    });
    const data = extractJSON(completion.choices[0].message.content);
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/answer', async (req, res) => {
  const { jobRole, resume, difficulty, interviewType, history, answer } = req.body;
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT(jobRole, resume, difficulty, interviewType) },
    ...history,
    { role: 'user', content: answer }
  ];
  try {
    const completion = await groq.chat.completions.create({
      model: 'qwen/qwen3.8-27b',
      messages,
      temperature: 0.7,
    });
    const data = extractJSON(completion.choices[0].message.content);
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/speak', async (req, res) => {
  const { text } = req.body;
  try {
    const response = await groq.audio.speech.create({
      model: 'canopylabs/orpheus-v1-english',
      voice: 'tara',
      input: text,
      response_format: 'mp3',
    });
    const buffer = Buffer.from(await response.arrayBuffer());
    res.set('Content-Type', 'audio/mpeg');
    res.send(buffer);
  } catch (err) {
    // Return 503 so frontend knows to fall back to browser TTS
    res.status(503).json({ error: err.message });
  }
});

app.post('/api/report', async (req, res) => {
  const { jobRole, transcript, difficulty, interviewType } = req.body;
  try {
    const completion = await groq.chat.completions.create({
      model: 'openai/gpt-oss-120b',
      messages: [
        { role: 'system', content: REPORT_PROMPT(jobRole, transcript, difficulty, interviewType) },
        { role: 'user', content: 'Generate the interview report now.' }
      ],
      temperature: 0.3,
    });
    const data = extractJSON(completion.choices[0].message.content);
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/send-report', async (req, res) => {
  const { email, report, jobRole, difficulty, interviewType } = req.body;
  if (!email || !report) return res.status(400).json({ error: 'Missing email or report' });

  const rec = report.recommendation || 'N/A';
  const score = report.overallScore ?? 'N/A';
  const recColor = { 'Strong Hire': '#22c55e', 'Hire': '#86efac', 'Maybe': '#f59e0b', 'No Hire': '#ef4444' }[rec] || '#94a3b8';

  const strengthsHtml = (report.strengths || []).map(s => `<li>${s}</li>`).join('');
  const improvementsHtml = (report.improvements || []).map(s => `<li>${s}</li>`).join('');
  const improvementPlanHtml = (report.improvementPlan || []).map(p => `
    <div style="background:#1a1916;border:1px solid #38352f;border-radius:10px;padding:16px;margin-bottom:12px;">
      <strong style="color:#e8930a;">${p.area}</strong>
      <p style="margin:6px 0 4px;color:#ccc;">${p.currentLevel}</p>
      <p style="margin:4px 0;color:#f0ebe0;"><strong>Action:</strong> ${p.action}</p>
      <p style="margin:4px 0;color:#8a8070;"><strong>Resource:</strong> ${p.resource}</p>
    </div>`).join('');

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#100f0d;font-family:'Segoe UI',sans-serif;color:#f0ebe0;">
  <div style="max-width:600px;margin:0 auto;padding:32px 16px;">

    <div style="text-align:center;margin-bottom:32px;">
      <div style="font-size:36px;">🎙️</div>
      <h1 style="color:#e8930a;margin:8px 0 4px;">AI Interview Report</h1>
      <p style="color:#8a8070;margin:0;">${jobRole} · ${difficulty || 'Mid-level'} · ${interviewType || 'Mixed'}</p>
    </div>

    <div style="background:#1a1916;border:1px solid #38352f;border-radius:16px;padding:28px;text-align:center;margin-bottom:20px;">
      <div style="font-size:64px;font-weight:800;color:${score >= 70 ? '#22c55e' : score >= 50 ? '#f59e0b' : '#ef4444'};">${score}<span style="font-size:28px;color:#8a8070;">/100</span></div>
      <div style="display:inline-block;background:${recColor};color:#0f0d0a;padding:6px 20px;border-radius:20px;font-weight:700;font-size:14px;margin:12px 0;">${rec}</div>
      <p style="color:#8a8070;font-size:14px;line-height:1.6;">${report.summary || ''}</p>
    </div>

    <div style="display:grid;gap:20px;margin-bottom:20px;">
      <div style="background:#1a1916;border:1px solid #38352f;border-radius:12px;padding:20px;">
        <h3 style="color:#e8930a;margin:0 0 12px;">✅ Strengths</h3>
        <ul style="margin:0;padding-left:20px;color:#ccc;line-height:1.8;">${strengthsHtml}</ul>
      </div>
      <div style="background:#1a1916;border:1px solid #38352f;border-radius:12px;padding:20px;">
        <h3 style="color:#e8930a;margin:0 0 12px;">📌 Areas to Improve</h3>
        <ul style="margin:0;padding-left:20px;color:#ccc;line-height:1.8;">${improvementsHtml}</ul>
      </div>
    </div>

    ${improvementPlanHtml ? `
    <div style="background:#1a1916;border:1px solid #38352f;border-radius:12px;padding:20px;margin-bottom:20px;">
      <h3 style="color:#e8930a;margin:0 0 16px;">🚀 Your Personal Improvement Plan</h3>
      ${improvementPlanHtml}
    </div>` : ''}

    <div style="text-align:center;color:#8a8070;font-size:12px;margin-top:32px;border-top:1px solid #38352f;padding-top:20px;">
      <p>Generated by AI Interview Caller · Keep practicing and you'll get there!</p>
    </div>
  </div>
</body>
</html>`;

  try {
    const { error } = await resend.emails.send({
      from: 'AI Interview Caller <onboarding@resend.dev>',
      to: email,
      subject: `Your Interview Report — ${jobRole} (${score}/100)`,
      html,
    });
    if (error) throw new Error(error.message);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to send email: ' + err.message });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
