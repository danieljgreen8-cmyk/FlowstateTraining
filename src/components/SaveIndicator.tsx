import { useEffect, useState } from 'react';
import type { SaveStatus } from '../state/autosave';

function ago(ts: number, now: number): string {
  const s = Math.round((now - ts) / 1000);
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  return `${Math.round(s / 60)} min ago`;
}

export function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry?: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(t);
  }, []);
  const { state, lastSavedAt } = status;
  const text =
    state === 'saving' || state === 'pending'
      ? 'Saving…'
      : state === 'error'
        ? 'Not saved'
        : lastSavedAt
          ? `Saved ${ago(lastSavedAt, now)}`
          : 'All changes saved';
  return (
    <span className={`save ${state}`} role="status" aria-live="polite">
      <span className="dot" />
      {text}
      {state === 'error' && onRetry ? (
        <button type="button" className="btn sm danger" style={{ minHeight: 30, marginLeft: 4 }} onClick={onRetry}>Retry</button>
      ) : null}
    </span>
  );
}
