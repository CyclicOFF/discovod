import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Check, MapPin, Plus, Trash2, Users, Volume2, X } from 'lucide-react';
import { api } from '../../lib/api';
import type { ServerFull } from '../../lib/api';
import { cn } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';
import { hasServerPermission, useAppStore } from '../../store/useAppStore';

interface ServerEventsModalProps {
  server: ServerFull;
  isOpen: boolean;
  onClose: () => void;
}

export function ServerEventsModal({ server, isOpen, onClose }: ServerEventsModalProps) {
  const { currentUser, upsertServer, setActiveChannel } = useAppStore();
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [channelId, setChannelId] = useState('');
  const [dateTime, setDateTime] = useState(() => {
    const d = new Date(Date.now() + 3_600_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const events = server.events || [];
  const voiceChannels = server.channels.filter((c) => c.type === 'voice');
  const canCreate =
    hasServerPermission(server, currentUser?.id, 'MANAGE_CHANNELS') ||
    hasServerPermission(server, currentUser?.id, 'MANAGE_SERVER');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const startsAt = Date.parse(dateTime);
    if (!Number.isFinite(startsAt)) {
      setError('Укажите корректную дату и время');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createServerEvent(server.id, {
        title: title.trim(),
        description: description.trim(),
        location: location.trim(),
        channelId: channelId || null,
        startsAt
      });
      upsertServer(res.server);
      setTitle('');
      setDescription('');
      setLocation('');
      setChannelId('');
      setCreating(false);
    } catch (err: any) {
      setError(err?.message || 'Не удалось создать событие');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[270] bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4 animate-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] max-h-[85vh] bg-[#1e1f24] border border-white/[0.08] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-modal-in"
      >
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Calendar className="w-5 h-5 text-discord-blue flex-shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white truncate">Мероприятия • {server.name}</h3>
              <p className="text-xs text-discord-gray-400">{events.length} активных/запланированных</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {canCreate && !creating && (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="px-3 py-1.5 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Создать
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-gray-300 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-3 scrollbar-thin">
          {creating ? (
            <form onSubmit={handleCreate} className="flex flex-col gap-3">
              {error && (
                <div className="px-3 py-2 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-300">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1">Название</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Игровой вечер, стрим..."
                  className="w-full h-10 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1">Дата и время начала</label>
                <input
                  type="datetime-local"
                  required
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-white outline-none"
                />
              </div>
              {voiceChannels.length > 0 && (
                <div>
                  <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1">Голосовой канал (необязательно)</label>
                  <select
                    value={channelId}
                    onChange={(e) => setChannelId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-white outline-none"
                  >
                    <option value="">Без привязки к каналу</option>
                    {voiceChannels.map((vc) => (
                      <option key={vc.id} value={vc.id}>
                        🔊 {vc.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1">Место / ссылка (необязательно)</label>
                <input
                  type="text"
                  maxLength={120}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Например: Основной войс или ссылка"
                  className="w-full h-10 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1">Описание</label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Расскажите подробности..."
                  className="w-full p-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-white outline-none resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="px-4 py-2 text-sm text-gray-300 hover:underline cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Создание...' : 'Создать событие'}
                </button>
              </div>
            </form>
          ) : events.length === 0 ? (
            <div className="py-12 text-center text-sm text-discord-gray-400">
              На сервере пока нет запланированных событий.
            </div>
          ) : (
            events.map((ev) => {
              const interested = Boolean(currentUser && ev.interestedUserIds.includes(currentUser.id));
              const canManageEv = canCreate || ev.creatorId === currentUser?.id;
              const linkedVc = ev.channelId ? server.channels.find((c) => c.id === ev.channelId) : undefined;
              const formatted = new Date(ev.startsAt).toLocaleString('ru-RU', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit'
              });
              return (
                <div
                  key={ev.id}
                  className="p-4 rounded-xl bg-[#16171d] border border-white/[0.07] flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        {ev.status === 'active' ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase">
                            Идёт сейчас
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-discord-blue">{formatted}</span>
                        )}
                      </div>
                      <h4 className="text-base font-bold text-white break-words">{ev.title}</h4>
                    </div>
                    <span className="flex items-center gap-1 text-xs text-discord-gray-400 flex-shrink-0">
                      <Users className="w-3.5 h-3.5" />
                      {ev.interestedUserIds.length}
                    </span>
                  </div>
                  {ev.description && (
                    <p className="text-xs text-gray-300 whitespace-pre-wrap break-words">{ev.description}</p>
                  )}
                  {(linkedVc || ev.location) && (
                    <div className="flex items-center gap-3 text-xs text-discord-gray-300 flex-wrap">
                      {linkedVc && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveChannel(linkedVc.id);
                            voiceManager.joinChannel(linkedVc.id);
                            onClose();
                          }}
                          className="flex items-center gap-1 text-emerald-400 hover:underline cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          {linkedVc.name}
                        </button>
                      )}
                      {ev.location && (
                        <span className="flex items-center gap-1 text-discord-gray-400">
                          <MapPin className="w-3.5 h-3.5" />
                          {ev.location}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex items-center gap-2 pt-1 flex-wrap">
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await api.toggleServerEventInterest(server.id, ev.id);
                        upsertServer(res.server);
                      }}
                      className={cn(
                        'px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors',
                        interested
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-[#2b2d31] text-gray-200 hover:bg-[#383a40]'
                      )}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {interested ? 'Вы идёте' : 'Интересно'}
                    </button>
                    {canManageEv && ev.status === 'scheduled' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await api.updateServerEventStatus(server.id, ev.id, 'active');
                          upsertServer(res.server);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-white text-xs font-semibold cursor-pointer"
                      >
                        Начать
                      </button>
                    )}
                    {canManageEv && ev.status === 'active' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await api.updateServerEventStatus(server.id, ev.id, 'ended');
                          upsertServer(res.server);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        Завершить
                      </button>
                    )}
                    {canManageEv && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await api.deleteServerEvent(server.id, ev.id);
                          upsertServer(res.server);
                        }}
                        className="ml-auto p-1.5 rounded-lg text-discord-gray-400 hover:text-red-400 hover:bg-red-500/15 cursor-pointer"
                        title="Удалить событие"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
