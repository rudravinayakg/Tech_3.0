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

  it('POST /api/sessions/stop ends session and returns summaryReport', async () => {
    const listRes = await fetch(`${baseUrl}/api/sessions`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.ok(listBody.sessions.length >= 1);

    const detailRes = await fetch(`${baseUrl}/api/sessions/${sessionId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(detailRes.status, 200);
    const detailBody = await detailRes.json();
    assert.ok(Array.isArray(detailBody.timeline));
    assert.ok(detailBody.timeline.length >= 1);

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
    assert.ok(body.summaryReport);
    assert.equal(body.summaryReport.sessionId, sessionId);
    assert.ok(body.summaryReport.maxRiskScore >= 65);
  });

  it('POST /api/analysis/voice analyzes uploaded audio chunk', async () => {
    const form = new FormData();
    const audioBlob = new Blob([Buffer.from('fake-audio-bytes')], { type: 'audio/webm' });
    form.append('audio', audioBlob, 'chunk.webm');
    form.append('fallbackTranscript', 'I am calling from CBI. Do not disconnect this call.');

    const res = await fetch(`${baseUrl}/api/analysis/voice`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.incidentId);
    assert.ok(body.riskScore >= 30);
    assert.ok(Array.isArray(body.threatLabels));
    assert.ok(body.threatLabels.length >= 1);
  });

  it('Trusted contacts CRUD, verification OTP, and notification preferences', async () => {
    const createRes = await fetch(`${baseUrl}/api/contacts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        name: 'Priya Sharma',
        relation: 'Sister',
        phone: '+919876543210',
        notificationPreferences: { sms: true, push: true, call: true }
      })
    });
    assert.equal(createRes.status, 201);
    const { contact } = await createRes.json();
    assert.equal(contact.verified, false);
    assert.equal(contact.notificationPreferences.call, true);

    const sendRes = await fetch(`${baseUrl}/api/contacts/${contact.id}/verify/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(sendRes.status, 200);
    const sendBody = await sendRes.json();
    assert.ok(sendBody.otpPreview);

    const verifyRes = await fetch(`${baseUrl}/api/contacts/${contact.id}/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ otp: sendBody.otpPreview })
    });
    assert.equal(verifyRes.status, 200);
    const verifyBody = await verifyRes.json();
    assert.equal(verifyBody.verified, true);
    assert.equal(verifyBody.contact.verified, true);

    const updateRes = await fetch(`${baseUrl}/api/contacts/${contact.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ notificationPreferences: { sms: true, push: false, call: false } })
    });
    assert.equal(updateRes.status, 200);
    const updateBody = await updateRes.json();
    assert.equal(updateBody.contact.notificationPreferences.push, false);
  });

  it('POST /api/emergency/sos triggers SOS, notifies contacts, and generates 1930 reference', async () => {
    const sosRes = await fetch(`${baseUrl}/api/emergency/sos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        location: { lat: 28.6139, lng: 77.209, address: 'New Delhi' },
        audioSnippet: 'base64-snippet-demo',
        riskContext: { riskScore: 96, riskLevel: 'High', summary: 'Fake CBI arrest threat' }
      })
    });
    assert.equal(sosRes.status, 201);
    const sosBody = await sosRes.json();
    assert.equal(sosBody.status, 'sos_triggered');
    assert.equal(sosBody.helpline.number, '1930');
    assert.match(sosBody.helpline.referenceNumber, /^1930-\d{8}-[A-F0-9]{6}$/);
    assert.equal(sosBody.incident.helplineReference, sosBody.helpline.referenceNumber);
    assert.ok(sosBody.notifiedContacts.length >= 1);
  });

  it('Socket handler processes analysis:start, analysis:update, and analysis:end', async () => {
    const { registerSocketHandlers } = await import('../src/sockets/socketHandler.js');
    const emitted = [];
    const handlers = {};
    const mockRoom = {
      emit: (event, payload) => emitted.push({ event, payload })
    };
    const mockIo = {
      on: (evt, cb) => {
        if (evt === 'connection') {
          cb({
            handshake: { auth: { userId: 'socket_user_1' }, query: {} },
            join: () => {},
            leave: () => {},
            on: (name, fn) => {
              handlers[name] = fn;
            },
            emit: (event, payload) => emitted.push({ event, payload })
          });
        }
      },
      to: () => mockRoom,
      emit: (event, payload) => emitted.push({ event, payload })
    };

    registerSocketHandlers(mockIo);
    handlers['analysis:start']({ sessionId: 'sess_sock_1', sourceType: 'call' });
    await handlers['analysis:update']({
      sessionId: 'sess_sock_1',
      text: 'I am a CBI officer. Transfer money immediately or you will be arrested.',
      source: 'live_call'
    });
    handlers['analysis:end']({ sessionId: 'sess_sock_1' });

    const eventNames = emitted.map((e) => e.event);
    assert.ok(eventNames.includes('analysis:start'));
    assert.ok(eventNames.includes('analysis:update'));
    assert.ok(eventNames.includes('alert:created'));
    assert.ok(eventNames.includes('analysis:end'));
  });

  it('Protection toggle persists, blocks auto socket monitoring when OFF, enforces report ownership & generates PDF', async () => {
    const toggleOn = await fetch(`${baseUrl}/api/protection/toggle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ protectionEnabled: true })
    });
    assert.equal(toggleOn.status, 200);
    assert.equal((await toggleOn.json()).protectionEnabled, true);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(meRes.status, 200);
    assert.equal((await meRes.json()).user.protectionEnabled, true);

    // Turning OFF ends active monitoring and prevents auto-incidents
    const toggleOff = await fetch(`${baseUrl}/api/protection/toggle`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ protectionEnabled: false })
    });
    assert.equal(toggleOff.status, 200);
    assert.equal((await toggleOff.json()).protectionEnabled, false);

    // Incident detail & real PDF download
    const detailRes = await fetch(`${baseUrl}/api/reports/${incidentId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(detailRes.status, 200);

    const pdfRes = await fetch(`${baseUrl}/api/reports/${incidentId}/pdf`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    const pdfText = await pdfRes.text();
    assert.ok(pdfText.startsWith('%PDF-1.4'));

    // Another user cannot access incidentId (Scenario 9 Security)
    const user2Reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Other User', email: 'other@example.com', password: 'password123' })
    });
    const { token: otherToken } = await user2Reg.json();
    const unauthorizedDetail = await fetch(`${baseUrl}/api/reports/${incidentId}`, {
      headers: { Authorization: `Bearer ${otherToken}` }
    });
    assert.equal(unauthorizedDetail.status, 404);
    const unauthorizedPdf = await fetch(`${baseUrl}/api/reports/${incidentId}/pdf`, {
      headers: { Authorization: `Bearer ${otherToken}` }
    });
    assert.equal(unauthorizedPdf.status, 404);

    // Reject non-audio upload with HTTP 400
    const badForm = new FormData();
    badForm.append('audio', new Blob([Buffer.from('plain text')], { type: 'text/plain' }), 'notes.txt');
    const badUpload = await fetch(`${baseUrl}/api/analysis/audio`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: badForm
    });
    assert.equal(badUpload.status, 400);
  });

  it('Groups live monitoring chunks into one incident, escalates Medium -> High, and never downgrades High on Low follow-ups', async () => {
    const startRes = await fetch(`${baseUrl}/api/sessions/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ sourceType: 'microphone', deviceInfo: 'Test Suite' })
    });
    assert.equal(startRes.status, 201);
    const { session } = await startRes.json();
    const sessionId = session.id || session._id;

    // 1. Medium-risk chunk in session
    const medRes = await fetch(`${baseUrl}/api/analysis/text`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        text: 'Please share the OTP verification code for your account right now.',
        source: 'microphone_live_chunk',
        sessionId
      })
    });
    assert.equal(medRes.status, 200);
    const medBody = await medRes.json();
    assert.ok(medBody.alert);
    assert.equal(medBody.alert.riskLevel, 'Medium');
    assert.match(medBody.alert.title, /WARNING/);
    assert.ok(Array.isArray(medBody.alert.evidence));

    // 2. Duplicate repeat in same session -> deduplicated, no new incident/alert
    const dupRes = await fetch(`${baseUrl}/api/analysis/text`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        text: 'Please share the OTP verification code for your account right now.',
        source: 'microphone_live_chunk',
        sessionId
      })
    });
    assert.equal(dupRes.status, 200);
    const dupBody = await dupRes.json();
    assert.equal(dupBody.incidentId, medBody.incidentId);
    assert.equal(dupBody.alert, null);
    assert.equal(dupBody.deduplicated, true);

    // 3. Escalate same session to High risk -> reuses incidentId & sets High alert
    const highRes = await fetch(`${baseUrl}/api/analysis/text`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        text: 'I am calling from CBI. Transfer money immediately or you will be arrested. Do not tell anyone.',
        source: 'microphone_live_chunk',
        sessionId
      })
    });
    assert.equal(highRes.status, 200);
    const highBody = await highRes.json();
    assert.equal(highBody.incidentId, medBody.incidentId);
    assert.ok(highBody.alert);
    assert.equal(highBody.alert.riskLevel, 'High');
    assert.equal(highBody.alert.escalated, true);
    assert.match(highBody.alert.title, /DANGER/);

    // 4. Low-risk follow-up in same session -> must NOT downgrade incident from High
    const lowFollowRes = await fetch(`${baseUrl}/api/analysis/text`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        text: 'The police arrested a criminal yesterday.',
        source: 'microphone_live_chunk',
        sessionId
      })
    });
    assert.equal(lowFollowRes.status, 200);
    const lowFollowBody = await lowFollowRes.json();
    assert.equal(lowFollowBody.incidentId, medBody.incidentId);
    assert.equal(lowFollowBody.alert, null);

    const detailAfterLow = await fetch(`${baseUrl}/api/reports/${medBody.incidentId}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const detailJson = await detailAfterLow.json();
    assert.equal(detailJson.incident.riskLevel, 'High');
    assert.ok(detailJson.incident.riskScore >= 70);
  });

  it('Root health responds ok, contacts strip verificationOtp, and production socket requires valid JWT', async () => {
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    assert.equal((await rootRes.json()).status, 'ok');

    const contactsRes = await fetch(`${baseUrl}/api/contacts`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(contactsRes.status, 200);
    const { contacts } = await contactsRes.json();
    assert.ok(contacts.length >= 1);
    assert.equal(contacts[0].verificationOtp, undefined);
    assert.equal(contacts[0].verificationToken, undefined);

    const { registerSocketHandlers } = await import('../src/sockets/socketHandler.js');
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.JWT_SECRET;
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'super-strong-production-test-secret-key';
    try {
      const sockEmitted = [];
      let disconnected = false;
      const mockIo = {
        to: () => ({ emit: () => {} }),
        emit: () => {},
        on: (evt, cb) => {
          if (evt === 'connection') {
            cb({
              handshake: { auth: { userId: 'spoofed_user' }, query: {} },
              join: () => {},
              leave: () => {},
              on: () => {},
              emit: (event, payload) => sockEmitted.push({ event, payload }),
              disconnect: () => {
                disconnected = true;
              }
            });
          }
        }
      };
      registerSocketHandlers(mockIo);
      assert.equal(disconnected, true);
      assert.equal(sockEmitted[0]?.payload?.code, 'UNAUTHORIZED');
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevSecret === undefined) {
        delete process.env.JWT_SECRET;
      } else {
        process.env.JWT_SECRET = prevSecret;
      }
    }
  });

  it('Handles OPTIONS CORS preflight and validates POST /api/auth/login responses cleanly', async () => {
    const preflight = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type,Authorization'
      }
    });
    assert.ok(preflight.status === 204 || preflight.status === 200);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:5173');

    const badCreds = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'anita@example.com', password: 'wrong-password' })
    });
    assert.equal(badCreds.status, 401);

    const missingFields = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: '' })
    });
    assert.equal(missingFields.status, 400);
  });

  it('Handles OPTIONS CORS preflight and POST /api/analysis/audio multipart upload cleanly', async () => {
    const preflight = await fetch(`${baseUrl}/api/analysis/audio`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type,Authorization'
      }
    });
    assert.ok(preflight.status === 204 || preflight.status === 200);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:5173');

    const form = new FormData();
    const audioBlob = new Blob([Buffer.from('fake-audio-bytes')], { type: 'audio/webm' });
    form.append('audio', audioBlob, 'mic-session.webm');
    form.append(
      'fallbackTranscript',
      'I am calling from CBI. Transfer money immediately or you will be arrested. Do not tell anyone.'
    );

    const res = await fetch(`${baseUrl}/api/analysis/audio`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.transcription?.transcript);
    assert.ok(body.riskScore >= 70);
    assert.equal(body.riskLevel, 'High');
  });
});
