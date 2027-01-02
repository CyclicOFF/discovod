import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ShieldCheck } from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';

export function ServerOnboardingModal() {
  const { servers, activeServerId, currentUser, upsertServer } = useAppStore();
  const [accepted, setAccepted] = useState(false);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const server = activeServerId ? servers.find((s) => s.id === activeServerId) : undefined;
  const ob = server?.onboarding;
  const myMember = server?.members.find((m) => m.userId === currentUser?.id);

  const shouldShow = Boolean(
    server &&
      ob?.enabled &&
      currentUser &&
      server.ownerId !== currentUser.id &&
      myMember &&
      myMember.onboardingCompleted === false
  );

  useEffect(() => {
    setAccepted(false);
    setSelectedRoles([]);
    setError(null);
  }, [server?.id]);

  if (!shouldShow || !server || !ob) return null;

  const selectableRoles = server.roles.filter((r) => ob.selectableRoleIds.includes(r.id));
  const iconSrc = resolveAssetUrl(server.iconUrl);

  const toggleRole = (roleId: string) => {
    setSelectedRoles((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId]
    );
  };

  const handleComplete = async () => {
    if (ob.rules.length > 0 && !accepted) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.completeServerOnboarding(server.id, selectedRoles);
      upsertServer(res.server);
    } catch (err: any) {
      setError(err?.message || 'Не удалось завершить онбординг');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[320] flex items-center justify-center bg-black/80 backdrop-blur-[3px] p-4 animate-backdrop-in">
      <div className="w-full max-w-[500px] bg-[#1e1f24] rounded-2xl border border-white/[0.08] shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden animate-modal-in flex flex-col max-h-[90vh]">
        <div className="p-6 pb-4 border-b border-white/[0.06] flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-[16px] bg-discord-blue flex items-center justify-center text-white font-bold text-2xl overflow-hidden flex-shrink-0">
            {iconSrc ? (
              <img src={iconSrc} alt={server.name} className="w-full h-full object-cover" />
            ) : (
              server.name.charAt(0).toUpperCase()
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              Добро пожаловать
            </div>
            <h2 className="text-xl font-extrabold text-white truncate">{server.name}</h2>
          </div>
        </div>

        <div className="p-6 overflow-y-auto flex flex-col gap-5">
          {ob.welcomeMessage && (
            <p className="text-sm text-gray-200 leading-relaxed whitespace-pre-wrap">
              {ob.welcomeMessage}
            </p>
          )}

          {ob.rules.length > 0 && (
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-discord-gray-400 mb-2.5">
                Правила сервера
              </div>
              <div className="bg-[#15161a] border border-white/[0.06] rounded-xl divide-y divide-white/[0.06]">
                {ob.rules.map((rule, idx) => (
                  <div key={idx} className="px-3.5 py-2.5 flex items-start gap-2.5 text-sm text-gray-200">
                    <span className="w-5 h-5 rounded-full bg-discord-blue/25 text-[#99a5ff] text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="leading-snug">{rule}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectableRoles.length > 0 && (
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-discord-gray-400 mb-2.5">
                Выберите себе роли (необязательно)
              </div>
              <div className="flex flex-wrap gap-2">
                {selectableRoles.map((role) => {
                  const active = selectedRoles.includes(role.id);
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => toggleRole(role.id)}
                      className={cn(
                        'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer',
                        active
                          ? 'bg-discord-blue/25 border-discord-blue text-white'
                          : 'bg-[#15161a] border-white/[0.1] text-gray-300 hover:border-white/25'
                      )}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: role.color || '#99aab5' }}
                      />
                      <span>{role.name}</span>
                      {active && <Check className="w-3.5 h-3.5 text-emerald-300" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {ob.rules.length > 0 && (
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-emerald-500 cursor-pointer flex-shrink-0"
              />
              <span className="text-xs text-gray-300 leading-relaxed">
                Я прочитал(а) и обязуюсь соблюдать правила сервера «{server.name}»
              </span>
            </label>
          )}

          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-500/15 border border-red-500/40 text-red-300 text-xs">
              {error}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-white/[0.06] bg-[#18191d] flex justify-end">
          <button
            type="button"
            disabled={submitting || (ob.rules.length > 0 && !accepted)}
            onClick={handleComplete}
            className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-sm font-bold cursor-pointer transition-colors"
          >
            {submitting ? 'Сохранение...' : 'Принять и войти'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
