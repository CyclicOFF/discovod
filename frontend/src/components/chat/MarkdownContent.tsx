import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { resolveAssetUrl } from '../../lib/api';
import type { ServerEmoji } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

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
    <div className="my-1.5 rounded-md bg-[#2b2d31] border border-[#1e1f22] overflow-hidden max-w-[680px]">
      <div className="flex items-center justify-between px-3 py-1 bg-[#1e1f22]/70 text-[11px] text-discord-gray-400">
        <span className="font-mono uppercase">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 hover:text-white cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Скопировано' : 'Копировать'}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[13px] font-mono text-gray-200 leading-relaxed whitespace-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(
  text: string,
  keyPrefix: string,
  currentUsername?: string,
  emojiMap?: Map<string, ServerEmoji>
): React.ReactNode[] {
  const tokenRegex =
    /(\|\|[^|]+\|\||\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*\n]+\*|`[^`\n]+`|https?:\/\/[^\s<]+|@[a-zA-Z0-9_.-]+|:[a-zA-Z0-9_]{2,32}:)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('||') && token.endsWith('||')) {
      parts.push(<SpoilerSpan key={key}>{token.slice(2, -2)}</SpoilerSpan>);
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key} className="font-bold text-white">{renderInline(token.slice(2, -2), key, currentUsername, emojiMap)}</strong>);
    } else if (token.startsWith('__') && token.endsWith('__')) {
      parts.push(<span key={key} className="underline">{renderInline(token.slice(2, -2), key, currentUsername, emojiMap)}</span>);
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      parts.push(<del key={key} className="line-through text-discord-gray-300">{renderInline(token.slice(2, -2), key, currentUsername, emojiMap)}</del>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={key} className="italic">{renderInline(token.slice(1, -1), key, currentUsername, emojiMap)}</em>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code key={key} className="px-1.5 py-0.5 rounded bg-[#2b2d31] text-[0.9em] font-mono text-gray-100">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith(':') && token.endsWith(':')) {
      const emojiName = token.slice(1, -1);
      const custom = emojiMap?.get(emojiName);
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
    } else if (token.startsWith('@')) {
      const mentionName = token.slice(1).toLowerCase();
      const isMe = mentionName === 'everyone' || (currentUsername && mentionName === currentUsername.toLowerCase());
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

  const emojiMap = new Map<string, ServerEmoji>();
  for (const srv of servers) {
    for (const em of srv.emojis || []) {
      if (!emojiMap.has(em.name)) emojiMap.set(em.name, em);
    }
  }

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
          currentUsername={currentUsername}
          emojiMap={emojiMap}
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
        currentUsername={currentUsername}
        emojiMap={emojiMap}
      />
    );
  }

  return <>{blocks}</>;
}

function TextLines({
  text,
  prefix,
  currentUsername,
  emojiMap
}: {
  text: string;
  prefix: string;
  currentUsername?: string;
  emojiMap?: Map<string, ServerEmoji>;
}) {
  const lines = text.split('\n');
  return (
    <>
      {lines.map((line, i) => {
        const isLast = i === lines.length - 1;
        if (line.startsWith('> ')) {
          return (
            <div
              key={`${prefix}-l-${i}`}
              className="border-l-4 border-discord-gray-400 pl-3 my-0.5 text-discord-gray-200"
            >
              {renderInline(line.slice(2), `${prefix}-q-${i}`, currentUsername, emojiMap)}
            </div>
          );
        }
        return (
          <React.Fragment key={`${prefix}-l-${i}`}>
            {renderInline(line, `${prefix}-s-${i}`, currentUsername, emojiMap)}
            {!isLast && <br />}
          </React.Fragment>
        );
      })}
    </>
  );
}
