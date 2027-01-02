import React, { useMemo, useState } from 'react';
import { Check, Copy, Hash, Volume2 } from 'lucide-react';
import { resolveAssetUrl } from '../../lib/api';
import type { ServerEmoji } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

interface ChannelLookupEntry {
  serverId: string;
  channelId: string;
  name: string;
  type: 'text' | 'voice';
}

interface RoleLookupEntry {
  id: string;
  name: string;
  color: string;
}

const CODE_KEYWORDS = new Set([
  // JS / TS
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case',
  'break', 'continue', 'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends', 'implements',
  'interface', 'type', 'enum', 'import', 'export', 'from', 'default', 'async', 'await', 'true',
  'false', 'null', 'undefined', 'this', 'super', 'typeof', 'instanceof', 'in', 'of', 'as', 'void',
  'readonly', 'private', 'public', 'protected', 'static',
  // Python
  'def', 'elif', 'lambda', 'with', 'pass', 'yield', 'global', 'nonlocal', 'and', 'or', 'not', 'is',
  'True', 'False', 'None', 'self', 'raise', 'except', 'assert', 'del',
  // Rust / Go / C-like
  'fn', 'pub', 'mut', 'impl', 'struct', 'match', 'loop', 'mod', 'use', 'where', 'crate', 'ref',
  'func', 'package', 'defer', 'go', 'chan', 'select', 'map', 'range', 'bool', 'string', 'int',
  'float', 'char', 'double', 'long', 'short', 'unsigned', 'signed', 'include', 'using', 'namespace',
  // SQL
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'JOIN', 'LEFT',
  'RIGHT', 'INNER', 'ON', 'ORDER', 'BY', 'GROUP', 'LIMIT', 'CREATE', 'TABLE', 'DROP', 'ALTER',
  'AND', 'OR', 'NOT', 'NULL', 'AS', 'DISTINCT', 'COUNT', 'INDEX', 'PRAGMA',
  // Bash
  'echo', 'cd', 'ls', 'mkdir', 'rm', 'cp', 'mv', 'grep', 'sed', 'awk', 'sudo', 'git', 'npm', 'docker',
  'export', 'fi', 'then', 'done', 'esac'
]);

function highlightCode(code: string, lang: string): React.ReactNode[] {
  const normalizedLang = (lang || '').toLowerCase();
  const isHashComment = ['py', 'python', 'sh', 'bash', 'zsh', 'yaml', 'yml', 'toml', 'env', 'ini', 'rb', 'ruby'].includes(normalizedLang);
  const isSql = normalizedLang === 'sql';
  const isHtml = ['html', 'xml', 'svg', 'jsx', 'tsx'].includes(normalizedLang);

  const patterns = [
    isHashComment ? '#[^\\n]*' : '',
    isSql ? '--[^\\n]*' : '',
    '\\/\\/[^\\n]*',
    '\\/\\*[\\s\\S]*?\\*\\/',
    '`(?:\\\\.|[^`\\\\])*`',
    '"(?:\\\\.|[^"\\\\])*"',
    "'(?:\\\\.|[^'\\\\])*'",
    isHtml ? '<\\/?[a-zA-Z][a-zA-Z0-9-]*' : '',
    '\\b\\d+(?:\\.\\d+)?\\b',
    '\\b[a-zA-Z_][a-zA-Z0-9_]*\\b'
  ].filter(Boolean);

  const regex = new RegExp(`(${patterns.join('|')})`, 'g');
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(code)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(code.slice(lastIndex, match.index));
    }
    const tok = match[0];
    const key = `hl-${idx++}`;

    if (
      tok.startsWith('//') ||
      tok.startsWith('/*') ||
      (isHashComment && tok.startsWith('#')) ||
      (isSql && tok.startsWith('--'))
    ) {
      nodes.push(<span key={key} className="text-[#7f848e] italic">{tok}</span>);
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) {
      nodes.push(<span key={key} className="text-[#98c379]">{tok}</span>);
    } else if (isHtml && tok.startsWith('<')) {
      nodes.push(<span key={key} className="text-[#e06c75]">{tok}</span>);
    } else if (/^\d/.test(tok)) {
      nodes.push(<span key={key} className="text-[#d19a66]">{tok}</span>);
    } else if (CODE_KEYWORDS.has(tok) || (isSql && CODE_KEYWORDS.has(tok.toUpperCase()))) {
      nodes.push(<span key={key} className="text-[#c678dd] font-medium">{tok}</span>);
    } else if (/^[A-Z][a-zA-Z0-9_]*$/.test(tok)) {
      nodes.push(<span key={key} className="text-[#e5c07b]">{tok}</span>);
    } else {
      nodes.push(tok);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < code.length) {
    nodes.push(code.slice(lastIndex));
  }
  return nodes;
}

function SpoilerSpan({ children }: { children: React.ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      onClick={(e) => {
        e.stopPropagation();
        setRevealed(true);
      }}
      title={revealed ? undefined : 'Нажмите, чтобы показать спойлер'}
      className={
        revealed
          ? 'bg-[#3f4147]/80 px-1 rounded text-gray-100'
          : 'bg-[#1e1f22] text-transparent hover:bg-[#2b2d31] px-1 rounded cursor-pointer select-none transition-colors'
      }
    >
      {children}
    </span>
  );
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const highlighted = useMemo(() => highlightCode(code, lang), [code, lang]);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };
  return (
    <div className="my-1.5 rounded-lg bg-[#1e1f22] border border-white/[0.07] overflow-hidden max-w-[680px]">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#15161a] border-b border-white/[0.05] text-[11px] text-discord-gray-400">
        <span className="font-mono uppercase tracking-wide">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 hover:text-white cursor-pointer transition-colors"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Скопировано' : 'Копировать код'}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[13px] font-mono text-[#abb2bf] leading-relaxed whitespace-pre scrollbar-thin">
        <code>{highlighted}</code>
      </pre>
    </div>
  );
}

interface RenderContext {
  currentUsername?: string;
  emojiMap: Map<string, ServerEmoji>;
  channelMap: Map<string, ChannelLookupEntry>;
  rolesSorted: RoleLookupEntry[];
  onNavigateChannel: (serverId: string, channelId: string) => void;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderInline(text: string, keyPrefix: string, ctx: RenderContext): React.ReactNode[] {
  const roleNamesPattern =
    ctx.rolesSorted.length > 0
      ? ctx.rolesSorted.map((r) => `@${escapeRegex(r.name)}`).join('|') + '|'
      : '';

  const tokenRegex = new RegExp(
    `(\\|\\|[^|]+\\|\\||\\*\\*[^*]+\\*\\*|__[^_]+__|~~[^~]+~~|\\*[^*\\n]+\\*|\`[^\`\\n]+\`|\\[[^\\]\\n]+\\]\\(https?:\\/\\/[^\\s)]+\\)|https?:\\/\\/[^\\s<]+|${roleNamesPattern}@[a-zA-Z0-9а-яА-ЯёЁ_.-]+|#[a-zA-Z0-9а-яА-ЯёЁ_-]+|:[a-zA-Z0-9_]{2,32}:)`,
    'gi'
  );

  const roleByLower = new Map<string, RoleLookupEntry>();
  for (const r of ctx.rolesSorted) {
    roleByLower.set(r.name.toLowerCase(), r);
  }

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    const token = match[0];
    // Prevent matching `#channel` inside words like `abc#123`
    if (token.startsWith('#') && match.index > 0) {
      const prevChar = text[match.index - 1];
      if (/[a-zA-Z0-9а-яА-ЯёЁ]/.test(prevChar)) {
        continue;
      }
    }

    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('||') && token.endsWith('||')) {
      parts.push(<SpoilerSpan key={key}>{token.slice(2, -2)}</SpoilerSpan>);
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key} className="font-bold text-white">
          {renderInline(token.slice(2, -2), key, ctx)}
        </strong>
      );
    } else if (token.startsWith('__') && token.endsWith('__')) {
      parts.push(
        <span key={key} className="underline">
          {renderInline(token.slice(2, -2), key, ctx)}
        </span>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      parts.push(
        <del key={key} className="line-through text-discord-gray-300">
          {renderInline(token.slice(2, -2), key, ctx)}
        </del>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key} className="italic">
          {renderInline(token.slice(1, -1), key, ctx)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code key={key} className="px-1.5 py-0.5 rounded bg-[#1e1f22] border border-white/[0.06] text-[0.9em] font-mono text-gray-100">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[') && token.includes('](') && token.endsWith(')')) {
      const mLink = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (mLink) {
        parts.push(
          <a
            key={key}
            href={mLink[2]}
            target="_blank"
            rel="noopener noreferrer"
            title={mLink[2]}
            onClick={(e) => e.stopPropagation()}
            className="text-[#00a8fc] hover:underline break-words"
          >
            {mLink[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith(':') && token.endsWith(':')) {
      const emojiName = token.slice(1, -1);
      const custom = ctx.emojiMap.get(emojiName);
      if (custom) {
        parts.push(
          <img
            key={key}
            src={resolveAssetUrl(custom.imageUrl)}
            alt={token}
            title={token}
            className="inline-block w-[22px] h-[22px] align-text-bottom object-contain mx-0.5"
          />
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      parts.push(
        <a
          key={key}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-[#00a8fc] hover:underline break-all"
        >
          {token}
        </a>
      );
    } else if (token.startsWith('#')) {
      const chName = token.slice(1).toLowerCase();
      const target = ctx.channelMap.get(chName);
      if (target) {
        parts.push(
          <button
            key={key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              ctx.onNavigateChannel(target.serverId, target.channelId);
            }}
            className="inline-flex items-center gap-0.5 px-1 rounded bg-discord-blue/25 text-[#c9cdfb] hover:bg-discord-blue hover:text-white font-medium cursor-pointer transition-colors align-baseline"
          >
            {target.type === 'voice' ? (
              <Volume2 className="w-3.5 h-3.5 inline flex-shrink-0" />
            ) : (
              <Hash className="w-3.5 h-3.5 inline flex-shrink-0" />
            )}
            <span>{target.name}</span>
          </button>
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('@')) {
      const rawMention = token.slice(1).toLowerCase();
      const role = roleByLower.get(rawMention);
      if (role) {
        const col = role.color && role.color !== '#000000' ? role.color : '#5865f2';
        parts.push(
          <span
            key={key}
            style={{ backgroundColor: `${col}29`, color: col }}
            className="px-1 rounded font-medium cursor-default transition-colors"
          >
            @{role.name}
          </span>
        );
      } else {
        const isMe =
          rawMention === 'everyone' ||
          (ctx.currentUsername && rawMention === ctx.currentUsername.toLowerCase());
        parts.push(
          <span
            key={key}
            className={
              isMe
                ? 'px-1 rounded bg-[#f0b232]/25 text-[#fde68a] font-medium'
                : 'px-1 rounded bg-discord-blue/30 text-[#c9cdfb] font-medium hover:bg-discord-blue hover:text-white cursor-pointer transition-colors'
            }
          >
            {token}
          </span>
        );
      }
    } else {
      parts.push(token);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export function MarkdownContent({ content }: { content: string }) {
  const currentUsername = useAppStore((s) => s.currentUser?.username);
  const servers = useAppStore((s) => s.servers);
  const activeServerId = useAppStore((s) => s.activeServerId);
  const setActiveServer = useAppStore((s) => s.setActiveServer);
  const setActiveChannel = useAppStore((s) => s.setActiveChannel);
  const setMobileNavOpen = useAppStore((s) => s.setMobileNavOpen);

  const ctx = useMemo<RenderContext>(() => {
    const emojiMap = new Map<string, ServerEmoji>();
    const channelMap = new Map<string, ChannelLookupEntry>();

    const activeSrv = servers.find((s) => s.id === activeServerId);
    // Prioritize active server channels
    if (activeSrv) {
      for (const ch of activeSrv.channels || []) {
        channelMap.set(ch.name.toLowerCase(), {
          serverId: activeSrv.id,
          channelId: ch.id,
          name: ch.name,
          type: ch.type === 'voice' ? 'voice' : 'text'
        });
      }
    }
    for (const srv of servers) {
      for (const em of srv.emojis || []) {
        if (!emojiMap.has(em.name)) emojiMap.set(em.name, em);
      }
      for (const ch of srv.channels || []) {
        const key = ch.name.toLowerCase();
        if (!channelMap.has(key)) {
          channelMap.set(key, {
            serverId: srv.id,
            channelId: ch.id,
            name: ch.name,
            type: ch.type === 'voice' ? 'voice' : 'text'
          });
        }
      }
    }

    const rolesSorted: RoleLookupEntry[] = (activeSrv?.roles || [])
      .filter((r) => r.name && r.name.toLowerCase() !== 'everyone' && r.name.toLowerCase() !== '@everyone')
      .map((r) => ({ id: r.id, name: r.name, color: r.color || '#5865f2' }))
      .sort((a, b) => b.name.length - a.name.length);

    return {
      currentUsername,
      emojiMap,
      channelMap,
      rolesSorted,
      onNavigateChannel: (serverId, channelId) => {
        setActiveServer(serverId);
        setActiveChannel(channelId);
        if (window.innerWidth < 768) setMobileNavOpen(false);
      }
    };
  }, [currentUsername, servers, activeServerId, setActiveServer, setActiveChannel, setMobileNavOpen]);

  // Split by fenced code blocks first
  const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g;
  const blocks: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let blockIdx = 0;

  while ((match = codeBlockRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      blocks.push(
        <TextLines
          key={`t-${blockIdx++}`}
          text={content.slice(lastIndex, match.index)}
          prefix={`t-${blockIdx}`}
          ctx={ctx}
        />
      );
    }
    blocks.push(
      <CodeBlock
        key={`cb-${blockIdx++}`}
        lang={match[1] || ''}
        code={match[2].replace(/\n$/, '')}
      />
    );
    lastIndex = codeBlockRegex.lastIndex;
  }

  if (lastIndex < content.length) {
    blocks.push(
      <TextLines
        key={`t-${blockIdx++}`}
        text={content.slice(lastIndex)}
        prefix={`t-${blockIdx}`}
        ctx={ctx}
      />
    );
  }

  return <>{blocks}</>;
}

function TextLines({
  text,
  prefix,
  ctx
}: {
  text: string;
  prefix: string;
  ctx: RenderContext;
}) {
  const lines = text.split('\n');
  return (
    <>
      {lines.map((line, i) => {
        const isLast = i === lines.length - 1;
        if (line.startsWith('-# ')) {
          return (
            <div
              key={`${prefix}-l-${i}`}
              className="text-[12px] text-discord-gray-400 leading-snug mt-0.5"
            >
              {renderInline(line.slice(3), `${prefix}-sub-${i}`, ctx)}
            </div>
          );
        }
        if (line.startsWith('> ') || line === '>') {
          return (
            <div
              key={`${prefix}-l-${i}`}
              className="border-l-4 border-discord-gray-400 pl-3 my-0.5 text-discord-gray-200"
            >
              {renderInline(line.slice(line.startsWith('> ') ? 2 : 1), `${prefix}-q-${i}`, ctx)}
            </div>
          );
        }
        if (line.startsWith('### ')) {
          return (
            <h3 key={`${prefix}-l-${i}`} className="text-[15px] font-bold text-white mt-1.5 mb-0.5 leading-snug">
              {renderInline(line.slice(4), `${prefix}-h3-${i}`, ctx)}
            </h3>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h2 key={`${prefix}-l-${i}`} className="text-[18px] font-bold text-white mt-2 mb-0.5 leading-snug">
              {renderInline(line.slice(3), `${prefix}-h2-${i}`, ctx)}
            </h2>
          );
        }
        if (line.startsWith('# ')) {
          return (
            <h1 key={`${prefix}-l-${i}`} className="text-[22px] font-extrabold text-white mt-2 mb-1 leading-tight">
              {renderInline(line.slice(2), `${prefix}-h1-${i}`, ctx)}
            </h1>
          );
        }
        if (/^[-*]\s+/.test(line)) {
          return (
            <div key={`${prefix}-l-${i}`} className="flex items-start gap-2 pl-2 my-0.5">
              <span className="text-discord-gray-300 select-none leading-[1.375rem]">•</span>
              <span className="flex-1 min-w-0">
                {renderInline(line.replace(/^[-*]\s+/, ''), `${prefix}-li-${i}`, ctx)}
              </span>
            </div>
          );
        }
        return (
          <React.Fragment key={`${prefix}-l-${i}`}>
            {renderInline(line, `${prefix}-s-${i}`, ctx)}
            {!isLast && <br />}
          </React.Fragment>
        );
      })}
    </>
  );
}
