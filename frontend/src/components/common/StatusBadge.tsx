import type { UserStatus } from '../../lib/api';

interface StatusBadgeProps {
  status: UserStatus | string;
  size?: number;
  cutoutColor?: string;
  className?: string;
}

export const STATUS_LABELS: Record<string, string> = {
  online: 'В сети',
  idle: 'Не активен',
  dnd: 'Не беспокоить',
  invisible: 'Невидимый',
  offline: 'Не в сети'
};

export function StatusBadge({
  status,
  size = 16,
  cutoutColor = '#1e1f22',
  className = ''
}: StatusBadgeProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      className={className}
      aria-label={STATUS_LABELS[status] || status}
    >
      <circle cx="8" cy="8" r="8" fill={cutoutColor} />
      {status === 'online' && <circle cx="8" cy="8" r="5" fill="#23a559" />}
      {status === 'idle' && (
        <path d="M8 3a5 5 0 1 0 5 5 3.5 3.5 0 0 1-5-5z" fill="#f0b232" />
      )}
      {status === 'dnd' && (
        <>
          <circle cx="8" cy="8" r="5" fill="#f23f43" />
          <rect x="4.5" y="7" width="7" height="2" rx="1" fill={cutoutColor} />
        </>
      )}
      {(status === 'offline' || status === 'invisible') && (
        <>
          <circle cx="8" cy="8" r="5" fill="#80848e" />
          <circle cx="8" cy="8" r="2.6" fill={cutoutColor} />
        </>
      )}
    </svg>
  );
}
