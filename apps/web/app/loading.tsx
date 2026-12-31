export default function Loading() {
  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3 px-4">
      <div className="w-8 h-8 rounded-full border-2 border-[var(--color-primary)]/25 border-t-[var(--color-primary)] animate-spin" />
      <p className="text-xs font-medium tracking-wide text-[var(--color-muted-foreground)]">
        Loading…
      </p>
    </div>
  );
}
