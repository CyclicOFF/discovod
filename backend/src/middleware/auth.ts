import type { Request, Response, NextFunction } from 'express';
import { db } from '../db/index.js';
import type { UserRow } from '../types.js';
import { verifyToken } from '../utils/auth.js';

declare global {
  namespace Express {
    interface Request {
      user?: UserRow;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Требуется авторизация' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Недействительный или истекший токен' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId) as unknown as UserRow | undefined;
  if (!user) {
    res.status(401).json({ error: 'Пользователь не найден' });
    return;
  }

  req.user = user;
  next();
}
