import Link from "next/link";

export default function OfflinePage() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--bg-canvas)] px-6 text-center text-[var(--text-primary)]">
      <div className="max-w-md space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-1)] p-8">
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--status-amber)]/40 bg-[var(--status-amber-soft)] text-lg font-bold text-[var(--status-amber)]">
          !
        </div>
        <h1 className="text-lg font-semibold">You are offline</h1>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Your local chats, Gems, and prompts remain saved inside your browser&apos;s IndexedDB. Reconnect to send new prompts to Google Gemini.
        </p>
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-lg bg-[var(--accent-base)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)] transition hover:bg-[var(--accent-hover)]"
        >
          Retry connection
        </Link>
      </div>
    </main>
  );
}
