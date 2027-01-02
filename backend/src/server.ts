import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { DB_PATH, HOST, PORT, UPLOADS_DIR } from './config.js';
import { getAllMessagesGrouped } from './db/index.js';
import { requireAuth } from './middleware/auth.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { createAuthRouter } from './routes/auth.js';
import { createBotsRouter } from './routes/bots.js';
import { channelsRouter } from './routes/channels.js';
import { createDmsRouter } from './routes/dms.js';
import { gifsRouter } from './routes/gifs.js';
import { invitesRouter } from './routes/invites.js';
import { pushRouter } from './routes/push.js';
import { createServersRouter } from './routes/servers.js';
import { createUsersRouter } from './routes/users.js';
import { voiceRouter } from './routes/voice.js';
import { createWebhooksRouter } from './routes/webhooks.js';
import { startAutoBackupScheduler } from './utils/backup.js';
import { attachWebSocketGateway } from './ws/gateway.js';

const app = express();
app.set('trust proxy', 2);

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  message: 'Превышен лимит запросов к API. Подождите минуту.'
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Слишком много попыток входа/регистрации. Попробуйте через 15 минут.'
});

app.use('/api', apiLimiter);
app.use(['/api/auth/login', '/api/auth/register'], authLimiter);

const server = http.createServer(app);
const gateway = attachWebSocketGateway(server);

app.get(['/api/health', '/health'], (_req, res) => {
  res.json({
    status: 'ok',
    service: 'Discovod Backend',
    clientsCount: gateway.wss.clients.size,
    uptime: process.uptime()
  });
});

app.use('/api/auth', createAuthRouter(gateway));
app.use('/api/invites', invitesRouter);
app.use('/api/users', createUsersRouter(gateway));
app.use('/api/servers', createServersRouter(gateway));
app.use('/api/dms', createDmsRouter(gateway));
app.use('/api/gifs', gifsRouter);
app.use('/api/channels', channelsRouter);
app.use('/api/voice', voiceRouter);
app.use('/api/push', pushRouter);
app.use('/api/webhooks', createWebhooksRouter(gateway));
app.use('/api/bots', createBotsRouter(gateway));

app.get('/api/messages', requireAuth, (_req, res) => {
  const messages = getAllMessagesGrouped();
  res.json(messages);
});

server.listen(PORT, HOST, () => {
  console.log('===============================================');
  console.log('🚀 Discovod Backend Server started (Express + WS)!');
  console.log(`📡 HTTP API:      http://${HOST}:${PORT}/api/health`);
  console.log(`⚡ WebSocket:     ws://${HOST}:${PORT}/ws`);
  console.log(`💾 SQLite DB:     ${DB_PATH}`);
  console.log(`📁 Uploads Dir:   ${UPLOADS_DIR}`);
  console.log('===============================================');

  if (process.env.NODE_ENV !== 'test') {
    startAutoBackupScheduler();
  }
});
