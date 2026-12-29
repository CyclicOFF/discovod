import React, { useState } from 'react';
import { api } from '../../lib/api';
import { DESKTOP_RELEASES_URL, isTauri } from '../../lib/desktop';
import { useAppStore } from '../../store/useAppStore';

export function AuthScreen() {
  const { setAuth } = useAppStore();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login fields
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');

  // Register fields
  const [inviteCode, setInviteCode] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // 2FA challenge state
  const [twoFactorToken, setTwoFactorToken] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [useBackupCodeMode, setUseBackupCodeMode] = useState(false);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setTwoFactorToken(null);
    setTwoFactorCode('');
    setUseBackupCodeMode(false);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (twoFactorToken) {
        const res = await api.verifyLogin2FA({
          tempToken: twoFactorToken,
          code: twoFactorCode.trim()
        });
        setAuth(res.token, res.user);
        return;
      }

      if (mode === 'login') {
        const res = await api.login({ login: login.trim(), password });
        if ('requiresTwoFactor' in res) {
          setTwoFactorToken(res.tempToken);
          setTwoFactorCode('');
          setUseBackupCodeMode(false);
          return;
        }
        setAuth(res.token, res.user);
      } else {
        const res = await api.register({
          inviteCode: inviteCode.trim().toUpperCase(),
          username: username.trim(),
          displayName: displayName.trim() || undefined,
          email: email.trim() || undefined,
          password
        });
        setAuth(res.token, res.user);
      }
    } catch (err: any) {
      setError(err?.message || 'Произошла ошибка');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#313792] bg-gradient-to-br from-[#5865F2] via-[#3c45a5] to-[#1e1f22] relative overflow-hidden p-4 select-none">
      <div className="relative z-10 w-full max-w-[480px] bg-[var(--bg-primary)] rounded-[8px] shadow-[0_8px_32px_rgba(0,0,0,0.45)] border border-[var(--border-subtle)] p-8 text-[var(--text-normal)] animate-modal-in">
        {/* Brand */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-[16px] bg-discord-blue flex items-center justify-center text-white font-bold text-xl mb-3 shadow-md">
            Д
          </div>
          <h1 className="text-2xl font-bold text-white">
            {twoFactorToken
              ? 'Двухфакторная аутентификация'
              : mode === 'login'
                ? 'С возвращением!'
                : 'Создать учетную запись'}
          </h1>
          <p className="text-sm text-[#b5bac1] mt-1">
            {twoFactorToken
              ? useBackupCodeMode
                ? 'Введите один из 8-значных резервных кодов'
                : 'Введите 6-значный код из Google Authenticator или Яндекс Ключа'
              : mode === 'login'
                ? 'Мы так рады снова вас видеть в Дисководе!'
                : 'Регистрация доступна только по приглашению'}
          </p>
        </div>

        {error && (
          <div className="mb-4 px-3 py-2 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {twoFactorToken ? (
            <div>
              <label className="block text-xs font-bold uppercase text-[#b5bac1] mb-2">
                {useBackupCodeMode ? 'Резервный код' : 'Код 2FA'} <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                required
                autoFocus
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(useBackupCodeMode ? e.target.value.toUpperCase() : e.target.value)}
                autoComplete="one-time-code"
                placeholder={useBackupCodeMode ? 'XXXX-XXXX' : '000000'}
                maxLength={useBackupCodeMode ? 12 : 8}
                className="w-full h-11 px-3 rounded bg-[#1e1f22] text-gray-100 font-mono text-center text-lg tracking-[0.2em] placeholder-[#6d6f78] outline-none focus:ring-2 focus:ring-discord-blue/60"
              />
            </div>
          ) : mode === 'login' ? (
            <>
              <div>
                <label className="block text-xs font-bold uppercase text-[#b5bac1] mb-2">
                  Логин или электронная почта <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  autoComplete="username"
                  placeholder="username или mail@example.com"
                  className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 placeholder-[#6d6f78] outline-none focus:ring-2 focus:ring-discord-blue/60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#b5bac1] mb-2">
                  Пароль <span className="text-red-400">*</span>
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 placeholder-[#6d6f78] outline-none focus:ring-2 focus:ring-discord-blue/60"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-bold uppercase text-[#b5bac1] mb-2">
                  Инвайт-код <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="Например: XXXX-XXXX"
                  className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 font-mono tracking-wider placeholder-[#6d6f78] placeholder:font-sans placeholder:tracking-normal outline-none focus:ring-2 focus:ring-discord-blue/60"
                />
                <p className="text-[11px] text-[#949ba4] mt-1">
                  Попросите код приглашения у администратора сервера.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#b5bac1] mb-2">
                  Имя пользователя <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  placeholder="scher"
                  className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 placeholder-[#6d6f78] outline-none focus:ring-2 focus:ring-discord-blue/60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#b5bac1] mb-2">
                  Отображаемое имя
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Как вас будут видеть другие"
                  className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 placeholder-[#6d6f78] outline-none focus:ring-2 focus:ring-discord-blue/60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#b5bac1] mb-2">
                  Электронная почта
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  placeholder="Необязательно"
                  className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 placeholder-[#6d6f78] outline-none focus:ring-2 focus:ring-discord-blue/60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#b5bac1] mb-2">
                  Пароль <span className="text-red-400">*</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Минимум 6 символов"
                  className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 placeholder-[#6d6f78] outline-none focus:ring-2 focus:ring-discord-blue/60"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 w-full h-11 rounded bg-discord-blue hover:bg-[#4752C4] disabled:opacity-60 disabled:cursor-not-allowed text-white font-medium transition-colors cursor-pointer"
          >
            {submitting
              ? 'Загрузка...'
              : twoFactorToken
                ? 'Подтвердить'
                : mode === 'login'
                  ? 'Вход'
                  : 'Зарегистрироваться'}
          </button>
        </form>

        <div className="mt-4 text-sm text-[#949ba4]">
          {twoFactorToken ? (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setUseBackupCodeMode((v) => !v);
                  setTwoFactorCode('');
                  setError(null);
                }}
                className="text-[#00a8fc] hover:underline font-medium cursor-pointer"
              >
                {useBackupCodeMode ? 'Ввести 6-значный код из приложения' : 'Использовать резервный код'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTwoFactorToken(null);
                  setTwoFactorCode('');
                  setError(null);
                }}
                className="text-[#b5bac1] hover:text-white hover:underline cursor-pointer"
              >
                ← Вернуться ко входу
              </button>
            </div>
          ) : mode === 'login' ? (
            <>
              Нужна учетная запись?{' '}
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="text-[#00a8fc] hover:underline font-medium cursor-pointer"
              >
                Зарегистрироваться
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="text-[#00a8fc] hover:underline font-medium cursor-pointer"
            >
              Уже зарегистрированы?
            </button>
          )}
        </div>

        {!isTauri() && (
          <div className="mt-5 pt-4 border-t border-white/[0.08] text-center">
            <a
              href={DESKTOP_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-[#b5bac1] hover:text-white hover:underline"
            >
              Скачать приложение для Windows (.exe)
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
