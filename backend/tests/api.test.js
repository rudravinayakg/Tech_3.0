import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.FORCE_MEMORY_DB = 'true';
process.env.USE_MOCK_AI_FALLBACK = 'true';
process.env.AI_SERVICE_URL = 'http://127.0.0.1:59999';

const { connectDatabase } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const { resetMemoryStore } = await import('../src/models/memoryStore.js');

let server;
let baseUrl;
let token;
let sessionId;
let incidentId;

describe('Coercion Shield Backend REST API', () => {
  before(async () => {
    resetMemoryStore();
    await connectDatabase();
    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /api/health returns ok', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
  });

  it('POST /api/auth/register & login issue JWT', async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Student',
        email: 'student@example.com',
        password: 'password123',
        phone: '+919999999999'
      })
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    assert.ok(regBody.token);
    token = regBody.token;

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student@example.com',
        password: 'password123'
      })
    });
    assert.equal(loginRes.status, 200);
  });

  it('POST /api/sessions/start creates active session', async () => {
    const res = await fetch(`${baseUrl}/api/sessions/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ sourceType: 'microphone' })
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    sessionId = body.session.id;
    assert.equal(body.session.status, 'active');
  });

  it('POST /api/analysis/text flags digital arrest scam & skips benign police news', async () => {
    const benignRes = await fetch(`${baseUrl}/api/analysis/text`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        text: 'The police arrested a criminal yesterday.',
        source: 'sms_paste'
      })
    });
    assert.equal(benignRes.status, 200);
    const benign = await benignRes.json();
    assert.equal(benign.analysis.riskLevel, 'Low');
    assert.equal(benign.alert, null);

    const scamRes = await fetch(`${baseUrl}/api/analysis/text`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        text: 'I am a police officer from CBI. Do not disconnect this call. Transfer money immediately or you will be arrested.',
        source: 'whatsapp_paste',
        sessionId
      })
    });
    assert.equal(scamRes.status, 200);
    const scam = await scamRes.json();
    incidentId = scam.incidentId;
    assert.equal(scam.analysis.riskLevel, 'High');
    assert.ok(scam.alert);
  });

  it('GET /api/alerts, POST /api/reports, and POST /api/emergency/notify require confirmation', async () => {
    const alertsRes = await fetch(`${baseUrl}/api/alerts`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(alertsRes.status, 200);
    const alertsBody = await alertsRes.json();
    assert.equal(alertsBody.alerts.length, 1);

    const reportRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        incidentId,
        callerInfo: '+91-9000000000',
        platform: 'WhatsApp Video Call',
        notes: 'Fake CBI threat'
      })
    });
    assert.equal(reportRes.status, 201);

    const deniedRes = await fetch(`${baseUrl}/api/emergency/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ userConfirmed: false })
    });
    assert.equal(deniedRes.status, 400);

    const allowedRes = await fetch(`${baseUrl}/api/emergency/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ userConfirmed: true, incidentId })
    });
    assert.equal(allowedRes.status, 200);
    const allowedBody = await allowedRes.json();
    assert.equal(allowedBody.helpline.number, '1930');
  });

  it('POST /api/sessions/stop ends session', async () => {
    const res = await fetch(`${baseUrl}/api/sessions/stop`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ sessionId })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.session.status, 'stopped');
  });
});
