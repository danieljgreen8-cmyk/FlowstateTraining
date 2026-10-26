import { useEffect, useState } from 'react';
import { latestProgrammeFor, startTrack, switchToProgramme } from '../db/repository';
import type { Programme, WorkoutSession } from '../domain/schema';
import { TRACKS, getTrack } from '../tracks/registry';
import type { TrackDefinition } from '../tracks/types';
import { TrackCard } from '../components/TrackCard';
import { Banner, ConfirmDialog } from '../components/ui';
import { IconBack } from '../components/icons';
import { formatDate, type AppData } from '../state/data';
import { href, navigate } from '../state/router';

export interface ProgrammeSummary {
  programme: Programme;
  track: TrackDefinition | undefined;
  sessions: number;
  /** Distinct weeks with a completed session (one session per week). */
  weeksDone: number;
  lastActivity: string | null;
}

export function summariseProgramme(programme: Programme, sessions: WorkoutSession[]): ProgrammeSummary {
  const own = sessions.filter((s) => s.programmeId === programme.id);
  const done = new Set(own.filter((s) => s.status === 'completed').map((s) => s.weekId));
  const last = own.map((s) => s.completedAt ?? s.updatedAt).sort().at(-1) ?? null;
  return { programme, track: getTrack(programme.trackId), sessions: own.length, weeksDone: done.size, lastActivity: last };
}

type Pending = { kind: 'switch'; programme: Programme } | { kind: 'start'; track: TrackDefinition } | null;

/**
 * Every track the app offers, and every programme (track × cycle) stored on
 * this device. Switching only changes which programme is active — no
 * sessions, templates or suggestions are touched.
 */
export function TracksScreen({ data, from }: { data: AppData; from?: 'programme' }) {
  const [pending, setPending] = useState<Pending>(null);
  // Opened from a link deep in Settings or the Programme header — start at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  const summaries = data.programmes.map((p) => summariseProgramme(p, data.sessions));
  const unfinished = data.sessions.find((s) => s.status === 'in_progress' && s.programmeId === data.programme?.id);

  const finish = () => {
    setPending(null);
    navigate({ name: 'dashboard' });
  };

  const progressLine = (s: ProgrammeSummary) =>
    `${s.weeksDone} of ${s.programme.weekCount} weeks done · ${s.sessions} session${s.sessions === 1 ? '' : 's'}`;

  return (
    <main className="screen">
      <a className="btn ghost sm" href={href({ name: from ?? 'settings' })} style={{ alignSelf: 'flex-start' }}><IconBack width={18} /> {from === 'programme' ? 'Programme' : 'Settings'}</a>
      <header className="screen-header">
        <div>
          <span className="sub">{data.programmes.length} programme{data.programmes.length === 1 ? '' : 's'} on this device</span>
          <h1>Training tracks</h1>
        </div>
      </header>
      <p className="small muted">Switch tracks at any time. Every programme keeps its own plan edits and logged sessions, and switching back picks up where you left off.</p>

      <section className="stack">
        <h2 style={{ padding: '0 4px' }}>Tracks in this app</h2>
        <div className="stack lg">
          {TRACKS.map((t) => {
            const latest = latestProgrammeFor(t.id, data.programmes);
            const summary = latest && summaries.find((s) => s.programme.id === latest.id);
            const active = latest?.active ?? false;
            return (
              <TrackCard key={t.id} track={t} current={active}>
                <hr className="divider" />
                <div className="row between wrap">
                  <span className={`badge ${active ? 'live' : latest ? 'done' : ''}`}>{active ? 'Active' : latest ? 'Paused' : 'Not started'}</span>
                  {summary && <span className="small faint">Cycle {summary.programme.cycle} · {progressLine(summary)}</span>}
                </div>
                {!active && latest && (
                  <button type="button" className="btn primary block" onClick={() => setPending({ kind: 'switch', programme: latest })}>Switch to this track</button>
                )}
                {!latest && (
                  <button type="button" className="btn primary block" onClick={() => setPending({ kind: 'start', track: t })}>Start this track</button>
                )}
              </TrackCard>
            );
          })}
        </div>
        {TRACKS.length === 1 && <p className="hint" style={{ textAlign: 'center' }}>More tracks will appear here in future updates.</p>}
      </section>

      <section className="stack">
        <h2 style={{ padding: '0 4px' }}>Programmes on this device</h2>
        <p className="small muted" style={{ padding: '0 4px' }}>Each time you start or restart a track, a new cycle is created. Earlier cycles stay here and in History.</p>
        <ul className="list" aria-label="Programmes on this device">
          {summaries.map((s) => (
            <li key={s.programme.id} className="card tight">
              <div className="row between" style={{ alignItems: 'flex-start' }}>
                <div className="stack" style={{ gap: 2, minWidth: 0 }}>
                  <strong>{s.track?.name ?? s.programme.name}</strong>
                  <span className="small muted">Cycle {s.programme.cycle} · started {formatDate(s.programme.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                </div>
                {s.programme.active && <span className="badge live">Active</span>}
              </div>
              <span className="small faint">
                {progressLine(s)}{s.lastActivity ? ` · last logged ${formatDate(s.lastActivity)}` : ''}
              </span>
              {!s.track && <Banner tone="warn"><span className="small">This track is not available in this version of the app. Its sessions stay in History.</span></Banner>}
              {!s.programme.active && s.track && (
                <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setPending({ kind: 'switch', programme: s.programme })}>
                  Switch to this programme
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {pending?.kind === 'switch' && (
        <ConfirmDialog
          title={`Switch to ${getTrack(pending.programme.trackId)?.shortName ?? 'this programme'}?`}
          confirmLabel="Switch"
          onCancel={() => setPending(null)}
          onConfirm={async () => { await switchToProgramme(pending.programme.id); finish(); }}
          message={
            <>
              <p>Cycle {pending.programme.cycle} becomes your active programme. Home and Programme will show its weeks, plan edits and progress.</p>
              <p>Nothing is deleted. You can switch back here at any time.</p>
              {unfinished && <p>Your unfinished Week {unfinished.weekNumber} session stays in History and can still be resumed from Home.</p>}
            </>
          }
        />
      )}
      {pending?.kind === 'start' && (
        <ConfirmDialog
          title={`Start ${pending.track.name}?`}
          confirmLabel={`Start ${pending.track.shortName}`}
          onCancel={() => setPending(null)}
          onConfirm={async () => { await startTrack(pending.track.id); finish(); }}
          message={
            <>
              <p>{pending.track.description}</p>
              <ul className="bullets">{pending.track.howItWorks.map((b) => <li key={b}>{b}</li>)}</ul>
              <p>Your current programme is paused, not deleted. Switch back here at any time.</p>
            </>
          }
        />
      )}
    </main>
  );
}
