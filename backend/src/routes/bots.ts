import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { db, parseBotCommands, saveMessage } from '../db/index.js';
import type { BotSlashCommand, Message } from '../types.js';
import type { GatewayController } from '../ws/gateway.js';

interface BotAuthInfo {
  id: string;
  serverId: string;
  botUserId: string;
  name: string;
  avatarUrl: string | null;
  commands: BotSlashCommand[];
}

declare global {
  namespace Express {
    interface Request {
      bot?: BotAuthInfo;
    }
  }
}

function requireBotAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bot ')) {
    res.status(401).json({ error: 'Требуется заголовок Authorization: Bot <token>' });
    return;
  }
  const token = header.slice(4).trim();
  if (!token) {
    res.status(401).json({ error: 'Пустой токен бота' });
    return;
  }
  const row = db
    .prepare(
      `SELECT b.id, b.server_id, b.bot_user_id, b.commands_json, u.display_name, u.avatar_url
       FROM server_bots b
       JOIN users u ON u.id = b.bot_user_id
       WHERE b.token = ?`
    )
    .get(token) as
    | {
        id: string;
        server_id: string;
        bot_user_id: string;
        commands_json: string;
        display_name: string;
        avatar_url: string | null;
      }
    | undefined;

  if (!row) {
    res.status(401).json({ error: 'Недействительный токен бота' });
    return;
  }

  req.bot = {
    id: row.id,
    serverId: row.server_id,
    botUserId: row.bot_user_id,
    name: row.display_name,
    avatarUrl: row.avatar_url || null,
    commands: parseBotCommands(row.commands_json)
  };
  next();
}

export function createBotsRouter(gateway: GatewayController): Router {
  const router = Router();
  router.use(requireBotAuth);

  router.get('/me', (req, res) => {
    const bot = req.bot!;
    res.json({
      bot: {
        id: bot.id,
        serverId: bot.serverId,
        userId: bot.botUserId,
        name: bot.name,
        avatarUrl: bot.avatarUrl,
        commands: bot.commands
      }
    });
  });

  router.post('/channels/:channelId/messages', (req, res) => {
    const bot = req.bot!;
    const channelId = String(req.params.channelId);
    const ch = db
      .prepare('SELECT id, server_id FROM channels WHERE id = ? AND server_id = ?')
      .get(channelId, bot.serverId) as { id: string; server_id: string } | undefined;

    if (!ch) {
      res.status(404).json({ error: 'Канал не найден на сервере этого бота' });
      return;
    }

    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!content || content.length > 4000) {
      res.status(400).json({ error: 'Текст сообщения должен содержать от 1 до 4000 символов' });
      return;
    }

    const nowDate = new Date();
    const nowTs = nowDate.getTime();
    const timeString = `Сегодня, в ${nowDate.getHours().toString().padStart(2, '0')}:${nowDate.getMinutes().toString().padStart(2, '0')}`;
    const msg: Message = {
      id: `bot-${nowTs}-${crypto.randomUUID().slice(0, 8)}`,
      channelId,
      authorId: bot.botUserId,
      author: {
        id: bot.botUserId,
        name: bot.name,
        avatarUrl: bot.avatarUrl || undefined,
        color: '#818cf8'
      },
      content,
      timestamp: timeString,
      createdAt: nowTs,
      isGroupStart: true
    };
    saveMessage(msg);
    gateway.broadcastMessageCreate(channelId, msg);
    res.status(201).json({ message: msg });
  });

  return router;
}
