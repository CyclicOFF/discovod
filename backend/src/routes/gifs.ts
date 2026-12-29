import { Router } from 'express';
import { addUserFavoriteGif, getUserFavoriteGifs, removeUserFavoriteGif } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';

export const gifsRouter = Router();
gifsRouter.use(requireAuth);

const FALLBACK_GIFS = [
  {
    id: 'fallback-gg',
    title: 'GG Well Played',
    url: 'https://media.tenor.com/x8v1oNUOmg4AAAAd/rickroll-roll.gif',
    previewUrl: 'https://media.tenor.com/x8v1oNUOmg4AAAAM/rickroll-roll.gif'
  },
  {
    id: 'fallback-cat',
    title: 'Cat Vibing',
    url: 'https://media.tenor.com/7J5m9z5Q6j8AAAAd/cat-vibing.gif',
    previewUrl: 'https://media.tenor.com/7J5m9z5Q6j8AAAAM/cat-vibing.gif'
  },
  {
    id: 'fallback-clap',
    title: 'Applause',
    url: 'https://media.tenor.com/1J2_1V8xU6QAAAAd/clap-clapping.gif',
    previewUrl: 'https://media.tenor.com/1J2_1V8xU6QAAAAM/clap-clapping.gif'
  },
  {
    id: 'fallback-thumbsup',
    title: 'Thumbs Up',
    url: 'https://media.tenor.com/6uR2x3wW8M8AAAAd/thumbs-up.gif',
    previewUrl: 'https://media.tenor.com/6uR2x3wW8M8AAAAM/thumbs-up.gif'
  }
];

function isValidGifUrl(url: string): boolean {
  if (!url || url.length > 1000) return false;
  return url.startsWith('/uploads/') || /^https:\/\/[^\s]+$/i.test(url);
}

gifsRouter.get('/search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const rawLimit = Number(req.query.limit);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, Math.floor(rawLimit)), 30) : 24;
  const apiKey = process.env.TENOR_API_KEY || 'LIVDSRZULELA';

  const endpoint = q
    ? `https://g.tenor.com/v1/search?q=${encodeURIComponent(q)}&key=${encodeURIComponent(apiKey)}&limit=${limit}&media_filter=minimal&locale=ru_RU`
    : `https://g.tenor.com/v1/trending?key=${encodeURIComponent(apiKey)}&limit=${limit}&media_filter=minimal&locale=ru_RU`;

  try {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) {
      res.json({ gifs: q ? [] : FALLBACK_GIFS });
      return;
    }
    const data = (await response.json()) as { results?: Array<any> };
    const results = Array.isArray(data?.results) ? data.results : [];
    const gifs = results
      .map((item) => {
        const media = Array.isArray(item.media) ? item.media[0] : null;
        const fullUrl = media?.gif?.url || media?.mediumgif?.url || '';
        const previewUrl = media?.tinygif?.url || media?.nanogif?.url || fullUrl;
        if (!fullUrl.startsWith('https://')) return null;
        return {
          id: String(item.id || fullUrl),
          title: typeof item.content_description === 'string' ? item.content_description : 'GIF',
          url: String(fullUrl),
          previewUrl: String(previewUrl.startsWith('https://') ? previewUrl : fullUrl)
        };
      })
      .filter((x): x is { id: string; title: string; url: string; previewUrl: string } => Boolean(x));

    res.json({ gifs: gifs.length > 0 ? gifs : q ? [] : FALLBACK_GIFS });
  } catch {
    res.json({ gifs: q ? [] : FALLBACK_GIFS });
  }
});

gifsRouter.get('/favorites', (req, res) => {
  res.json({ favorites: getUserFavoriteGifs(req.user!.id) });
});

gifsRouter.post('/favorites', (req, res) => {
  const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const previewUrl = typeof req.body?.previewUrl === 'string' && req.body.previewUrl.trim()
    ? req.body.previewUrl.trim()
    : url;
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';

  if (!isValidGifUrl(url) || !isValidGifUrl(previewUrl)) {
    res.status(400).json({ error: 'Некорректная ссылка на GIF' });
    return;
  }

  const favorite = addUserFavoriteGif(req.user!.id, url, previewUrl, title);
  res.status(201).json({ favorite, favorites: getUserFavoriteGifs(req.user!.id) });
});

gifsRouter.delete('/favorites', (req, res) => {
  const rawUrl = typeof req.body?.url === 'string'
    ? req.body.url
    : typeof req.query.url === 'string'
      ? req.query.url
      : '';
  const url = rawUrl.trim();
  if (!url) {
    res.status(400).json({ error: 'Не указан URL GIF' });
    return;
  }

  removeUserFavoriteGif(req.user!.id, url);
  res.json({ ok: true, favorites: getUserFavoriteGifs(req.user!.id) });
});
