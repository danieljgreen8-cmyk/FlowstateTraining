import { useEffect, useState } from 'react';
import { startOrResumeSession } from '../db/repository';
import { describeStorageError } from '../db/errors';
import { nextWeek, topSetKg, weekStatus, weeklyStreak } from '../domain/calculations';
import type { ProgrammeWeek } from '../domain/schema';
import { PHASES, VARIATION_LABEL, describeSets } from '../programme/defaultProgramme';
import { Banner } from '../components/ui';
import { IconChevron, IconPlay } from '../components/icons';
import { MedicalNote, SuggestionCard } from '../components/SuggestionCard';
import { completedChronological, formatDate, type AppData } from '../state/data';
import { href, navigate } from '../state/router';

export async function openWeekSession(week: ProgrammeWeek, onError: (msg: string) => void) {
  try {
    const session = await startOrResumeSession(week.id);
    navigate({ name: 'workout', sessionId: session.id });
  } catch (e) {
    onError(describeStorageError(e));
  }
}

export function variationBadge(v: ProgrammeWeek['variation']) {
  return <span className={`badge ${v === 'back_squat' ? 'back' : 'front'}`}>{VARIATION_LABEL[v]}</span>;
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function Dashboard({ data }: { data: AppData }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  const { weeks, sessions, suggestions, settings } = data;
  const programmeSessions = sessions.filter((s) => s.programmeId === data.programme?.id);
  const inProgress = sessions.find((s) => s.status === 'in_progress');
  const completed = completedChronological(sessions);
  const last = completed[completed.length - 1];
  const upcoming = nextWeek(weeks, programmeSessions);
  const doneCount = weeks.filter((w) => weekStatus(w, programmeSessions) === 'completed').length;
  const streak = weeklyStreak(completed.map((s) => s.completedAt!).filter(Boolean));
  const pending = suggestions.filter((s) => s.status === 'pending').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const nextSuggestion = upcoming
    ? suggestions
        .filter((s) => s.targetWeekNumber === upcoming.weekNumber && s.variation === upcoming.variation && s.status !== 'dismissed' && programmeSessions.some((p) => p.id === s.sourceSessionId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    : undefined;

  const lastBackupMs = settings.lastBackupAt ? Date.parse(settings.lastBackupAt) : 0;
  const unsavedSinceBackup = completed.filter((s) => Date.parse(s.updatedAt) > lastBackupMs).length;
  const backupDue = unsavedSinceBackup > 0 && (lastBackupMs === 0 ? completed.length >= 1 : Date.now() - lastBackupMs > 14 * 86_400_000 || unsavedSinceBackup >= 3);

  const start = async (week: ProgrammeWeek) => {
    setBusy(true);
    await openWeekSession(week, setError);
    setBusy(false);
  };

  return (
    <main className="screen">
      <header className="screen-header">
        <div>
          <span className="sub">{formatDate(new Date().toISOString(), { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <h1>Flowstate</h1>
        </div>
        {!online && <span className="badge warn">Offline</span>}
      </header>

      {error && <Banner tone="error">{error}</Banner>}

      {inProgress && (
        <a className="card accent" href={href({ name: 'workout', sessionId: inProgress.id })} style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="row between">
            <span className="badge live">In progress</span>
            <span className="faint small">Started {formatDate(inProgress.createdAt, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <div className="row between">
            <div>
              <h2>Resume Week {inProgress.weekNumber}</h2>
              <p className="muted small">{inProgress.title}</p>
            </div>
            <IconChevron width={24} height={24} />
          </div>
        </a>
      )}

      {upcoming ? (
        <section className="card">
          <div className="row between">
            <span className="eyebrow">{PHASES[upcoming.phase].name} · {PHASES[upcoming.phase].rpe}</span>
            {variationBadge(upcoming.variation)}
          </div>
          <div className="hero-week">
            <span className="big">Week {upcoming.weekNumber}</span>
            <span className="faint">of {weeks.length}</span>
          </div>
          <div>
            <h3>{upcoming.title}</h3>
            <p className="small muted" style={{ marginTop: 4 }}>
              {upcoming.template.primary.name}: {describeSets(upcoming.template.primary.sets)} · ~{upcoming.estimatedDurationMin} min
            </p>
          </div>
          <div className="progress-track" aria-label={`${doneCount} of ${weeks.length} weeks completed`}>
            {weeks.map((w) => {
              const st = weekStatus(w, programmeSessions);
              return <span key={w.id} className={st === 'completed' ? 'done' : st === 'in_progress' ? 'live' : ''} />;
            })}
          </div>
          <span className="small faint">{doneCount} of {weeks.length} weeks completed</span>
          {inProgress?.weekId === upcoming.id ? (
            <a className="btn primary lg block" href={href({ name: 'workout', sessionId: inProgress.id })}>Resume workout</a>
          ) : (
            <button type="button" className="btn primary lg block" disabled={busy} onClick={() => start(upcoming)}>
              <IconPlay width={18} height={18} /> Start workout
            </button>
          )}
          <a className="btn ghost sm" href={href({ name: 'week', weekId: upcoming.id })}>View session plan</a>
        </section>
      ) : (
        <section className="card accent">
          <span className="eyebrow">Programme complete</span>
          <h2>All {weeks.length} weeks done</h2>
          <p className="muted small">Review your progress, then start a new cycle from Settings when you are ready.</p>
          <a className="btn primary block" href={href({ name: 'progress' })}>Review progress</a>
        </section>
      )}

      {nextSuggestion && <SuggestionCard suggestion={nextSuggestion} />}

      <section className="grid-3">
        <div className="stat"><span className="v">{completed.length}</span><span className="l">Sessions</span></div>
        <div className="stat"><span className="v">{streak}</span><span className="l">Week streak</span></div>
        <div className="stat"><span className="v">{doneCount}/{weeks.length}</span><span className="l">Weeks</span></div>
      </section>

      {backupDue && (
        <Banner tone="warn">
          <strong>Back up your training data</strong>
          <span className="small">{lastBackupMs ? `${unsavedSinceBackup} session(s) since your last backup.` : 'You have not exported a backup yet.'} iOS can clear app data — keep a copy in Files or iCloud Drive.</span>
          <a className="btn sm" href={href({ name: 'settings' })}>Go to Backup</a>
        </Banner>
      )}

      {last && (
        <a className="card" href={href({ name: 'workout', sessionId: last.id })} style={{ textDecoration: 'none', color: 'inherit' }}>
          <div className="row between">
            <span className="eyebrow">Last workout</span>
            <span className="faint small">{formatDate(last.completedAt)}</span>
          </div>
          <div className="row between">
            <div className="stack" style={{ gap: 4 }}>
              <div className="row">{variationBadge(last.variation)} <strong>Week {last.weekNumber}</strong></div>
              <span className="small muted">
                Top set {topSetKg(last) ?? '—'} kg · Session RPE {last.review.sessionRpe ?? '—'} · Hip/groin {last.review.hipGroin ?? '—'}/10
              </span>
            </div>
            <IconChevron width={20} height={20} />
          </div>
        </a>
      )}

      {pending.filter((p) => p.id !== nextSuggestion?.id).map((p) => <SuggestionCard key={p.id} suggestion={p} />)}

      <MedicalNote />
    </main>
  );
}
