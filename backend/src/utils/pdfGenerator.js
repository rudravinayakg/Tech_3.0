/**
 * Zero-dependency valid PDF 1.4 generator for Coercion Shield incident reports.
 * Produces a genuine, printable multi-line PDF document viewable in all browsers and PDF readers.
 */

function escapePdfText(str) {
  return String(str || '')
    .replace(/[^\x20-\x7E]/g, (ch) => (ch === '₹' ? 'INR ' : '?'))
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(text, maxChars = 84) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (`${current} ${w}`.length <= maxChars) {
      current = `${current} ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function buildIncidentReportLines(incident, user) {
  const id = String(incident.id || incident._id || 'N/A');
  const created = incident.createdAt ? new Date(incident.createdAt).toLocaleString() : new Date().toLocaleString();
  const categories = (incident.detectedCategories || [])
    .map((c) => `${c.label || c.category} (${Math.round(Number(c.confidence || 0) * 100)}%)`)
    .join('; ') || 'None';
  const evidence = (incident.evidence || []).join(' | ') || 'None recorded';
  const confidencePct =
    typeof incident.confidenceScore === 'number'
      ? `${Math.round(incident.confidenceScore * 100)}%`
      : 'N/A';

  const rawRows = [
    'COERCION SHIELD - DIGITAL ARREST & FRAUD INCIDENT REPORT',
    '====================================================================================',
    `Incident ID       : ${id}`,
    `Incident Date     : ${created}`,
    `Incident Status   : ${String(incident.status || 'flagged').toUpperCase()}`,
    `Citizen Name      : ${user?.name || 'Citizen User'}`,
    `Citizen Email     : ${user?.email || 'Not provided'}`,
    `Input Source      : ${incident.source || 'text_input'}${incident.transcriptionMode ? ` (STT: ${incident.transcriptionMode})` : ''}`,
    `Risk Score        : ${incident.riskScore ?? 0}/100 (${incident.riskLevel || 'Low'}) - Heuristic Severity`,
    `Detection Conf.   : ${confidencePct} (Pattern/Context Strength, separate from Risk Score)`,
    '------------------------------------------------------------------------------------',
    'DETECTED THREAT CATEGORIES:',
    ...wrapLine(categories),
    '',
    'SUPPORTING EVIDENCE:',
    ...wrapLine(evidence),
    '',
    'ANALYSIS EXPLANATION:',
    ...wrapLine(incident.summary || incident.explanation || 'No explanation provided.'),
    ...(incident.summary && incident.explanation && incident.summary !== incident.explanation
      ? wrapLine(incident.explanation)
      : []),
    '',
    'ANALYZED TRANSCRIPT / INPUT:',
    ...wrapLine(incident.transcript || '[Transcript omitted per privacy settings]'),
    '',
    'RECOMMENDED SAFETY ACTIONS:',
    ...((incident.recommendedActions || []).length
      ? incident.recommendedActions.flatMap((a, i) => wrapLine(`${i + 1}. ${a}`))
      : ['1. Verify caller independently via official channels before taking action.']),
    '',
    ...(incident.callerInfo || incident.platform || incident.notes
      ? [
          'PRESERVED METADATA:',
          `Caller Info: ${incident.callerInfo || 'N/A'} | Platform: ${incident.platform || 'N/A'}`,
          ...wrapLine(`Notes: ${incident.notes || 'None'}`),
          ''
        ]
      : []),
    '------------------------------------------------------------------------------------',
    'OFFICIAL CYBERCRIME REPORTING (INDIA):',
    'Helpline: 1930 (24x7 National Cyber Crime Helpline)',
    'Portal  : https://cybercrime.gov.in/',
    `Generated: ${new Date().toISOString()}`
  ];

  return rawRows;
}

export function generateIncidentPdfBuffer(incident, user) {
  const allLines = buildIncidentReportLines(incident, user);
  const linesPerPage = 48;
  const pages = [];
  for (let i = 0; i < allLines.length; i += linesPerPage) {
    pages.push(allLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push(['Coercion Shield Report']);

  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>');
  const boldFontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>');
  const pageIds = [];

  for (const pageLines of pages) {
    const streamCmds = ['BT', `/F2 11 Tf`, '42 752 Td', '14 TL'];
    pageLines.forEach((line, idx) => {
      if (idx === 1) {
        streamCmds.push('/F1 9.5 Tf');
      }
      streamCmds.push(`(${escapePdfText(line)}) Tj T*`);
    });
    streamCmds.push('ET');
    const contentStr = streamCmds.join('\n');
    const contentId = addObj(`<< /Length ${Buffer.byteLength(contentStr, 'latin1')} >>\nstream\n${contentStr}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent PAGES_REF /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R /F2 ${boldFontId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  const pagesId = addObj(`<< /Type /Pages /Kids [${pageIds.map((p) => `${p} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  // Replace PAGES_REF placeholder cleanly
  for (const pId of pageIds) {
    objects[pId - 1] = objects[pId - 1].replace('PAGES_REF', `${pagesId} 0 R`);
  }

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}
