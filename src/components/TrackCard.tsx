import type { ReactNode } from 'react';
import type { TrackDefinition } from '../tracks/types';
import { IconCheck } from './icons';

/** Selectable card describing a training track. */
export function TrackCard({ track, selected, onSelect, current, children }: { track: TrackDefinition; selected?: boolean; onSelect?: () => void; current?: boolean; children?: ReactNode }) {
  const body = (
    <>
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div className="stack" style={{ gap: 4, minWidth: 0 }}>
          <span className="eyebrow">{current ? 'Current track' : 'Track'}</span>
          <h2>{track.name}</h2>
        </div>
        {onSelect && (
          <span className={`track-radio ${selected ? 'on' : ''}`} aria-hidden="true">
            {selected && <IconCheck width={16} height={16} />}
          </span>
        )}
      </div>
      <p className="muted small">{track.tagline}</p>
      <div className="chip-row">
        {track.facts.map((f) => <span key={f} className="badge">{f}</span>)}
      </div>
      {children}
    </>
  );
  if (!onSelect) return <div className="card track-card">{body}</div>;
  return (
    <button type="button" className={`card track-card ${selected ? 'selected' : ''}`} role="radio" aria-checked={!!selected} onClick={onSelect}>
      {body}
    </button>
  );
}
