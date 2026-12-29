import crypto from 'node:crypto';
import { Router } from 'express';
import { getWebhookByIdAndToken, saveMessage } from '../db/index.js';
import type { Message, MessageEmbed } from '../types.js';
import type { GatewayController } from '../ws/gateway.js';

export function createWebhooksRouter(gateway: GatewayController): Router {
  const router = Router();

  // Discord-compatible Incoming Webhook endpoint: POST /api/webhooks/:webhookId/:token
  router.post('/:webhookId/:token', (req, res) => {
    const webhookId = String(req.params.webhookId);
    const token = String(req.params.token);
    const webhook = getWebhookByIdAndToken(webhookId, token);
    if (!webhook) {
      res.status(404).json({ error: 'Вебхук не найден или неверный токен' });
      return;
    }

    const body = req.body ?? {};
    const rawContent = typeof body.content === 'string' ? body.content.trim() : '';
    const rawUsername = typeof body.username === 'string' ? body.username.trim().slice(0, 32) : '';
    const rawAvatar = typeof body.avatar_url === 'string' && /^https?:\/\/[^\s]+$/i.test(body.avatar_url.trim())
      ? body.avatar_url.trim()
      : null;

    const embeds: MessageEmbed[] = [];
    if (Array.isArray(body.embeds)) {
      for (const em of body.embeds.slice(0, 5)) {
        if (!em || typeof em !== 'object') continue;
        const url = typeof em.url === 'string' && /^https?:\/\/[^\s]+$/i.test(em.url) ? em.url : 'https://discovod.cyclicoff.ru';
        const title = typeof em.title === 'string' ? em.title.trim().slice(0, 200) : undefined;
        const description = typeof em.description === 'string' ? em.description.trim().slice(0, 1000) : undefined;
        const image = typeof em.image?.url === 'string' && /^https?:\/\/[^\s]+$/i.test(em.image.url) ? em.image.url : undefined;
        if (title || description || image) {
          embeds.push({
            url,
            title,
            description,
            image,
            siteName: rawUsername || webhook.name
          });
        }
      }
    }

    if (!rawContent && embeds.length === 0) {
      res.status(400).json({ error: 'Необходимо передать content или embeds' });
      return;
    }

    const now = new Date();
    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');

    const msg: Message = {
      id: `wh-${crypto.randomUUID()}`,
      channelId: webhook.channelId,
      author: {
        name: rawUsername || webhook.name,
        color: '#5865F2',
        avatarUrl: rawAvatar || webhook.avatarUrl || undefined
      },
      content: rawContent.slice(0, 4000),
      embeds: embeds.length > 0 ? embeds : undefined,
      timestamp: `Сегодня, в ${hours}:${minutes}`,
      createdAt: Date.now(),
      isGroupStart: true
    };

    saveMessage(msg);
    gateway.broadcastMessageCreate(webhook.channelId, msg);
    res.status(201).json({ message: msg });
  });

  return router;
}
