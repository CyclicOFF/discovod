import crypto from 'node:crypto';
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

export const voiceRouter = Router();

voiceRouter.use(requireAuth);

interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

voiceRouter.get('/ice-servers', (req, res) => {
  const iceServers: IceServerConfig[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];

  const rawUrls = (process.env.TURN_URLS || '').trim();
  const turnSecret = (process.env.TURN_SECRET || '').trim();
  const turnUser = (process.env.TURN_USER || '').trim();
  const turnPass = (process.env.TURN_PASS || '').trim();

  if (rawUrls) {
    const urls = rawUrls
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);

    if (urls.length > 0) {
      if (turnSecret) {
        const ttl = Math.floor(Date.now() / 1000) + 12 * 3600;
        const username = `${ttl}:${req.user!.id}`;
        const credential = crypto.createHmac('sha1', turnSecret).update(username).digest('base64');
        iceServers.push({ urls, username, credential });
      } else if (turnUser && turnPass) {
        iceServers.push({ urls, username: turnUser, credential: turnPass });
      } else {
        iceServers.push({ urls });
      }
    }
  }

  const livekitUrl = (process.env.LIVEKIT_URL || '').trim();
  res.json({
    iceServers,
    sfuEnabled: Boolean(livekitUrl),
    livekitUrl: livekitUrl || null
  });
});
