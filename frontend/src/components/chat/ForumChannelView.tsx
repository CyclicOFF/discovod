import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Lock,
  MessageSquare,
  MessagesSquare,
  Pin,
  Plus,
  Search,
  Send,
  Trash2,
  Unlock,
  X
} from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { ForumPost, ServerChannel, ServerFull } from '../../lib/api';
import { socketClient } from '../../lib/socket';
import { cn, formatMessageTimestamp } from '../../lib/utils';
import { hasServerPermission, useAppStore } from '../../store/useAppStore';
import { MarkdownContent } from './MarkdownContent';

interface ForumChannelViewProps {
  server: ServerFull;
  channel: ServerChannel;
}

export function ForumChannelView({ server, channel }: ForumChannelViewProps) {
  const {
    currentUser,
    messagesByChannel,
    setMobileNavOpen
  } = useAppStore();

  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newTags, setNewTags] = useState('');
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const isMod = hasServerPermission(server, currentUser?.id, 'MANAGE_MESSAGES');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setSelectedPostId(null);
    api
      .getForumPosts(server.id, channel.id)
      .then((res) => {
        if (active) setPosts(res.posts);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [server.id, channel.id]);

  // Load replies when opening a post
  useEffect(() => {
    if (!selectedPostId) return;
    const chKey = `forum:${selectedPostId}`;
    if (!messagesByChannel[chKey]) {
      api
        .getChannelMessages(chKey, undefined, 100)
        .then((res) => {
          useAppStore.getState().setInitialMessages({ [chKey]: res.messages });
        })
        .catch(() => {});
    }
  }, [selectedPostId]);

  const allTags = useMemo(() => {
    const s = new Set<string>();
    for (const p of posts) {
      for (const t of p.tags || []) s.add(t);
    }
    return Array.from(s).slice(0, 12);
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((p) => {
      if (activeTag && !(p.tags || []).includes(activeTag)) return false;
      if (q && !p.title.toLowerCase().includes(q) && !p.content.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [posts, search, activeTag]);

  const selectedPost = posts.find((p) => p.id === selectedPostId) || null;
  const postReplies = selectedPost ? messagesByChannel[`forum:${selectedPost.id}`] || [] : [];

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    const tags = newTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 5);
    try {
      const res = await api.createForumPost(server.id, channel.id, {
        title: newTitle.trim(),
        content: newContent.trim(),
        tags
      });
      setPosts((prev) => [res.post, ...prev]);
      setNewTitle('');
      setNewContent('');
      setNewTags('');
      setCreating(false);
      setSelectedPostId(res.post.id);
    } catch (err) {
      console.error('Failed to create forum post:', err);
    }
  };

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPost || selectedPost.locked || !replyText.trim()) return;
    const chKey = `forum:${selectedPost.id}`;
    socketClient.sendMessage(chKey, replyText.trim(), null, []);
    setReplyText('');
    setPosts((prev) =>
      prev.map((p) => (p.id === selectedPost.id ? { ...p, replyCount: p.replyCount + 1 } : p))
    );
  };

  return (
    <div className="flex-1 flex min-w-0 bg-[var(--bg-primary)] overflow-hidden relative">
      {/* Main Forum List */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="pt-safe md:pt-0 bg-[var(--bg-primary)] shadow-[var(--header-shadow)] flex-shrink-0">
          <div className="h-[52px] md:h-12 px-3 md:px-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="md:hidden p-1.5 rounded-full text-gray-200 hover:bg-white/10 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <MessagesSquare className="w-5 h-5 text-discord-gray-400 flex-shrink-0" />
              <span className="font-bold text-white truncate">{channel.name}</span>
            </div>
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-white text-xs font-semibold flex items-center gap-1 cursor-pointer flex-shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Новая тема</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 md:p-5 flex flex-col gap-3 scrollbar-thin">
          {/* Search & Tags */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 bg-[#16171d] border border-white/[0.06] rounded-xl px-3 py-2">
              <Search className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск тем..."
                className="flex-1 bg-transparent text-sm text-white outline-none"
              />
            </div>
            {allTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTag(null)}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors',
                    activeTag === null ? 'bg-discord-blue text-white' : 'bg-[#1e1f22] text-gray-300 hover:text-white'
                  )}
                >
                  Все
                </button>
                {allTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setActiveTag(activeTag === tag ? null : tag)}
                    className={cn(
                      'px-2.5 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors',
                      activeTag === tag ? 'bg-discord-blue text-white' : 'bg-[#1e1f22] text-gray-300 hover:text-white'
                    )}
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Inline Create Post */}
          {creating && (
            <form
              onSubmit={handleCreatePost}
              className="p-4 rounded-xl bg-[#1a1b22] border border-discord-blue/40 flex flex-col gap-2.5 animate-popout-in"
            >
              <input
                type="text"
                required
                maxLength={100}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Заголовок публикации"
                className="h-10 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm font-semibold text-white outline-none"
              />
              <textarea
                required
                rows={4}
                maxLength={4000}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Опишите тему или вопрос..."
                className="p-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-gray-100 outline-none resize-y"
              />
              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="Теги через запятую (например: вопрос, идея, баг)"
                className="h-9 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-xs text-gray-200 outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="px-3 py-1.5 text-xs text-gray-300 hover:underline cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-white text-xs font-semibold cursor-pointer"
                >
                  Опубликовать
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="text-sm text-discord-gray-400 text-center py-10">Загрузка тем...</div>
          ) : filteredPosts.length === 0 ? (
            <div className="text-sm text-discord-gray-400 text-center py-10">
              Тем пока нет. Создайте первую публикацию!
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {filteredPosts.map((post) => (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => setSelectedPostId(post.id)}
                  className={cn(
                    'text-left p-4 rounded-xl border transition-colors cursor-pointer flex flex-col gap-1.5',
                    selectedPostId === post.id
                      ? 'bg-[#262834] border-discord-blue/50'
                      : 'bg-[#1a1b22] border-white/[0.06] hover:bg-[#22232c]'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {post.pinned && <Pin className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />}
                      {post.locked && <Lock className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />}
                      <span className="font-bold text-white truncate">{post.title}</span>
                    </div>
                    <span className="flex items-center gap-1 text-xs text-discord-gray-400 flex-shrink-0">
                      <MessageSquare className="w-3.5 h-3.5" />
                      {post.replyCount}
                    </span>
                  </div>
                  <p className="text-xs text-gray-300 line-clamp-2 break-words">{post.content}</p>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    {(post.tags || []).map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-full bg-white/[0.07] text-[10px] font-medium text-gray-200"
                      >
                        {t}
                      </span>
                    ))}
                    <span className="text-[11px] text-discord-gray-400 ml-auto">
                      {post.authorName} • {formatMessageTimestamp(post.createdAt, '')}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Selected Post Discussion Drawer */}
      {selectedPost && (
        <div className="fixed inset-0 z-[235] bg-[#16171d] pt-safe pb-safe flex flex-col animate-drawer-right md:static md:z-auto md:w-[400px] md:border-l md:border-white/[0.06] md:pt-0 md:pb-0 md:flex-shrink-0">
          <div className="h-12 px-4 border-b border-white/[0.06] flex items-center justify-between gap-2 flex-shrink-0">
            <span className="text-sm font-bold text-white truncate">{selectedPost.title}</span>
            <div className="flex items-center gap-1 flex-shrink-0">
              {isMod && (
                <button
                  type="button"
                  title={selectedPost.pinned ? 'Открепить' : 'Закрепить'}
                  onClick={async () => {
                    const res = await api.updateForumPost(server.id, channel.id, selectedPost.id, {
                      pinned: !selectedPost.pinned
                    });
                    setPosts((prev) => prev.map((p) => (p.id === selectedPost.id ? res.post : p)));
                  }}
                  className={cn(
                    'p-1.5 rounded hover:bg-white/10 cursor-pointer',
                    selectedPost.pinned ? 'text-amber-400' : 'text-discord-gray-400'
                  )}
                >
                  <Pin className="w-4 h-4" />
                </button>
              )}
              {(isMod || selectedPost.authorId === currentUser?.id) && (
                <>
                  <button
                    type="button"
                    title={selectedPost.locked ? 'Открыть тему' : 'Закрыть тему'}
                    onClick={async () => {
                      const res = await api.updateForumPost(server.id, channel.id, selectedPost.id, {
                        locked: !selectedPost.locked
                      });
                      setPosts((prev) => prev.map((p) => (p.id === selectedPost.id ? res.post : p)));
                    }}
                    className={cn(
                      'p-1.5 rounded hover:bg-white/10 cursor-pointer',
                      selectedPost.locked ? 'text-red-400' : 'text-discord-gray-400'
                    )}
                  >
                    {selectedPost.locked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    title="Удалить тему"
                    onClick={async () => {
                      await api.deleteForumPost(server.id, channel.id, selectedPost.id);
                      setPosts((prev) => prev.filter((p) => p.id !== selectedPost.id));
                      setSelectedPostId(null);
                    }}
                    className="p-1.5 rounded hover:bg-red-500/20 text-discord-gray-400 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setSelectedPostId(null)}
                className="p-1.5 rounded hover:bg-white/10 text-discord-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3 scrollbar-thin">
            <div className="p-3.5 rounded-xl bg-[#22232c] border border-white/[0.06]">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-6 h-6 rounded-full bg-discord-blue flex items-center justify-center text-white text-[10px] font-bold overflow-hidden">
                  {selectedPost.authorAvatar ? (
                    <img src={resolveAssetUrl(selectedPost.authorAvatar)} alt={selectedPost.authorName} className="w-full h-full object-cover" />
                  ) : (
                    selectedPost.authorName.charAt(0).toUpperCase()
                  )}
                </div>
                <span className="text-xs font-bold text-white">{selectedPost.authorName}</span>
                <span className="text-[10px] text-discord-gray-400 ml-auto">
                  {formatMessageTimestamp(selectedPost.createdAt, '')}
                </span>
              </div>
              <div className="text-sm text-gray-200 break-words">
                <MarkdownContent content={selectedPost.content} />
              </div>
            </div>

            {postReplies.map((m) => (
              <div key={m.id} className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-full bg-discord-blue flex items-center justify-center text-white text-[10px] font-bold overflow-hidden flex-shrink-0">
                  {m.author?.avatarUrl ? (
                    <img src={resolveAssetUrl(m.author.avatarUrl)} alt={m.author.name} className="w-full h-full object-cover" />
                  ) : (
                    (m.author?.name || '?').charAt(0).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-semibold text-white">{m.author?.name}</span>
                    <span className="text-[10px] text-discord-gray-400">
                      {formatMessageTimestamp(m.createdAt, m.timestamp)}
                    </span>
                  </div>
                  <div className="text-sm text-gray-200 break-words">
                    <MarkdownContent content={m.content || ''} />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleSendReply} className="p-3 border-t border-white/[0.06] flex gap-2 flex-shrink-0">
            <input
              type="text"
              disabled={selectedPost.locked}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={selectedPost.locked ? 'Тема закрыта' : 'Написать ответ...'}
              className="flex-1 h-9 px-3 rounded-lg bg-[#101116] border border-white/[0.08] text-sm text-white outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={selectedPost.locked || !replyText.trim()}
              className="px-3 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-white disabled:opacity-50 cursor-pointer flex items-center justify-center"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
