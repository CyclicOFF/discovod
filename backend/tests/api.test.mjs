import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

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
  let inviteCode;
  let secondUser;
  let createdServer;
  let createdChannelId;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'discovod-test-'));
    port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    wsUrl = `ws://127.0.0.1:${port}/ws`;

    child = spawn(process.execPath, ['dist/server.js'], {
      cwd: BACKEND_ROOT,
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: String(port),
        DB_PATH: path.join(tmpDir, 'test.db'),
        UPLOADS_DIR: path.join(tmpDir, 'uploads'),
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
});
