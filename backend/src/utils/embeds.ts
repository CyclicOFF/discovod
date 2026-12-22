import net from 'node:net';
import type { MessageEmbed } from '../types.js';

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/g;

function isPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local') || lower === '0.0.0.0' || lower === '::1') {
    return true;
  }
  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  }
  if (ipType === 6) {
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return true;
  }
  return false;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function extractMeta(html: string, key: string): string | undefined {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i')
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeHtmlEntities(m[1].trim());
  }
  return undefined;
}

export async function fetchEmbedsForText(content: string): Promise<MessageEmbed[]> {
  const matches = content.match(URL_REGEX);
  if (!matches) return [];

  const uniqueUrls = Array.from(new Set(matches)).slice(0, 3);
  const embeds: MessageEmbed[] = [];

  for (const rawUrl of uniqueUrls) {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      continue;
    }

    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || isPrivateHost(parsed.hostname)) {
      continue;
    }

    try {
      const res = await fetch(parsed.toString(), {
        signal: AbortSignal.timeout(4000),
        headers: {
          'User-Agent': 'DiscovodBot/1.0 (+http://localhost)'
        },
        redirect: 'follow'
      });

      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('text/html')) continue;

      const buffer = await res.arrayBuffer();
      const slice = buffer.byteLength > 150000 ? buffer.slice(0, 150000) : buffer;
      const html = new TextDecoder('utf-8', { fatal: false }).decode(slice);

      const ogTitle = extractMeta(html, 'og:title') || extractMeta(html, 'twitter:title');
      const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
      const title = ogTitle || (titleTag ? decodeHtmlEntities(titleTag.trim()) : undefined);
      const description = extractMeta(html, 'og:description') || extractMeta(html, 'description');
      const siteName = extractMeta(html, 'og:site_name') || parsed.hostname;
      let image = extractMeta(html, 'og:image') || extractMeta(html, 'twitter:image');

      if (image && !image.startsWith('http://') && !image.startsWith('https://')) {
        try {
          image = new URL(image, parsed).toString();
        } catch {
          image = undefined;
        }
      }

      if (title || description || image) {
        embeds.push({
          url: rawUrl,
          title: title?.slice(0, 160),
          description: description?.slice(0, 320),
          image,
          siteName: siteName?.slice(0, 80)
        });
      }
    } catch {
      // ignore timeout/network failures
    }
  }

  return embeds;
}
