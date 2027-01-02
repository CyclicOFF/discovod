import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { generateTotpCode } from '../dist/utils/totp.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close((err) => {
        if (err) reject(err);
        else resolve(addr.port);
      });
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Backend failed to start within ${timeoutMs}ms`);
}

describe('Discovod Backend API & WebSocket Gateway', () => {
  let tmpDir;
  let port;
  let baseUrl;
  let wsUrl;
  let child;

  let adminToken;
  let adminUser;
  let secondToken;
  let inviteCode;
  let secondUser;
  let createdServer;
  let createdChannelId;
  let createdMessageId;
  let serverInviteCode;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'discovod-test-'));
    port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    wsUrl = `ws://127.0.0.1:${port}/ws`;

    child = spawn(process.execPath, ['dist/server.js'], {
      cwd: BACKEND_ROOT,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        HOST: '127.0.0.1',
        PORT: String(port),
        DB_PATH: path.join(tmpDir, 'test.db'),
        UPLOADS_DIR: path.join(tmpDir, 'uploads'),
        BACKUP_DIR: path.join(tmpDir, 'backups'),
        JWT_SECRET: 'ci-test-secret-key-123456'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    await waitForHealth(baseUrl);
  });

  after(async () => {
    if (child && child.exitCode === null) {
      await new Promise((resolve) => {
        child.once('exit', resolve);
        child.kill('SIGTERM');
        setTimeout(() => {
          if (child.exitCode === null) child.kill('SIGKILL');
          resolve();
        }, 3000).unref();
      });
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('GET /api/health returns ok status', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'Discovod Backend');
  });

  test('Protected endpoints reject unauthenticated requests', async () => {
    const serversRes = await fetch(`${baseUrl}/api/servers`);
    assert.equal(serversRes.status, 401);

    const messagesRes = await fetch(`${baseUrl}/api/messages`);
    assert.equal(messagesRes.status, 401);
  });

  test('Registration requires invite code and seeds admin via DISCOVOD-ADMIN', async () => {
    const noInviteRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'noinvite',
        password: 'password123'
      })
    });
    assert.equal(noInviteRes.status, 400);

    const adminRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'adminuser',
        displayName: 'Admin User',
        email: 'admin@example.com',
        password: 'password123',
        inviteCode: 'DISCOVOD-ADMIN'
      })
    });
    assert.equal(adminRes.status, 201);
    const body = await adminRes.json();
    assert.ok(body.token);
    assert.equal(body.user.username, 'adminuser');
    assert.equal(body.user.isAdmin, true);

    adminToken = body.token;
    adminUser = body.user;

    const initialServersRes = await fetch(`${baseUrl}/api/servers`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(initialServersRes.status, 200);
    const initialServersBody = await initialServersRes.json();
    assert.deepEqual(initialServersBody.servers, []);
  });

  test('Login rejects wrong password and accepts valid credentials', async () => {
    const badRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'adminuser',
        password: 'wrongpassword'
      })
    });
    assert.equal(badRes.status, 401);

    const goodRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'adminuser',
        password: 'password123'
      })
    });
    assert.equal(goodRes.status, 200);
    const body = await goodRes.json();
    assert.ok(body.token);
    assert.equal(body.user.id, adminUser.id);
  });

  test('Admin creates invite and second user registers with it', async () => {
    const invRes = await fetch(`${baseUrl}/api/invites`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ maxUses: 1 })
    });
    assert.equal(invRes.status, 201);
    const invBody = await invRes.json();
    assert.ok(invBody.invite?.code);
    inviteCode = invBody.invite.code;

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'friend1',
        displayName: 'Friend One',
        password: 'password123',
        inviteCode
      })
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    assert.ok(regBody.token);
    assert.equal(regBody.user.isAdmin, false);
    secondToken = regBody.token;
    secondUser = regBody.user;

    const usersRes = await fetch(`${baseUrl}/api/users`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(usersRes.status, 200);
    const usersBody = await usersRes.json();
    assert.ok(Array.isArray(usersBody.users));
    const usernames = usersBody.users.map((u) => u.username);
    assert.ok(usernames.includes('adminuser'));
    assert.ok(usernames.includes('friend1'));
  });

  test('Admin can create server, channel, role, and server invite', async () => {
    const srvRes = await fetch(`${baseUrl}/api/servers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ name: 'CI Test Server' })
    });
    assert.equal(srvRes.status, 201);
    const srvBody = await srvRes.json();
    assert.ok(srvBody.server?.id);
    assert.equal(srvBody.server.name, 'CI Test Server');
    createdServer = srvBody.server;

    const chRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/channels`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ name: 'ci-chat', type: 'text' })
    });
    assert.equal(chRes.status, 201);
    const chBody = await chRes.json();
    assert.ok(chBody.channelId);
    createdChannelId = chBody.channelId;

    const roleRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        name: 'Tester',
        color: '#5865F2',
        permissions: ['MANAGE_MESSAGES']
      })
    });
    assert.equal(roleRes.status, 201);
    const roleBody = await roleRes.json();
    assert.ok(roleBody.roleId);

    const srvInvRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/invites`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ maxUses: 5 })
    });
    assert.equal(srvInvRes.status, 201);
    const srvInvBody = await srvInvRes.json();
    assert.ok(srvInvBody.invite?.code);
    serverInviteCode = srvInvBody.invite.code;

    // Stage 10: channel topic, privacy & reorder
    const patchChRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/channels/${createdChannelId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        topic: 'Канал для автотестов',
        isPrivate: true,
        allowedRoleIds: [roleBody.roleId]
      })
    });
    assert.equal(patchChRes.status, 200);
    const patchChBody = await patchChRes.json();
    const updatedCh = patchChBody.server.channels.find((c) => c.id === createdChannelId);
    assert.equal(updatedCh.topic, 'Канал для автотестов');
    assert.equal(updatedCh.isPrivate, true);
    assert.deepEqual(updatedCh.allowedRoleIds, [roleBody.roleId]);

    const reorderRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/channels/reorder`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        channelOrders: [{ id: createdChannelId, categoryId: null, position: 0 }]
      })
    });
    assert.equal(reorderRes.status, 200);
    const reorderBody = await reorderRes.json();
    const reorderedCh = reorderBody.server.channels.find((c) => c.id === createdChannelId);
    assert.equal(reorderedCh.categoryId, null);
    assert.equal(reorderedCh.position, 0);
    assert.ok(Array.isArray(reorderBody.server.sounds));

    const emptySoundRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/sounds`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(emptySoundRes.status, 400);
  });

  test('Direct messages can be created and listed', async () => {
    const createRes = await fetch(`${baseUrl}/api/dms/direct`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ targetUserId: secondUser.id })
    });
    assert.equal(createRes.status, 201);
    const createBody = await createRes.json();
    assert.ok(createBody.dm?.id);
    assert.ok(Array.isArray(createBody.dm.members));
    assert.ok(createBody.dm.members.some((m) => m.id === secondUser.id && m.displayName === 'Friend One'));

    const listRes = await fetch(`${baseUrl}/api/dms`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.ok(listBody.dms.some((d) => d.id === createBody.dm.id));
  });

  test('GET /api/voice/ice-servers returns STUN configuration', async () => {
    const res = await fetch(`${baseUrl}/api/voice/ice-servers`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.iceServers));
    assert.ok(body.iceServers.some((s) => String(s.urls).startsWith('stun:')));
  });

  test('WebSocket rejects missing token with 4001', async () => {
    const closeCode = await new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out waiting for WS close'));
      }, 5000);
      ws.on('close', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
      ws.on('error', () => {
        // close event still fires
      });
    });
    assert.equal(closeCode, 4001);
  });

  test('WebSocket accepts valid token and broadcasts messages persisted in DB', async () => {
    const testContent = 'Hello from CI integration test!';
    const receivedMessage = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(adminToken)}`);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out waiting for MESSAGE_CREATE'));
      }, 5000);

      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      ws.on('message', (raw) => {
        const event = JSON.parse(raw.toString());
        if (event.type === 'INIT_STATE') {
          ws.send(
            JSON.stringify({
              action: 'SEND_MESSAGE',
              payload: {
                channelId: createdChannelId,
                content: testContent
              }
            })
          );
        } else if (event.type === 'MESSAGE_CREATE' && event.payload?.channelId === createdChannelId) {
          clearTimeout(timer);
          ws.close();
          resolve(event.payload.message);
        }
      });
    });

    assert.equal(receivedMessage.content, testContent);
    assert.equal(receivedMessage.authorId, adminUser.id);
    createdMessageId = receivedMessage.id;

    const msgsRes = await fetch(`${baseUrl}/api/messages`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(msgsRes.status, 200);
    const grouped = await msgsRes.json();
    assert.ok(Array.isArray(grouped[createdChannelId]));
    assert.ok(grouped[createdChannelId].some((m) => m.content === testContent));
  });

  test('WebSocket creates a poll and updates votes in DB', async () => {
    const updatedPollMsg = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(adminToken)}`);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out waiting for poll vote update'));
      }, 5000);

      let pollMsgId = null;
      let firstOptionId = null;

      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      ws.on('message', (raw) => {
        const event = JSON.parse(raw.toString());
        if (event.type === 'INIT_STATE') {
          ws.send(
            JSON.stringify({
              action: 'SEND_MESSAGE',
              payload: {
                channelId: createdChannelId,
                content: '',
                poll: {
                  question: 'Во что играем сегодня?',
                  options: ['Minecraft', 'CS2'],
                  allowMultiple: false
                }
              }
            })
          );
        } else if (event.type === 'MESSAGE_CREATE' && event.payload?.message?.poll) {
          pollMsgId = event.payload.message.id;
          firstOptionId = event.payload.message.poll.options[0].id;
          ws.send(
            JSON.stringify({
              action: 'POLL_VOTE',
              payload: {
                channelId: createdChannelId,
                messageId: pollMsgId,
                optionId: firstOptionId
              }
            })
          );
        } else if (event.type === 'MESSAGE_UPDATE' && event.payload?.message?.id === pollMsgId) {
          clearTimeout(timer);
          ws.close();
          resolve(event.payload.message);
        }
      });
    });

    assert.equal(updatedPollMsg.poll.question, 'Во что играем сегодня?');
    assert.deepEqual(updatedPollMsg.poll.options[0].voterIds, [adminUser.id]);
    assert.deepEqual(updatedPollMsg.poll.options[1].voterIds, []);
  });

  test('Stage 15: Slowmode, bans/unban, audit log, and bookmarks work end-to-end', async () => {
    // 1. Set slowmode = 10s on createdChannelId
    const slowRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/channels/${createdChannelId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ slowmodeSeconds: 10 })
    });
    assert.equal(slowRes.status, 200);
    const slowBody = await slowRes.json();
    assert.equal(slowBody.server.channels.find((c) => c.id === createdChannelId).slowmodeSeconds, 10);

    // 2. Second user joins server, then gets banned and unbanned
    const joinRes = await fetch(`${baseUrl}/api/servers/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secondToken}`
      },
      body: JSON.stringify({ code: serverInviteCode })
    });
    assert.equal(joinRes.status, 200);

    const banRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/members/${secondUser.id}/ban`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ reason: 'Тестовый бан' })
    });
    assert.equal(banRes.status, 200);

    const bansListRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/bans`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(bansListRes.status, 200);
    const bansListBody = await bansListRes.json();
    assert.equal(bansListBody.bans.length, 1);
    assert.equal(bansListBody.bans[0].userId, secondUser.id);
    assert.equal(bansListBody.bans[0].reason, 'Тестовый бан');

    const unbanRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/bans/${secondUser.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(unbanRes.status, 200);

    const auditRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/audit-logs`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(auditRes.status, 200);
    const auditBody = await auditRes.json();
    const actions = auditBody.logs.map((l) => l.action);
    assert.ok(actions.includes('CHANNEL_UPDATE'));
    assert.ok(actions.includes('MEMBER_BAN'));
    assert.ok(actions.includes('MEMBER_UNBAN'));

    // 3. Rejoin and verify slowmode rejects second message from non-moderator
    const rejoinRes = await fetch(`${baseUrl}/api/servers/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secondToken}`
      },
      body: JSON.stringify({ code: serverInviteCode })
    });
    assert.equal(rejoinRes.status, 200);

    const rejectEvent = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(secondToken)}`);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out waiting for SLOWMODE_REJECT'));
      }, 5000);
      let sentFirst = false;

      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      ws.on('message', (raw) => {
        const ev = JSON.parse(raw.toString());
        if (ev.type === 'INIT_STATE') {
          ws.send(JSON.stringify({ action: 'SEND_MESSAGE', payload: { channelId: createdChannelId, content: 'First msg' } }));
        } else if (ev.type === 'MESSAGE_CREATE' && !sentFirst && ev.payload?.message?.authorId === secondUser.id) {
          sentFirst = true;
          ws.send(JSON.stringify({ action: 'SEND_MESSAGE', payload: { channelId: createdChannelId, content: 'Second msg too fast' } }));
        } else if (ev.type === 'SLOWMODE_REJECT') {
          clearTimeout(timer);
          ws.close();
          resolve(ev.payload);
        }
      });
    });
    assert.equal(rejectEvent.channelId, createdChannelId);
    assert.ok(rejectEvent.retryAfterSec >= 1);

    // 4. Bookmarks CRUD
    const addBmRes = await fetch(`${baseUrl}/api/users/me/bookmarks/${createdMessageId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(addBmRes.status, 201);

    const listBmRes = await fetch(`${baseUrl}/api/users/me/bookmarks`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(listBmRes.status, 200);
    const listBmBody = await listBmRes.json();
    assert.equal(listBmBody.bookmarks.length, 1);
    assert.equal(listBmBody.bookmarks[0].message.id, createdMessageId);

    const delBmRes = await fetch(`${baseUrl}/api/users/me/bookmarks/${createdMessageId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(delBmRes.status, 200);

    const listBmRes2 = await fetch(`${baseUrl}/api/users/me/bookmarks`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const listBmBody2 = await listBmRes2.json();
    assert.equal(listBmBody2.bookmarks.length, 0);
  });

  test('Stage 16: TOTP 2FA + backup codes, active sessions revocation, and SQLite backup work end-to-end', async () => {
    // 1. Setup 2FA for secondUser
    const setupRes = await fetch(`${baseUrl}/api/auth/2fa/setup`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secondToken}` }
    });
    assert.equal(setupRes.status, 200);
    const setupBody = await setupRes.json();
    assert.ok(setupBody.secret);
    assert.ok(setupBody.otpauthUrl.startsWith('otpauth://totp/'));
    assert.ok(setupBody.qrDataUrl.startsWith('data:image/png;base64,'));

    // 2. Wrong TOTP code rejected; valid TOTP code enables 2FA and returns 8 backup codes
    const badEnableRes = await fetch(`${baseUrl}/api/auth/2fa/enable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secondToken}`
      },
      body: JSON.stringify({ code: '000000' })
    });
    assert.equal(badEnableRes.status, 400);

    const validCode = generateTotpCode(setupBody.secret);
    const enableRes = await fetch(`${baseUrl}/api/auth/2fa/enable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secondToken}`
      },
      body: JSON.stringify({ code: validCode })
    });
    assert.equal(enableRes.status, 200);
    const enableBody = await enableRes.json();
    assert.equal(enableBody.ok, true);
    assert.equal(enableBody.user.totpEnabled, true);
    assert.equal(enableBody.backupCodes.length, 8);
    assert.equal(enableBody.user.backupCodesRemaining, 8);

    // 3. Login requires 2FA and tempToken cannot access /api/auth/me
    const loginStep1Res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'friend1', password: 'password123' })
    });
    assert.equal(loginStep1Res.status, 200);
    const loginStep1Body = await loginStep1Res.json();
    assert.equal(loginStep1Body.requiresTwoFactor, true);
    assert.ok(loginStep1Body.tempToken);
    assert.equal(loginStep1Body.token, undefined);

    const tempMeRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${loginStep1Body.tempToken}` }
    });
    assert.equal(tempMeRes.status, 401);

    // 4. Complete login with TOTP code -> sessionTokenA
    const login2faRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tempToken: loginStep1Body.tempToken,
        code: generateTotpCode(setupBody.secret)
      })
    });
    assert.equal(login2faRes.status, 200);
    const login2faBody = await login2faRes.json();
    assert.ok(login2faBody.token);
    const sessionTokenA = login2faBody.token;

    // 5. Complete second login with backup code -> sessionTokenB (consumes 1 code)
    const loginStep1ResB = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'friend1', password: 'password123' })
    });
    const loginStep1BodyB = await loginStep1ResB.json();

    const loginBackupRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tempToken: loginStep1BodyB.tempToken,
        code: enableBody.backupCodes[0]
      })
    });
    assert.equal(loginBackupRes.status, 200);
    const loginBackupBody = await loginBackupRes.json();
    assert.equal(loginBackupBody.user.backupCodesRemaining, 7);
    const sessionTokenB = loginBackupBody.token;

    // Reusing the same backup code must fail
    const loginStep1ResC = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'friend1', password: 'password123' })
    });
    const loginStep1BodyC = await loginStep1ResC.json();
    const reuseRes = await fetch(`${baseUrl}/api/auth/login/2fa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tempToken: loginStep1BodyC.tempToken,
        code: enableBody.backupCodes[0]
      })
    });
    assert.equal(reuseRes.status, 401);

    // 6. Active sessions listing & revocation closes WS with 4001 and invalidates REST
    const sessionsRes = await fetch(`${baseUrl}/api/auth/sessions`, {
      headers: { Authorization: `Bearer ${sessionTokenA}` }
    });
    assert.equal(sessionsRes.status, 200);
    const sessionsBody = await sessionsRes.json();
    assert.ok(sessionsBody.sessions.length >= 2);
    const currentSession = sessionsBody.sessions.find((s) => s.isCurrent);
    const otherSession = sessionsBody.sessions.find((s) => !s.isCurrent);
    assert.ok(currentSession);
    assert.ok(otherSession);

    const wsClosedCode = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(sessionTokenB)}`);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out waiting for WS 4001 on session revoke'));
      }, 5000);

      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      ws.on('message', async (raw) => {
        const ev = JSON.parse(raw.toString());
        if (ev.type === 'INIT_STATE') {
          const revRes = await fetch(`${baseUrl}/api/auth/sessions/${otherSession.id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${sessionTokenA}` }
          });
          assert.equal(revRes.status, 200);
        }
      });
      ws.on('close', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });
    assert.equal(wsClosedCode, 4001);

    const revokedMeRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${sessionTokenB}` }
    });
    assert.equal(revokedMeRes.status, 401);

    // 7. Disable 2FA
    const disableRes = await fetch(`${baseUrl}/api/auth/2fa/disable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionTokenA}`
      },
      body: JSON.stringify({
        password: 'password123',
        code: generateTotpCode(setupBody.secret)
      })
    });
    assert.equal(disableRes.status, 200);
    const disableBody = await disableRes.json();
    assert.equal(disableBody.user.totpEnabled, false);

    // 8. SQLite online backup & 14-day retention pruning
    const backupsDir = path.join(tmpDir, 'backups');
    fs.mkdirSync(backupsDir, { recursive: true });
    const oldFile = path.join(backupsDir, 'discovod-2020-01-01_000000.db');
    fs.writeFileSync(oldFile, 'old-dummy');
    const twentyDaysAgo = new Date(Date.now() - 20 * 86_400_000);
    fs.utimesSync(oldFile, twentyDaysAgo, twentyDaysAgo);

    const createBackupRes = await fetch(`${baseUrl}/api/auth/backups`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(createBackupRes.status, 201);
    const createBackupBody = await createBackupRes.json();
    assert.ok(createBackupBody.backup.filename.startsWith('discovod-'));
    assert.ok(createBackupBody.backup.sizeBytes > 0);
    assert.equal(fs.existsSync(oldFile), false);

    const listBackupsRes = await fetch(`${baseUrl}/api/auth/backups`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(listBackupsRes.status, 200);
    const listBackupsBody = await listBackupsRes.json();
    assert.ok(listBackupsBody.backups.some((b) => b.filename === createBackupBody.backup.filename));
  });

  test('Stage 18: System messages (join & pin), forwarded messages, and favorite GIFs work end-to-end', async () => {
    // 1. Create a new server + invite, have secondUser join -> member_join system message created
    const srvRes = await fetch(`${baseUrl}/api/servers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ name: 'Stage 18 Server' })
    });
    assert.equal(srvRes.status, 201);
    const { server: s18 } = await srvRes.json();
    const firstTextCh = s18.channels.find((c) => c.type === 'text');
    assert.ok(firstTextCh);

    const invRes = await fetch(`${baseUrl}/api/servers/${s18.id}/invites`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ maxUses: 5 })
    });
    assert.equal(invRes.status, 201);
    const { invite } = await invRes.json();

    const joinRes = await fetch(`${baseUrl}/api/servers/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secondToken}`
      },
      body: JSON.stringify({ code: invite.code })
    });
    assert.equal(joinRes.status, 200);

    const msgsRes = await fetch(`${baseUrl}/api/channels/${firstTextCh.id}/messages`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(msgsRes.status, 200);
    const msgsBody = await msgsRes.json();
    const joinMsg = msgsBody.messages.find((m) => m.systemInfo?.type === 'member_join');
    assert.ok(joinMsg);
    assert.equal(joinMsg.systemInfo.actorName, 'Friend One');

    // 2. Forwarded message + GIF attachment + Pin system message over WS
    const { fwdMsg, pinSysMsg, gifMsg } = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(adminToken)}`);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out waiting for Stage 18 WS events'));
      }, 5000);

      let capturedFwd = null;
      let capturedPinSys = null;
      let capturedGif = null;

      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      ws.on('message', (raw) => {
        const ev = JSON.parse(raw.toString());
        if (ev.type === 'INIT_STATE') {
          ws.send(
            JSON.stringify({
              action: 'SEND_MESSAGE',
              payload: {
                channelId: firstTextCh.id,
                content: 'Смотри что прислали',
                forwardedFrom: {
                  authorName: 'Friend One',
                  channelName: '#основной',
                  originalTimestamp: 'Сегодня, в 12:00',
                  content: 'Оригинальный текст'
                }
              }
            })
          );
          ws.send(
            JSON.stringify({
              action: 'SEND_MESSAGE',
              payload: {
                channelId: firstTextCh.id,
                content: '',
                attachments: [
                  {
                    id: 'gif-1',
                    url: 'https://media.tenor.com/example.gif',
                    name: 'demo.gif',
                    size: 0,
                    mimeType: 'image/gif'
                  }
                ]
              }
            })
          );
        } else if (ev.type === 'MESSAGE_CREATE' && ev.payload?.channelId === firstTextCh.id) {
          const m = ev.payload.message;
          if (m.forwardedFrom && !capturedFwd) {
            capturedFwd = m;
            ws.send(
              JSON.stringify({
                action: 'PIN_MESSAGE',
                payload: {
                  channelId: firstTextCh.id,
                  messageId: m.id,
                  pinned: true
                }
              })
            );
          } else if (m.attachments?.[0]?.mimeType === 'image/gif' && !capturedGif) {
            capturedGif = m;
          } else if (m.systemInfo?.type === 'message_pin') {
            capturedPinSys = m;
          }
          if (capturedFwd && capturedPinSys && capturedGif) {
            clearTimeout(timer);
            ws.close();
            resolve({ fwdMsg: capturedFwd, pinSysMsg: capturedPinSys, gifMsg: capturedGif });
          }
        }
      });
    });

    assert.equal(fwdMsg.forwardedFrom.authorName, 'Friend One');
    assert.equal(fwdMsg.forwardedFrom.content, 'Оригинальный текст');
    assert.equal(pinSysMsg.systemInfo.targetMessageId, fwdMsg.id);
    assert.equal(gifMsg.attachments[0].url, 'https://media.tenor.com/example.gif');

    // 3. Favorite GIFs CRUD
    const gifUrl = 'https://media.tenor.com/fav-demo.gif';
    const addFavRes = await fetch(`${baseUrl}/api/gifs/favorites`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ url: gifUrl, previewUrl: gifUrl, title: 'Fav Demo' })
    });
    assert.equal(addFavRes.status, 201);

    const listFavRes = await fetch(`${baseUrl}/api/gifs/favorites`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(listFavRes.status, 200);
    const listFavBody = await listFavRes.json();
    assert.equal(listFavBody.favorites.length, 1);
    assert.equal(listFavBody.favorites[0].url, gifUrl);

    const delFavRes = await fetch(`${baseUrl}/api/gifs/favorites`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ url: gifUrl })
    });
    assert.equal(delFavRes.status, 200);
    const delFavBody = await delFavRes.json();
    assert.equal(delFavBody.favorites.length, 0);
  });

  test('Stage 19: Private user notes are stored per owner and isolated in SQLite', async () => {
    const putRes = await fetch(`${baseUrl}/api/users/${secondUser.id}/note`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ note: 'Лучший тиммейт' })
    });
    assert.equal(putRes.status, 200);
    const putBody = await putRes.json();
    assert.equal(putBody.note, 'Лучший тиммейт');

    const getAdminRes = await fetch(`${baseUrl}/api/users/${secondUser.id}/note`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(getAdminRes.status, 200);
    const getAdminBody = await getAdminRes.json();
    assert.equal(getAdminBody.note, 'Лучший тиммейт');

    const getOtherRes = await fetch(`${baseUrl}/api/users/${secondUser.id}/note`, {
      headers: { Authorization: `Bearer ${secondToken}` }
    });
    assert.equal(getOtherRes.status, 200);
    const getOtherBody = await getOtherRes.json();
    assert.equal(getOtherBody.note, '');

    const clearRes = await fetch(`${baseUrl}/api/users/${secondUser.id}/note`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ note: '' })
    });
    assert.equal(clearRes.status, 200);
    const getClearedRes = await fetch(`${baseUrl}/api/users/${secondUser.id}/note`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const getClearedBody = await getClearedRes.json();
    assert.equal(getClearedBody.note, '');
  });

  test('Profile Nitro theme colors and short profile tag persist and validate hex', async () => {
    const badRes = await fetch(`${baseUrl}/api/users/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ profileThemePrimary: 'not-a-color' })
    });
    assert.equal(badRes.status, 400);

    const okRes = await fetch(`${baseUrl}/api/users/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        profileThemePrimary: '#4f46e5',
        profileThemeAccent: '#7c3aed',
        profileTagEmoji: '💜',
        profileTagText: '<3'
      })
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.user.profileThemePrimary, '#4f46e5');
    assert.equal(okBody.user.profileThemeAccent, '#7c3aed');
    assert.equal(okBody.user.profileTagEmoji, '💜');
    assert.equal(okBody.user.profileTagText, '<3');
  });

  test('Display name effects and gradient colors persist, validate, and clear', async () => {
    const badEffectRes = await fetch(`${baseUrl}/api/users/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ nameEffect: 'invalid_effect' })
    });
    assert.equal(badEffectRes.status, 400);

    const badColorRes = await fetch(`${baseUrl}/api/users/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ nameColorPrimary: 'xyz' })
    });
    assert.equal(badColorRes.status, 400);

    const okRes = await fetch(`${baseUrl}/api/users/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        profileThemePrimary: '#4f46e5',
        profileThemeAccent: '#7c3aed',
        nameEffect: 'gradient',
        nameColorPrimary: '#38d39f',
        nameColorSecondary: '#f5b873'
      })
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.user.nameEffect, 'gradient');
    assert.equal(okBody.user.nameColorPrimary, '#38d39f');
    assert.equal(okBody.user.nameColorSecondary, '#f5b873');

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.nameEffect, 'gradient');
    assert.equal(meBody.user.nameColorPrimary, '#38d39f');
    assert.equal(meBody.user.nameColorSecondary, '#f5b873');

    const clearRes = await fetch(`${baseUrl}/api/users/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        nameEffect: null,
        nameColorPrimary: null,
        nameColorSecondary: null
      })
    });
    assert.equal(clearRes.status, 200);
    const clearBody = await clearRes.json();
    assert.equal(clearBody.user.nameEffect, null);
    assert.equal(clearBody.user.nameColorPrimary, null);
    assert.equal(clearBody.user.nameColorSecondary, null);
  });

  test('Custom status expiration, server banner deletion, and member timeout work', async () => {
    const expiresAt = Date.now() + 3600_000;
    const statusRes = await fetch(`${baseUrl}/api/users/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        customStatus: 'В рейде',
        customStatusExpiresAt: expiresAt
      })
    });
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.user.customStatus, 'В рейде');
    assert.equal(statusBody.user.customStatusExpiresAt, Math.floor(expiresAt));

    const clearBannerRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/banner`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(clearBannerRes.status, 200);
    const clearBannerBody = await clearBannerRes.json();
    assert.equal(clearBannerBody.server.bannerUrl, null);

    const toRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/members/${secondUser.id}/timeout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ durationMinutes: 10, reason: 'Тест' })
    });
    assert.equal(toRes.status, 200);
    const toBody = await toRes.json();
    const timedMember = toBody.server.members.find((m) => m.userId === secondUser.id);
    assert.ok(timedMember.timeoutUntil > Date.now());

    const clearToRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/members/${secondUser.id}/timeout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ durationMinutes: null })
    });
    assert.equal(clearToRes.status, 200);
    const clearToBody = await clearToRes.json();
    const clearedMember = clearToBody.server.members.find((m) => m.userId === secondUser.id);
    assert.equal(clearedMember.timeoutUntil, null);
  });

  test('Server nicknames and incoming webhooks work end-to-end', async () => {
    const nickRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/members/me/nickname`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ nickname: 'Король Сервера' })
    });
    assert.equal(nickRes.status, 200);
    const nickBody = await nickRes.json();
    const meMember = nickBody.server.members.find((m) => m.userId === adminUser.id);
    assert.equal(meMember.nickname, 'Король Сервера');

    const createWhRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/webhooks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ channelId: createdChannelId, name: 'MC-Bot' })
    });
    assert.equal(createWhRes.status, 201);
    const { webhook } = await createWhRes.json();
    assert.ok(webhook.id && webhook.token);

    const execRes = await fetch(`${baseUrl}/api/webhooks/${webhook.id}/${webhook.token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'Игрок зашёл на сервер!', username: 'Minecraft' })
    });
    assert.equal(execRes.status, 201);
    const execBody = await execRes.json();
    assert.equal(execBody.message.author.name, 'Minecraft');
    assert.equal(execBody.message.content, 'Игрок зашёл на сервер!');

    const delWhRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/webhooks/${webhook.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(delWhRes.status, 200);
  });

  test('Role hierarchy prevents lower role from modifying higher role member', async () => {
    const invRes = await fetch(`${baseUrl}/api/invites`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(invRes.status, 201);
    const { invite } = await invRes.json();

    // Register a third user and join the server
    const reg3Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `highuser${Date.now()}`,
        displayName: 'High User',
        password: 'Password123!',
        inviteCode: invite.code
      })
    });
    assert.equal(reg3Res.status, 201);
    const { token: thirdToken, user: thirdUser } = await reg3Res.json();

    const srvInvRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/invites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({})
    });
    assert.equal(srvInvRes.status, 201);
    const { invite: srvInvite } = await srvInvRes.json();

    const join3Res = await fetch(`${baseUrl}/api/servers/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${thirdToken}`
      },
      body: JSON.stringify({ code: srvInvite.code })
    });
    assert.equal(join3Res.status, 200);

    // Owner creates HighRole and LowRole
    const highRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'HighRole', color: '#ff0000', permissions: ['MANAGE_ROLES'] })
    });
    assert.equal(highRes.status, 201);
    const { roleId: highRoleId } = await highRes.json();

    const lowRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/roles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'LowRole', color: '#00ff00', permissions: ['MANAGE_ROLES'] })
    });
    assert.equal(lowRes.status, 201);
    const { roleId: lowRoleId } = await lowRes.json();

    // Order: HighRole above LowRole
    const reorderRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/roles/reorder`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ roleIds: [highRoleId, lowRoleId] })
    });
    assert.equal(reorderRes.status, 200);

    // Owner assigns LowRole to secondUser and HighRole to thirdUser
    const assignLow = await fetch(`${baseUrl}/api/servers/${createdServer.id}/members/${secondUser.id}/roles`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ roleIds: [lowRoleId] })
    });
    assert.equal(assignLow.status, 200);

    const assignHigh = await fetch(`${baseUrl}/api/servers/${createdServer.id}/members/${thirdUser.id}/roles`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ roleIds: [highRoleId] })
    });
    assert.equal(assignHigh.status, 200);

    // secondUser (LowRole) tries to strip HighRole from thirdUser -> 403
    const stripAttempt = await fetch(`${baseUrl}/api/servers/${createdServer.id}/members/${thirdUser.id}/roles`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondToken}` },
      body: JSON.stringify({ roleIds: [] })
    });
    assert.equal(stripAttempt.status, 403);

    // secondUser (LowRole) tries to self-assign HighRole -> 403
    const selfEscalate = await fetch(`${baseUrl}/api/servers/${createdServer.id}/members/${secondUser.id}/roles`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondToken}` },
      body: JSON.stringify({ roleIds: [lowRoleId, highRoleId] })
    });
    assert.equal(selfEscalate.status, 403);

    // thirdUser (HighRole) can remove LowRole from secondUser -> 200
    const validDowngrade = await fetch(`${baseUrl}/api/servers/${createdServer.id}/members/${secondUser.id}/roles`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${thirdToken}` },
      body: JSON.stringify({ roleIds: [] })
    });
    assert.equal(validDowngrade.status, 200);
  });

  test('Web Push VAPID key, subscribe, status and unsubscribe work', async () => {
    const keyRes = await fetch(`${baseUrl}/api/push/vapid-public-key`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(keyRes.status, 200);
    const { publicKey } = await keyRes.json();
    assert.ok(typeof publicKey === 'string' && publicKey.length > 20);

    const endpoint = 'https://push.example.com/sub/test-123';
    const subRes = await fetch(`${baseUrl}/api/push/subscribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        endpoint,
        keys: { p256dh: 'test-p256dh-key', auth: 'test-auth-key' }
      })
    });
    assert.equal(subRes.status, 201);

    const statusRes = await fetch(`${baseUrl}/api/push/status`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.subscribedCount, 1);

    const unsubRes = await fetch(`${baseUrl}/api/push/unsubscribe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ endpoint })
    });
    assert.equal(unsubRes.status, 200);
    const unsubBody = await unsubRes.json();
    assert.equal(unsubBody.removed, true);
  });

  test('v1.6.0: client theme sync, friends lifecycle, block protection, and voice userLimit', async () => {
    // 1. Client theme sync
    const themeRes = await fetch(`${baseUrl}/api/users/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        clientTheme: 'twilight',
        clientThemeColor1: '#2e1065',
        clientThemeColor2: '#9d174d',
        clientThemeAngle: 145
      })
    });
    assert.equal(themeRes.status, 200);
    const themeBody = await themeRes.json();
    assert.equal(themeBody.user.clientTheme, 'twilight');
    assert.equal(themeBody.user.clientThemeColor1, '#2e1065');
    assert.equal(themeBody.user.clientThemeColor2, '#9d174d');
    assert.equal(themeBody.user.clientThemeAngle, 145);

    // 2. Friends lifecycle: request -> accept -> remove
    const reqRes = await fetch(`${baseUrl}/api/users/me/friends/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ userId: secondUser.id })
    });
    assert.equal(reqRes.status, 201);

    const rel2Res = await fetch(`${baseUrl}/api/users/me/relationships`, {
      headers: { Authorization: `Bearer ${secondToken}` }
    });
    const rel2Body = await rel2Res.json();
    assert.ok(rel2Body.relationships.some((r) => r.userId === adminUser.id && r.status === 'pending_in'));

    const accRes = await fetch(`${baseUrl}/api/users/me/friends/${adminUser.id}/accept`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secondToken}` }
    });
    assert.equal(accRes.status, 200);

    const rel1Res = await fetch(`${baseUrl}/api/users/me/relationships`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const rel1Body = await rel1Res.json();
    assert.ok(rel1Body.relationships.some((r) => r.userId === secondUser.id && r.status === 'friend'));

    const delFriendRes = await fetch(`${baseUrl}/api/users/me/friends/${secondUser.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(delFriendRes.status, 200);

    // 3. Block prevents opening direct DM
    const blockRes = await fetch(`${baseUrl}/api/users/me/blocks/${secondUser.id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(blockRes.status, 200);

    const blockedDmRes = await fetch(`${baseUrl}/api/dms/direct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondToken}` },
      body: JSON.stringify({ targetUserId: adminUser.id })
    });
    assert.equal(blockedDmRes.status, 403);

    const unblockRes = await fetch(`${baseUrl}/api/users/me/blocks/${secondUser.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(unblockRes.status, 200);

    // 4. Voice channel userLimit persists
    const vchRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/channels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Limited Voice', type: 'voice', userLimit: 3 })
    });
    assert.equal(vchRes.status, 201);
    const vchBody = await vchRes.json();
    const createdVch = vchBody.server.channels.find((c) => c.id === vchBody.channelId);
    assert.equal(createdVch.userLimit, 3);
  });

  test('v1.7.0: serverFolders sync and smart search filters (has/from/before/after)', async () => {
    // 1. Server folders sync via PATCH /api/users/me
    const foldersPayload = [
      { id: 'f1', name: 'Игры', color: '#23a559', serverIds: [createdServer.id], collapsed: false }
    ];
    const fRes = await fetch(`${baseUrl}/api/users/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ serverFolders: foldersPayload })
    });
    assert.equal(fRes.status, 200);
    const fBody = await fRes.json();
    assert.equal(fBody.user.serverFolders.length, 1);
    assert.equal(fBody.user.serverFolders[0].name, 'Игры');

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const meBody = await meRes.json();
    assert.equal(meBody.user.serverFolders[0].id, 'f1');

    // 2. Smart search filters: create a message with a link via WS and find it with has=link&from=admin
    const textCh = createdServer.channels.find((c) => c.type === 'text');
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(adminToken)}`);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('WS timeout'));
      }, 5000);
      ws.on('message', (raw) => {
        const ev = JSON.parse(raw.toString());
        if (ev.type === 'INIT_STATE') {
          ws.send(
            JSON.stringify({
              action: 'SEND_MESSAGE',
              payload: { channelId: textCh.id, content: 'Глянь ссылку https://discovod.cyclicoff.ru/test-link' }
            })
          );
        } else if (ev.type === 'MESSAGE_CREATE' && ev.payload.message.content.includes('test-link')) {
          clearTimeout(timer);
          ws.close();
          resolve(undefined);
        }
      });
    });

    const sLinkRes = await fetch(
      `${baseUrl}/api/servers/${createdServer.id}/search?has=link&from=${encodeURIComponent(adminUser.username)}`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(sLinkRes.status, 200);
    const sLinkBody = await sLinkRes.json();
    assert.ok(sLinkBody.messages.some((m) => m.content.includes('test-link')));

    const sFileRes = await fetch(
      `${baseUrl}/api/servers/${createdServer.id}/search?has=file&q=test-link`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    const sFileBody = await sFileRes.json();
    assert.equal(sFileBody.messages.length, 0);

    const futureRes = await fetch(
      `${baseUrl}/api/servers/${createdServer.id}/search?after=${Date.now() + 86_400_000}&has=link`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    const futureBody = await futureRes.json();
    assert.equal(futureBody.messages.length, 0);
  });

  test('v1.8.3: channel permissionOverrides persist and sanitize cleanly', async () => {
    const ch = createdServer.channels.find((c) => c.type === 'text');
    assert.ok(ch);
    const patchRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/channels/${ch.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        permissionOverrides: [
          {
            targetType: 'user',
            targetId: secondUser.id,
            allow: ['VIEW_CHANNEL', 'BOGUS_PERM'],
            deny: ['SEND_MESSAGES', 'ATTACH_FILES']
          }
        ]
      })
    });
    assert.equal(patchRes.status, 200);
    const patchBody = await patchRes.json();
    const updatedCh = patchBody.server.channels.find((c) => c.id === ch.id);
    assert.ok(Array.isArray(updatedCh.permissionOverrides));
    assert.equal(updatedCh.permissionOverrides.length, 1);
    assert.deepEqual(updatedCh.permissionOverrides[0].allow, ['VIEW_CHANNEL']);
    assert.deepEqual(updatedCh.permissionOverrides[0].deny, ['SEND_MESSAGES', 'ATTACH_FILES']);
  });

  test('v1.8.4: global search and moderator purge work end-to-end', async () => {
    const gRes = await fetch(
      `${baseUrl}/api/channels/search/global?has=link&q=test-link`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(gRes.status, 200);
    const gBody = await gRes.json();
    assert.ok(Array.isArray(gBody.messages));
    assert.ok(gBody.messages.some((m) => m.content.includes('test-link')));

    const tempChRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/channels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'purge-test', type: 'text' })
    });
    assert.equal(tempChRes.status, 201);
    const tempChBody = await tempChRes.json();
    const purgeCh = tempChBody.server.channels.find((c) => c.name === 'purge-test');
    assert.ok(purgeCh);

    const purgeRes = await fetch(
      `${baseUrl}/api/servers/${createdServer.id}/channels/${purgeCh.id}/purge`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ count: 5 })
      }
    );
    assert.equal(purgeRes.status, 200);
    const purgeBody = await purgeRes.json();
    assert.ok(Array.isArray(purgeBody.deletedIds));
  });

  test('v1.8.5: server AutoMod config persists and blocks banned words via WS', async () => {
    const chRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/channels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'automod-test', type: 'text' })
    });
    assert.equal(chRes.status, 201);
    const chBody = await chRes.json();
    const ch = chBody.server.channels.find((c) => c.name === 'automod-test');
    assert.ok(ch);

    const amRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/automod`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        enabled: true,
        bannedWords: ['запрещенка'],
        blockLinks: false,
        maxMentions: 2,
        action: 'block'
      })
    });
    assert.equal(amRes.status, 200);
    const amBody = await amRes.json();
    assert.equal(amBody.server.autoMod.enabled, true);
    assert.deepEqual(amBody.server.autoMod.bannedWords, ['запрещенка']);

    const wsErr = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(secondToken)}`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('AutoMod WS block timed out'));
      }, 4000);
      ws.on('message', (raw) => {
        const ev = JSON.parse(raw.toString());
        if (ev.type === 'INIT_STATE') {
          ws.send(
            JSON.stringify({
              action: 'SEND_MESSAGE',
              payload: { channelId: ch.id, content: 'Привет это ЗАПРЕЩЕНКА тест' }
            })
          );
        } else if (ev.type === 'ERROR') {
          clearTimeout(timer);
          ws.close();
          resolve(ev.payload.message);
        }
      });
    });
    assert.ok(String(wsErr).includes('AutoMod'));
  });

  test('v1.8.6: server scheduled events (RSVP) and forum channels work end-to-end', async () => {
    // 1. Create event + toggle RSVP interest
    const evRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        title: 'Игровой вечер',
        description: 'Собираемся в войсе',
        location: 'Основной войс',
        startsAt: Date.now() + 3_600_000
      })
    });
    assert.equal(evRes.status, 201);
    const evBody = await evRes.json();
    assert.ok(evBody.eventId);
    assert.ok(evBody.server.events.some((e) => e.id === evBody.eventId));

    const rsvpRes = await fetch(
      `${baseUrl}/api/servers/${createdServer.id}/events/${evBody.eventId}/interest`,
      { method: 'POST', headers: { Authorization: `Bearer ${secondToken}` } }
    );
    assert.equal(rsvpRes.status, 200);
    const rsvpBody = await rsvpRes.json();
    const evAfter = rsvpBody.server.events.find((e) => e.id === evBody.eventId);
    assert.ok(evAfter.interestedUserIds.includes(secondUser.id));

    // 2. Create forum channel + post + lock
    const fChRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/channels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'идеи', type: 'forum' })
    });
    assert.equal(fChRes.status, 201);
    const fChBody = await fChRes.json();
    const forumCh = fChBody.server.channels.find((c) => c.name === 'идеи');
    assert.equal(forumCh.type, 'forum');

    const postRes = await fetch(
      `${baseUrl}/api/servers/${createdServer.id}/channels/${forumCh.id}/forum-posts`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ title: 'Первая тема', content: 'Текст темы', tags: ['идея'] })
      }
    );
    assert.equal(postRes.status, 201);
    const postBody = await postRes.json();
    assert.equal(postBody.post.title, 'Первая тема');

    const lockRes = await fetch(
      `${baseUrl}/api/servers/${createdServer.id}/channels/${forumCh.id}/forum-posts/${postBody.post.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ locked: true, pinned: true })
      }
    );
    assert.equal(lockRes.status, 200);
    const lockBody = await lockRes.json();
    assert.equal(lockBody.post.locked, true);
    assert.equal(lockBody.post.pinned, true);
  });

  test('v1.8.7: decorations, profile effects, connections & per-server profiles persist', async () => {
    const uRes = await fetch(`${baseUrl}/api/users/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        avatarDecoration: 'neon_ring',
        profileEffect: 'starfall',
        connections: [{ platform: 'github', handle: 'CyclicOFF', url: 'https://github.com/CyclicOFF' }]
      })
    });
    assert.equal(uRes.status, 200);
    const uBody = await uRes.json();
    assert.equal(uBody.user.avatarDecoration, 'neon_ring');
    assert.equal(uBody.user.profileEffect, 'starfall');
    assert.equal(uBody.user.connections[0].platform, 'github');
    assert.equal(uBody.user.connections[0].handle, 'CyclicOFF');

    const spRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/members/me/profile`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ nickname: 'ServerNick', bio: 'Особое био на сервере' })
    });
    assert.equal(spRes.status, 200);
    const spBody = await spRes.json();
    const me = spBody.server.members.find((m) => m.userId === adminUser.id);
    assert.equal(me.nickname, 'ServerNick');
    assert.equal(me.bio, 'Особое био на сервере');
  });

  test('v1.8.8: stage channels & watch together WS sync', async () => {
    const chRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/channels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'трибуна-тест', type: 'voice', isStage: true })
    });
    assert.equal(chRes.status, 201);
    const chBody = await chRes.json();
    const stageCh = chBody.server.channels.find((c) => c.id === chBody.channelId);
    assert.ok(stageCh);
    assert.equal(stageCh.type, 'voice');
    assert.equal(stageCh.isStage, true);

    const { started, stopped } = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(adminToken)}`);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out waiting for Watch Together WS events'));
      }, 5000);
      let s = null;
      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      ws.on('message', (raw) => {
        const ev = JSON.parse(raw.toString());
        if (ev.type === 'INIT_STATE') {
          ws.send(
            JSON.stringify({
              action: 'WATCH_TOGETHER_UPDATE',
              payload: { channelId: stageCh.id, type: 'start', videoId: 'dQw4w9WgXcQ', positionSec: 0 }
            })
          );
        } else if (ev.type === 'WATCH_TOGETHER_SYNC' && ev.payload.channelId === stageCh.id) {
          if (ev.payload.state && !s) {
            s = ev.payload.state;
            ws.send(
              JSON.stringify({
                action: 'WATCH_TOGETHER_UPDATE',
                payload: { channelId: stageCh.id, type: 'stop' }
              })
            );
          } else if (ev.payload.state === null && s) {
            clearTimeout(timer);
            ws.close();
            resolve({ started: s, stopped: true });
          }
        }
      });
    });

    assert.equal(started.videoId, 'dQw4w9WgXcQ');
    assert.equal(started.playing, true);
    assert.equal(stopped, true);
  });

  test('v1.8.9: listening activity type syncs over WS', async () => {
    const received = await new Promise((resolve, reject) => {
      const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(adminToken)}`);
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error('Timed out waiting for ACTIVITY_UPDATE'));
      }, 5000);
      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      ws.on('message', (raw) => {
        const ev = JSON.parse(raw.toString());
        if (ev.type === 'INIT_STATE') {
          ws.send(
            JSON.stringify({
              action: 'SET_ACTIVITY',
              payload: {
                activity: { name: 'Daft Punk - Instant Crush', type: 'listening', startedAt: Date.now() }
              }
            })
          );
        } else if (ev.type === 'ACTIVITY_UPDATE' && ev.payload.activity?.name === 'Daft Punk - Instant Crush') {
          clearTimeout(timer);
          ws.close();
          resolve(ev.payload.activity);
        }
      });
    });
    assert.equal(received.type, 'listening');
    assert.equal(received.name, 'Daft Punk - Instant Crush');
  });

  test('v1.8.10: Bot API & Server Onboarding work end-to-end', async () => {
    // 1. Create a bot with a custom slash command
    const botRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/bots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'HelperBot',
        commands: [{ name: 'hello', description: 'Поздороваться', replyTemplate: 'Привет, {user}!' }]
      })
    });
    assert.equal(botRes.status, 201);
    const botBody = await botRes.json();
    assert.ok(botBody.bot.token.startsWith('dvbot_'));
    const botToken = botBody.bot.token;

    // 2. Bot authenticates with GET /api/bots/me
    const meRes = await fetch(`${baseUrl}/api/bots/me`, {
      headers: { Authorization: `Bot ${botToken}` }
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.bot.name, 'HelperBot');

    // 3. Bot sends a message to a server channel
    const firstTextCh = botBody.server.channels.find((c) => c.type === 'text');
    const postRes = await fetch(`${baseUrl}/api/bots/channels/${firstTextCh.id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bot ${botToken}` },
      body: JSON.stringify({ content: 'Бот на связи!' })
    });
    assert.equal(postRes.status, 201);
    const postBody = await postRes.json();
    assert.equal(postBody.message.content, 'Бот на связи!');

    // 4. Configure server onboarding
    const obRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/onboarding`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        enabled: true,
        welcomeMessage: 'Добро пожаловать!',
        rules: ['Без спама'],
        selectableRoleIds: []
      })
    });
    assert.equal(obRes.status, 200);
    const obBody = await obRes.json();
    assert.equal(obBody.onboarding.enabled, true);

    // 5. Complete onboarding
    const compRes = await fetch(`${baseUrl}/api/servers/${createdServer.id}/onboarding/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ roleIds: [] })
    });
    assert.equal(compRes.status, 200);
  });

  test('v1.9.1: POST /api/channels/:id/read accepts custom lastReadAt for mark-as-unread', async () => {
    const firstTextCh = createdServer.channels.find((c) => c.type === 'text');
    const customTs = 1700000000000;
    const res = await fetch(`${baseUrl}/api/channels/${firstTextCh.id}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ lastReadAt: customTs })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.lastReadAt, customTs);
  });
});
