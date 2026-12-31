import * as webPush from 'web-push';
import {
  deletePushSubscriptionByEndpoint,
  getConfigValue,
  getPushSubscriptionsForUsers,
  setConfigValue
} from '../db/index.js';

export interface PushPayload {
  title: string;
  body: string;
  tag?: string;
  channelId?: string;
  dmId?: string;
  url?: string;
}

let cachedVapidPublicKey: string | null = null;
let configured = false;

function ensureVapidConfigured(): string {
  if (configured && cachedVapidPublicKey) {
    return cachedVapidPublicKey;
  }

  let publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || getConfigValue('vapid_public_key');
  let privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || getConfigValue('vapid_private_key');

  if (!publicKey || !privateKey) {
    const generated = webPush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    setConfigValue('vapid_public_key', publicKey);
    setConfigValue('vapid_private_key', privateKey);
  }

  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@discovod.cyclicoff.ru';
  webPush.setVapidDetails(subject, publicKey, privateKey);
  cachedVapidPublicKey = publicKey;
  configured = true;
  return publicKey;
}

export function getVapidPublicKey(): string {
  return ensureVapidConfigured();
}

export async function sendPushToUsers(userIds: string[], payload: PushPayload): Promise<number> {
  if (process.env.NODE_ENV === 'test') return 0;
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  ensureVapidConfigured();
  const subs = getPushSubscriptionsForUsers(uniqueIds);
  if (subs.length === 0) return 0;

  const data = JSON.stringify({
    title: payload.title,
    body: payload.body.slice(0, 200),
    tag: payload.tag || 'discovod-msg',
    channelId: payload.channelId || null,
    dmId: payload.dmId || null,
    url: payload.url || '/'
  });

  let sent = 0;
  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webPush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth
            }
          },
          data,
          { TTL: 60 * 60 * 24 }
        );
        sent++;
      } catch (err: any) {
        const statusCode = err?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          deletePushSubscriptionByEndpoint(sub.endpoint);
        } else {
          console.warn('[Push] Failed to send notification:', statusCode || err?.message);
        }
      }
    })
  );
  return sent;
}
