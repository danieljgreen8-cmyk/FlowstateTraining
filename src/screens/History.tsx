import { useState } from 'react';
import { summariseSession } from '../domain/calculations';
import { IconChevron } from '../components/icons';
import { formatDate, type AppData } from '../state/data';
import { href } from '../state/router';
import { getTrack } from '../tracks/registry';
import { variationBadge } from './Dashboard';

type Filter = 'all' | 'back_squat' | 'front_squat' | 'in_progress';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'back_squat', label: 'Back' },
  { key: 'front_squat', label: 'Front' },
  { key: 'in_progress', label: 'Unfinished' },
];

export function HistoryScreen({ data }: { data: AppData }) {
  const [filter, setFilter] = useState<Filter>('all');
  const list = data.sessions.filter((s) =>
    filter === 'all' ? true : filter === 'in_progress' ? s.status === 'in_progress' : s.variation === filter,
  );
  // Sessions outside the active programme are tagged with their track/cycle.
  const programmes = new Map(data.programmes.map((p) => [p.id, p]));
  const cycleOf = new Map(
    data.sessions.map((s) => {
      const p = programmes.get(s.programmeId);
      if (!p || p.id === data.programme?.id) return [s.id, p ? null : 'previous cycle'];
      const other = p.trackId !== data.programme?.trackId;
      return [s.id, other ? `${getTrack(p.trackId)?.shortName ?? 'Other track'} · cycle ${p.cycle}` : `cycle ${p.cycle}`];
    }),
  );

  return (
    <main className="screen">
      <header className="screen-header">
        <div>
          <span className="sub">{data.sessions.length} session{data.sessions.length === 1 ? '' : 's'} logged</span>
          <h1>History</h1>
        </div>
      </header>
      <div className="chip-row" role="group" aria-label="Filter sessions">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" className="chip" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</button>
        ))}
      </div>
      {list.length === 0 ? (
        <div className="empty">
          <p>No sessions here yet.</p>
          <a className="btn primary" href={href({ name: 'dashboard' })}>Go to today's workout</a>
        </div>
      ) : (
        <ul className="list">
          {list.map((s) => {
            const sum = summariseSession(s);
            return (
              <li key={s.id}>
                <a className={`week-row ${s.status}`} href={href({ name: 'workout', sessionId: s.id })}>
                  <span className="week-num">{s.weekNumber}</span>
                  <span className="body">
                    <span className="row wrap">
                      {variationBadge(s.variation)}
                      {s.status === 'completed' ? <span className="badge done">Completed</span> : <span className="badge live">In progress</span>}
                      {s.amendedAt.length > 0 && <span className="badge">Amended</span>}
                      {cycleOf.get(s.id) && <span className="badge">{cycleOf.get(s.id)}</span>}
                    </span>
                    <span className="small">
                      {formatDate(s.completedAt ?? s.createdAt, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                    <span className="small faint num">
                      Top {sum.topSetKg ?? '—'} kg · {sum.adherence.completedSets}/{sum.adherence.plannedSets} sets · Session RPE {s.review.sessionRpe ?? '—'}
                    </span>
                  </span>
                  <IconChevron width={20} height={20} className="faint" />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
