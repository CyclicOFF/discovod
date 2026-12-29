export function DateDivider({ date }: { date: string }) {
  return (
    <div className="flex items-center justify-center relative mt-6 mb-2 mx-4 select-none">
      <div className="absolute inset-0 flex items-center">
        <div className="w-full border-t border-[var(--border-subtle)]" />
      </div>
      <div className="relative bg-[var(--bg-primary)] px-2 text-xs font-semibold text-[var(--text-muted)]">
        {date}
      </div>
    </div>
  );
}
