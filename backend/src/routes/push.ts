import express from 'express';
import { deletePushSubscription, getPushSubscriptionsForUsers, upsertPushSubscription } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { getVapidPublicKey, sendPushToUsers } from '../utils/push.js';

export const pushRouter = express.Router();

pushRouter.use(requireAuth);

pushRouter.get('/vapid-public-key', (_req, res) => {
  try {
    const publicKey = getVapidPublicKey();
    res.json({ publicKey });
  } catch (err) {
    console.error('[Push] Failed to get VAPID key:', err);
    res.status(500).json({ error: 'Не удалось получить ключ Push-уведомлений' });
  }
});

pushRouter.get('/status', (req, res) => {
  const subs = getPushSubscriptionsForUsers([req.user!.id]);
  res.json({ subscribedCount: subs.length });
});

pushRouter.post('/subscribe', (req, res) => {
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
  const p256dh = typeof req.body?.keys?.p256dh === 'string' ? req.body.keys.p256dh.trim() : '';
  const auth = typeof req.body?.keys?.auth === 'string' ? req.body.keys.auth.trim() : '';

  if (!endpoint || !p256dh || !auth) {
    res.status(400).json({ error: 'Некорректные данные подписки Push' });
    return;
  }

  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      res.status(400).json({ error: 'Недопустимый URL подписки Push' });
      return;
    }
  } catch {
    res.status(400).json({ error: 'Некорректный endpoint подписки Push' });
    return;
  }

  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 250) : null;
  const sub = upsertPushSubscription(req.user!.id, endpoint, p256dh, auth, ua);
  res.status(201).json({ ok: true, id: sub.id });
});

pushRouter.post('/unsubscribe', (req, res) => {
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
  if (!endpoint) {
    res.status(400).json({ error: 'Не передан endpoint подписки' });
    return;
  }
  const removed = deletePushSubscription(req.user!.id, endpoint);
  res.json({ ok: true, removed });
});

pushRouter.post('/test', async (req, res) => {
  const subs = getPushSubscriptionsForUsers([req.user!.id]);
  if (subs.length === 0) {
    res.status(400).json({ error: 'У этого аккаунта нет активных Push-подписок' });
    return;
  }
  const sent = await sendPushToUsers([req.user!.id], {
    title: 'Дисковод',
    body: 'Push-уведомления успешно работают!',
    tag: 'discovod-test'
  });
  res.json({ ok: true, sent });
});
