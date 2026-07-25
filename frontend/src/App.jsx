import { useState } from 'react';
import './App.css';
import { auditUrl } from './api';
import UrlForm from './components/UrlForm';
import ReportCard from './components/ReportCard';
import ErrorMessage from './components/ErrorMessage';

function App() {
  const [url, setUrl] = useState('');
  const [status, setStatus] = useState('idle');
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setStatus('loading');
    setError(null);

    try {
      const data = await auditUrl(url);
      setReport(data);
      setStatus('success');
    } catch (err) {
      setError(err);
      setStatus('error');
    }
  }

  return (
    <main className="app-shell">
      <header className="hero">
        <p className="eyebrow">Website Auditor</p>
        <h1>Inspect a page like a teammate would.</h1>
        <p className="hero-copy">
          Audit titles, descriptions, headings, missing alt text, and page-shell warnings in a single pass.
        </p>
      </header>

      <UrlForm value={url} onChange={(event) => setUrl(event.target.value)} onSubmit={handleSubmit} loading={status === 'loading'} />

      {status === 'success' && report ? <ReportCard report={report} /> : null}
      {status === 'error' ? <ErrorMessage error={error} /> : null}

      <footer className="credit-footer">
        <p>
          Built for Digital Heroes Training Task —{' '}
          <a href="https://digitalheroesco.com" target="_blank" rel="noopener noreferrer">
            digitalheroesco.com
          </a>
        </p>
      </footer>
    </main>
  );
}

export default App;
