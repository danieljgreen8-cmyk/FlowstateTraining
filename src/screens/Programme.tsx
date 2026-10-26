import { weekStatus, type WeekStatus } from '../domain/calculations';
import type { Phase } from '../domain/schema';
import { PHASES, describeSets } from '../programme/defaultProgramme';
import { IconChevron } from '../components/icons';
import type { AppData } from '../state/data';
import { href } from '../state/router';
import { IconSwap } from '../components/icons';
import { getTrack } from '../tracks/registry';
import { variationBadge } from './Dashboard';

export const STATUS_BADGE: Record<WeekStatus, { cls: string; text: string }> = {
  completed: { cls: 'done', text: 'Completed' },
  in_progress: { cls: 'live', text: 'In progress' },
  upcoming: { cls: '', text: 'Upcoming' },
};

/** "Weeks 1–4" (or "Week 3") from the weeks a phase actually has in this track. */
function weekRange(numbers: number[]): string {
  const lo = Math.min(...numbers);
  const hi = Math.max(...numbers);
  return lo === hi ? `Week ${lo}` : `Weeks ${lo}–${hi}`;
}

export function ProgrammeScreen({ data }: { data: AppData }) {
  const { weeks, programme } = data;
  const sessions = data.sessions.filter((s) => s.programmeId === programme?.id);
  const phases: Phase[] = ['rebuild', 'develop', 'transition'];

  return (
    <main className="screen">
      <header className="screen-header">
        <div>
          <span className="sub">{programme ? `${programme.name} · cycle ${programme.cycle}` : ''}</span>
          <h1>Programme</h1>
        </div>
        <a className="btn sm" href={href({ name: 'tracks', from: 'programme' })} aria-label="Change track or programme">
          <IconSwap width={16} height={16} /> Change
        </a>
      </header>
      <p className="small muted">{(programme && getTrack(programme.trackId)?.programmeIntro) ?? 'Tap a week to see the full plan, start the session or edit the template.'}</p>

      {phases.map((phase) => {
        const p = PHASES[phase];
        const phaseWeeks = weeks.filter((w) => w.phase === phase);
        if (!phaseWeeks.length) return null;
        return (
          <section key={phase} className="stack">
            <div className="phase-head">
              <div className="row between">
                <h2>{p.name}</h2>
                <span className="faint small">{weekRange(phaseWeeks.map((w) => w.weekNumber))} · {p.rpe}</span>
              </div>
              <p className="small muted">{p.summary}</p>
            </div>
            <ul className="list">
              {phaseWeeks.map((w) => {
                const st = weekStatus(w, sessions);
                return (
                  <li key={w.id}>
                    <a className={`week-row ${st}`} href={href({ name: 'week', weekId: w.id })}>
                      <span className="week-num">{w.weekNumber}</span>
                      <span className="body">
                        <span className="row">{variationBadge(w.variation)} {st !== 'upcoming' && <span className={`badge ${STATUS_BADGE[st].cls}`}>{STATUS_BADGE[st].text}</span>}</span>
                        <span className="title">{w.title}</span>
                        <span className="small faint">{describeSets(w.template.primary.sets)} · ~{w.estimatedDurationMin} min</span>
                      </span>
                      <IconChevron width={20} height={20} className="faint" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
