import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FileText,
  Copy,
  Download,
  ExternalLink,
  PhoneCall,
  CheckCircle2,
  ShieldAlert,
  Search,
  Flag,
} from 'lucide-react';
import { useShield } from '../context/ShieldContext';
import { downloadIncidentPdfFile, formatIncidentReportText } from '../services/reportService';

const RISK_FILTERS = ['All', 'High', 'Medium', 'Low'];

export default function Reports() {
  const {
    incidents,
    highRiskCount,
    mediumRiskCount,
    lowRiskCount,
    user,
    isDemoMode,
    updateIncidentItem,
  } = useShield();

  const [searchParams] = useSearchParams();
  const requestedIncidentId = searchParams.get('incidentId');
  const [selectedId, setSelectedId] = useState(requestedIncidentId || null);

  useEffect(() => {
    if (requestedIncidentId) {
      setRiskFilter('All');
      setSelectedId(requestedIncidentId);
    }
  }, [requestedIncidentId]);
  const [riskFilter, setRiskFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [error, setError] = useState('');

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents.filter((inc) => {
      const level = String(inc.riskLevel || 'Low').toLowerCase();
      if (riskFilter !== 'All' && level !== riskFilter.toLowerCase()) return false;
      if (!q) return true;
      const id = String(inc.id || inc._id || '').toLowerCase();
      return (
        id.includes(q) ||
        String(inc.transcript || '').toLowerCase().includes(q) ||
        String(inc.explanation || '').toLowerCase().includes(q)
      );
    });
  }, [incidents, riskFilter, searchQuery]);

  const selectedIncident = useMemo(() => {
    if (filteredIncidents.length === 0) return null;
    if (selectedId) {
      return (
        filteredIncidents.find((inc) => (inc.id || inc._id) === selectedId) || filteredIncidents[0]
      );
    }
    return filteredIncidents[0];
  }, [filteredIncidents, selectedId]);

  const reportText = useMemo(() => {
    if (!selectedIncident) return '';
    return formatIncidentReportText(selectedIncident, user);
  }, [selectedIncident, user]);

  const handleCopyReport = async () => {
    if (!reportText) return;
    try {
      await navigator.clipboard.writeText(reportText);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = reportText;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleDownloadPdf = async () => {
    if (!selectedIncident) return;
    const id = selectedIncident.id || selectedIncident._id;
    setError('');
    setPdfBusy(true);
    try {
      if (isDemoMode || String(id).startsWith('demo-')) {
        const blob = new Blob([reportText], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `coercion-shield-report-${id}.txt`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } else {
        const pdfBlob = await downloadIncidentPdfFile(id);
        const url = URL.createObjectURL(pdfBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `coercion-shield-report-${id}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setError(err.message || 'Could not generate PDF report.');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleMarkReported = async () => {
    if (!selectedIncident || isDemoMode) return;
    const id = selectedIncident.id || selectedIncident._id;
    setStatusBusy(true);
    setError('');
    try {
      await updateIncidentItem(id, { status: 'reported' });
    } catch (err) {
      setError(err.message || 'Failed to update incident status.');
    } finally {
      setStatusBusy(false);
    }
  };

  const evidenceList =
    selectedIncident?.evidence?.length > 0
      ? selectedIncident.evidence
      : selectedIncident?.suspiciousPhrases || [];

  const confidencePct =
    typeof selectedIncident?.confidenceScore === 'number' && selectedIncident.confidenceScore > 0
      ? `${Math.round(selectedIncident.confidenceScore * 100)}%`
      : selectedIncident?.detectedCategories?.length > 0
      ? `${Math.round(
          Math.max(...selectedIncident.detectedCategories.map((c) => Number(c.confidence || 0))) * 100
        )}%`
      : 'N/A';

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

      {/* Filters & Counts Bar */}
      <div className="card">
        <div className="card-header-row" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div className="row-actions">
            {RISK_FILTERS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={`btn btn-sm ${riskFilter === lvl ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setRiskFilter(lvl)}
              >
                {lvl} (
                {lvl === 'All'
                  ? incidents.length
                  : lvl === 'High'
                  ? highRiskCount
                  : lvl === 'Medium'
                  ? mediumRiskCount
                  : lowRiskCount}
                )
              </button>
            ))}
          </div>

          <div className="input-with-icon" style={{ minWidth: '240px' }}>
            <Search size={16} className="input-icon" />
            <input
              id="incident-search-input"
              type="text"
              className="input input-padded"
              placeholder="Search transcript, evidence, ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="grid-2">
        {/* Incident History */}
        <div className="card">
          <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={19} style={{ color: '#2563eb' }} />
            Incident History ({filteredIncidents.length})
          </h3>

          {filteredIncidents.length === 0 ? (
            <p className="muted">
              No matching incidents found. Analyze text or audio on Dashboard / Live Monitoring to
              create persisted MongoDB reports.
            </p>
          ) : (
            <div className="incident-list">
              {filteredIncidents.map((inc) => {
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
                      {inc.summary || inc.explanation || 'Click to view full incident report.'}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Structured Incident Details + PDF Export */}
        <div className="card">
          <div className="card-header-row" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3 style={{ margin: 0 }}>Incident Report &amp; Evidence</h3>
            {selectedIncident && (
              <div className="row-actions">
                <button type="button" className="btn btn-outline btn-sm" onClick={handleCopyReport}>
                  {copied ? <CheckCircle2 size={15} /> : <Copy size={15} />}
                  {copied ? 'Copied!' : 'Copy'}
                </button>
                <button
                  type="button"
                  id="download-pdf-btn"
                  className="btn btn-primary btn-sm"
                  disabled={pdfBusy}
                  onClick={handleDownloadPdf}
                >
                  <Download size={15} />
                  {pdfBusy ? 'Generating PDF...' : 'Download PDF'}
                </button>
                {!isDemoMode && selectedIncident.status !== 'reported' && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={statusBusy}
                    onClick={handleMarkReported}
                  >
                    <Flag size={14} />
                    Mark Reported
                  </button>
                )}
              </div>
            )}
          </div>

          {error && (
            <div className="alert-inline alert-error" style={{ marginTop: '0.65rem' }}>
              {error}
            </div>
          )}

          {selectedIncident ? (
            <div className="page-stack" style={{ gap: '0.85rem', marginTop: '0.85rem' }}>
              <div className="phrase-chips">
                <span className="pill pill-info">
                  ID: {String(selectedIncident.id || selectedIncident._id)}
                </span>
                <span className="pill pill-idle">
                  Source: {selectedIncident.source || 'text_input'}
                  {selectedIncident.transcriptionMode
                    ? ` (${selectedIncident.transcriptionMode})`
                    : ''}
                </span>
                <span className="pill pill-idle" style={{ textTransform: 'capitalize' }}>
                  Status: {selectedIncident.status || 'flagged'}
                </span>
                <span className="pill pill-idle">Confidence: {confidencePct}</span>
              </div>

              <div>
                <div className="section-label">Evidence &amp; Categories</div>
                {evidenceList.length > 0 ? (
                  <div className="phrase-chips">
                    {evidenceList.map((ev) => (
                      <span key={ev} className="phrase-chip chip-high">
                        {ev}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="muted" style={{ margin: 0 }}>
                    No threat evidence phrases recorded.
                  </p>
                )}
              </div>

              <div>
                <div className="section-label">Explanation &amp; Recommended Actions</div>
                <p style={{ margin: '0.25rem 0', lineHeight: 1.5 }}>
                  {selectedIncident.summary || selectedIncident.explanation}
                </p>
              </div>

              <div>
                <div className="section-label">Formatted Cybercrime Report Preview</div>
                <pre className="report-preview">{reportText}</pre>
              </div>
            </div>
          ) : (
            <p className="muted" style={{ marginTop: '0.75rem' }}>
              Select an incident from the history list to inspect details or download its PDF
              report.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
