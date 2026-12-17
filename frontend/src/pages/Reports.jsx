import { useMemo, useState } from 'react';
import {
  FileText,
  Copy,
  Download,
  ExternalLink,
  PhoneCall,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { useShield } from '../context/ShieldContext';
import { formatIncidentReportText } from '../services/reportService';

export default function Reports() {
  const { incidents, user } = useShield();
  const [selectedId, setSelectedId] = useState(null);
  const [copied, setCopied] = useState(false);

  const selectedIncident = useMemo(() => {
    if (incidents.length === 0) return null;
    if (selectedId) {
      return incidents.find((inc) => (inc.id || inc._id) === selectedId) || incidents[0];
    }
    return incidents[0];
  }, [incidents, selectedId]);

  const reportText = useMemo(() => {
    if (!selectedIncident) return '';
    return formatIncidentReportText(selectedIncident, user);
  }, [selectedIncident, user]);

  const handleCopyReport = async () => {
    if (!reportText) return;
    try {
      await navigator.clipboard.writeText(reportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // fallback
      const textarea = document.createElement('textarea');
      textarea.value = reportText;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDownloadReport = () => {
    if (!reportText) return;
    const blob = new Blob([reportText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cybercrime-incident-report-${Date.now()}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page-stack">
      {/* Official Cybercrime Reporting Guidance */}
      <div className="card cybercrime-card">
        <div className="cybercrime-content">
          <div>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <ShieldAlert size={20} style={{ color: '#dc2626' }} />
              Official Indian Cybercrime Reporting Guidance
            </h3>
            <p className="muted" style={{ margin: '0.4rem 0 0', lineHeight: 1.55 }}>
              If you have been threatened by fake Police/CBI/ED officers or transferred money under
              coercion, report immediately on the official National Cybercrime Reporting Portal or
              call <strong>1930</strong> within the golden hour.
            </p>
          </div>
          <div className="row-actions">
            <a
              href="https://cybercrime.gov.in/"
              target="_blank"
              rel="noreferrer"
              className="btn btn-primary"
            >
              Open cybercrime.gov.in
              <ExternalLink size={16} />
            </a>
            <a href="tel:1930" className="btn btn-danger">
              <PhoneCall size={16} />
              Call Helpline 1930
            </a>
          </div>
        </div>
      </div>

      <div className="grid-2">
        {/* Incident History */}
        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={19} style={{ color: '#2563eb' }} />
            Incident History ({incidents.length})
          </h3>

          {incidents.length === 0 ? (
            <p className="muted">
              No incidents recorded yet. Analyze a conversation on Live Monitoring or AI Risk
              Detection to generate an incident record.
            </p>
          ) : (
            <div className="incident-list">
              {incidents.map((inc) => {
                const id = inc.id || inc._id;
                const level = String(inc.riskLevel || 'LOW').toUpperCase();
                const badgeClass =
                  level === 'HIGH'
                    ? 'badge-high'
                    : level === 'MEDIUM'
                    ? 'badge-medium'
                    : 'badge-low';
                const isSelected = (selectedIncident?.id || selectedIncident?._id) === id;

                return (
                  <button
                    key={id}
                    type="button"
                    className={`incident-card-btn ${isSelected ? 'incident-selected' : ''}`}
                    onClick={() => setSelectedId(id)}
                  >
                    <div className="incident-top">
                      <span className={`badge ${badgeClass}`}>
                        {level} • {inc.riskScore}/100
                      </span>
                      <span className="muted" style={{ fontSize: '0.78rem' }}>
                        {inc.createdAt ? new Date(inc.createdAt).toLocaleString() : 'Just now'}
                      </span>
                    </div>
                    <div className="incident-transcript">&ldquo;{inc.transcript}&rdquo;</div>
                    <div className="incident-explanation">
                      {inc.explanation || inc.summary || 'Click to generate incident summary.'}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Generated Incident Summary */}
        <div className="card">
          <div className="card-header-row">
            <h3 style={{ margin: 0 }}>Incident Summary Report</h3>
            {selectedIncident && (
              <div className="row-actions">
                <button type="button" className="btn btn-outline btn-sm" onClick={handleCopyReport}>
                  {copied ? <CheckCircle2 size={15} /> : <Copy size={15} />}
                  {copied ? 'Copied!' : 'Copy Report'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleDownloadReport}
                >
                  <Download size={15} />
                  Download .TXT
                </button>
              </div>
            )}
          </div>

          {selectedIncident ? (
            <>
              <p className="muted" style={{ marginTop: '0.3rem' }}>
                Ready to copy and paste into your complaint on{' '}
                <a href="https://cybercrime.gov.in/" target="_blank" rel="noreferrer">
                  cybercrime.gov.in
                </a>
                .
              </p>
              <pre className="report-preview">{reportText}</pre>
            </>
          ) : (
            <p className="muted">Select an incident from the history list to generate a report.</p>
          )}
        </div>
      </div>
    </div>
  );
}
