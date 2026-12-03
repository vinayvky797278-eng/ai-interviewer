import { useState } from 'react';
import Setup from './components/Setup';
import Interview from './components/Interview';
import Report from './components/Report';
import './App.css';

export default function App() {
  const [screen, setScreen] = useState('setup');
  const [config, setConfig] = useState(null);
  const [report, setReport] = useState(null);

  const handleStart = (jobRole, resume, difficulty, interviewType, email) => {
    setConfig({ jobRole, resume, difficulty, interviewType, email });
    setScreen('interview');
  };

  const handleComplete = (reportData) => {
    setReport(reportData);
    setScreen('report');
  };

  const handleRestart = () => {
    setConfig(null);
    setReport(null);
    setScreen('setup');
  };

  return (
    <div className="app">
      {screen === 'setup' && <Setup onStart={handleStart} />}
      {screen === 'interview' && <Interview config={config} onComplete={handleComplete} onRestart={handleRestart} />}
      {screen === 'report' && <Report report={report} jobRole={config?.jobRole} config={config} onRestart={handleRestart} />}
    </div>
  );
}
