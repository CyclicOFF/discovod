import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { cn } from '../../lib/utils';

export function CreateServerModal() {
  const { isCreateServerOpen, setCreateServerOpen, upsertServer, setActiveServer } = useAppStore();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isCreateServerOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateServerOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isCreateServerOpen, setCreateServerOpen]);

  if (!isCreateServerOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'create') {
        const { server } = await api.createServer(name.trim());
        upsertServer(server);
        setActiveServer(server.id);
        setName('');
      } else {
        const { server } = await api.joinServer(inviteCode.trim().toUpperCase());
        upsertServer(server);
        setActiveServer(server.id);
        setInviteCode('');
      }
      setCreateServerOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Произошла ошибка');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[160] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 animate-backdrop-in"
      onClick={() => setCreateServerOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] bg-[var(--bg-primary)] rounded-xl shadow-[0_20px_60px_rgba(0,0,0,0.65)] border border-[var(--border-subtle)] overflow-hidden animate-modal-in"
      >
        <div className="p-6 pb-4 relative text-center">
          <button
            type="button"
            onClick={() => setCreateServerOpen(false)}
            className="absolute top-4 right-4 text-discord-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <h2 className="text-2xl font-bold text-white">
            {mode === 'create' ? 'Создайте свой сервер' : 'Присоединиться к серверу'}
          </h2>
          <p className="text-sm text-[#b5bac1] mt-1">
            {mode === 'create'
              ? 'Ваш сервер — это место, где вы можете общаться с друзьями.'
              : 'Введите код приглашения, полученный от администратора сервера.'}
          </p>
        </div>

        <div className="flex border-b border-discord-gray-700/50 px-6">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setError(null);
            }}
            className={cn(
              'flex-1 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer',
              mode === 'create' ? 'border-discord-blue text-white' : 'border-transparent text-discord-gray-400 hover:text-gray-200'
            )}
          >
            Создать сервер
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('join');
              setError(null);
            }}
            className={cn(
              'flex-1 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer',
              mode === 'join' ? 'border-discord-blue text-white' : 'border-transparent text-discord-gray-400 hover:text-gray-200'
            )}
          >
            Присоединиться
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6">
          {error && (
            <div className="mb-4 px-3 py-2 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-sm">
              {error}
            </div>
          )}

          {mode === 'create' ? (
            <div className="mb-6">
              <label className="block text-xs font-bold uppercase text-[#b5bac1] mb-2">
                Название сервера
              </label>
              <input
                type="text"
                required
                autoFocus
                minLength={2}
                maxLength={50}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Мой крутой сервер"
                className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 outline-none focus:ring-2 focus:ring-discord-blue/60"
              />
            </div>
          ) : (
            <div className="mb-6">
              <label className="block text-xs font-bold uppercase text-[#b5bac1] mb-2">
                Код приглашения
              </label>
              <input
                type="text"
                required
                autoFocus
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="SRV-XXXXXX"
                className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 font-mono tracking-wider placeholder:font-sans placeholder:tracking-normal outline-none focus:ring-2 focus:ring-discord-blue/60"
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateServerOpen(false)}
              className="px-4 py-2 text-sm text-gray-300 hover:underline cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded bg-discord-blue hover:bg-[#4752C4] disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {loading ? 'Подождите...' : mode === 'create' ? 'Создать' : 'Присоединиться'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
