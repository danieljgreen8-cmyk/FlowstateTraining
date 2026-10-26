import { useEffect, useRef, useState, type ReactNode } from 'react';
import { db } from '../db/database';
import { completeSession, deleteSession, saveSession } from '../db/repository';
import { describeStorageError } from '../db/errors';
import { averageRpe, formatDuration, isPerformed, planAdherence, primaryExercise } from '../domain/calculations';
import { newId, nowIso } from '../domain/ids';
import type { ExerciseModification, ProgressionSuggestion, SessionExercise, SetRecord, WorkoutSession } from '../domain/schema';
import { formatNumber } from '../domain/validation';
import { PHASES, VARIATION_LABEL, formatRpe } from '../programme/defaultProgramme';
import { ACCESSORY } from '../programme/library';
import { exerciseFromTemplate } from '../programme/build';
import { IconBack, IconChevron, IconDown, IconMinus, IconPlus, IconSwap, IconTimer, IconTrash, IconUp } from '../components/icons';
import { SaveIndicator } from '../components/SaveIndicator';
import { MedicalNote, SuggestionCard } from '../components/SuggestionCard';
import { Banner, CheckButton, ConfirmDialog, Modal, NumberField, Rating } from '../components/ui';
import { formatDate, formatDateTime, type AppData } from '../state/data';
import { href, navigate } from '../state/router';
import { useAutosave } from '../state/useAutosave';
import { accessoryTemplate, move } from './Week';
import { variationBadge } from './Dashboard';

type SectionKey = 'A' | 'B' | 'C' | 'D' | 'E';

function modification(kind: ExerciseModification['kind'], exerciseName: string, detail = ''): ExerciseModification {
  return { id: newId(), at: nowIso(), kind, exerciseName: exerciseName.slice(0, 80), detail: detail.slice(0, 200) };
}

/* ───────────── Rest timer ───────────── */

interface RestState {
  endAt: number;
  durationSec: number;
  label: string;
}

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.55);
    setTimeout(() => void ctx.close(), 800);
  } catch {
    /* sound is optional */
  }
  navigator.vibrate?.(200);
}

function RestTimer({ rest, onChange, sound }: { rest: RestState; onChange: (r: RestState | null) => void; sound: boolean }) {
  const [now, setNow] = useState(Date.now());
  const beeped = useRef(false);
  useEffect(() => {
    beeped.current = false;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [rest.endAt]);
  const remaining = rest.endAt - now;
  useEffect(() => {
    if (remaining <= 0 && !beeped.current) {
      beeped.current = true;
      if (sound) beep();
    }
  }, [remaining, sound]);
  const over = remaining <= 0;
  const pct = Math.min(100, Math.max(0, 100 - (remaining / (rest.durationSec * 1000)) * 100));
  return (
    <div className={`rest-timer ${over ? 'over' : ''}`} role="timer" aria-live="off">
      <div className="stack" style={{ flex: 1, gap: 4, minWidth: 0 }}>
        <div className="row" style={{ gap: 10 }}>
          <span className="time">{over ? `+${formatDuration(-remaining)}` : formatDuration(remaining + 999)}</span>
          <span className="small faint" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{over ? 'Rest done — next set' : `Rest · ${rest.label}`}</span>
        </div>
        <div className="rest-progress"><div style={{ width: `${pct}%` }} /></div>
      </div>
      <button type="button" className="btn sm" onClick={() => onChange({ ...rest, endAt: rest.endAt + 30_000, durationSec: rest.durationSec + 30 })}>+30s</button>
      <button type="button" className="btn sm ghost" onClick={() => onChange(null)}>{over ? 'Close' : 'Skip'}</button>
    </div>
  );
}

/* ───────────── Section wrapper ───────────── */

function Section({ letter, title, meta, done, open, onToggle, children }: { letter: SectionKey; title: string; meta?: string; done: boolean; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <section className="card" id={`section-${letter}`}>
      <button type="button" className="section-head" aria-expanded={open} onClick={onToggle}>
        <span className={`section-letter ${done ? 'done' : ''}`}>{letter}</span>
        <h2 style={{ fontSize: 18 }}>{title}</h2>
        {meta && <span className="meta">{meta}</span>}
        <IconChevron className={`chev ${open ? 'open' : ''}`} />
      </button>
      {open && children}
    </section>
  );
}

/* ───────────── Set logging ───────────── */

function SetRow({ set, index, previousWeight, onChange, onComplete, onRemove }: {
  set: SetRecord;
  index: number;
  previousWeight: number | null;
  onChange: (s: SetRecord) => void;
  onComplete: () => void;
  onRemove?: () => void;
}) {
  const rpeTarget = formatRpe(set.targetRpeMin, set.targetRpeMax).replace(' @ RPE ', '');
  return (
    <div>
      {set.label && <div className="set-label">{set.label}</div>}
      <div className={`set-row ${set.completed ? 'completed' : ''}`}>
        <span className="idx">{index + 1}</span>
        <span className="plan" title="Planned">
          {set.plannedReps ?? '–'}<small>{rpeTarget ? `@${rpeTarget}` : set.addedInSession ? 'extra' : ''}</small>
        </span>
        <NumberField ariaLabel={`Set ${index + 1} weight kg`} limit="weightKg" value={set.weightKg} placeholder={previousWeight !== null ? formatNumber(previousWeight) : 'kg'} onChange={(v) => onChange({ ...set, weightKg: v })} showError={false} />
        <NumberField ariaLabel={`Set ${index + 1} reps`} limit="reps" value={set.actualReps} placeholder={set.plannedReps !== null ? String(set.plannedReps) : 'reps'} onChange={(v) => onChange({ ...set, actualReps: v })} showError={false} />
        <NumberField ariaLabel={`Set ${index + 1} RPE`} limit="rpe" value={set.rpe} placeholder="RPE" onChange={(v) => onChange({ ...set, rpe: v })} showError={false} />
        <CheckButton
          checked={set.completed}
          label={`Set ${index + 1} complete`}
          onChange={(checked) => {
            if (checked) {
              onChange({
                ...set,
                completed: true,
                completedAt: nowIso(),
                actualReps: set.actualReps ?? set.plannedReps,
                weightKg: set.weightKg ?? previousWeight,
              });
              onComplete();
            } else {
              onChange({ ...set, completed: false, completedAt: null });
            }
          }}
        />
      </div>
      {onRemove && !set.completed && (
        <button type="button" className="btn ghost sm" style={{ padding: 0, minHeight: 28, fontSize: 12 }} onClick={onRemove}>Remove extra set</button>
      )}
    </div>
  );
}

function ExerciseCard({ exercise, onChange, onSetComplete, onModification, reference, headerActions }: {
  exercise: SessionExercise;
  onChange: (e: SessionExercise) => void;
  onSetComplete: (restSec: number | null, label: string) => void;
  onModification: (m: ExerciseModification) => void;
  reference?: ReactNode;
  headerActions?: ReactNode;
}) {
  const [showCues, setShowCues] = useState(false);
  const done = exercise.sets.filter((s) => s.completed).length;
  const missingRpe = exercise.role === 'primary' && exercise.sets.some((s) => s.completed && s.rpe === null);
  const missingWeight = exercise.role === 'primary' && exercise.sets.some((s) => s.completed && s.weightKg === null);

  const setSet = (i: number, s: SetRecord) => onChange({ ...exercise, sets: exercise.sets.map((x, j) => (j === i ? s : x)) });

  return (
    <div className="stack">
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <div className="stack" style={{ gap: 2, minWidth: 0 }}>
          <h3>{exercise.name}</h3>
          <span className="small muted">
            {exercise.prescription}
            {exercise.restSec ? ` · rest ${exercise.restSec >= 120 ? `${Math.round((exercise.restSec / 60) * 2) / 2} min` : `${exercise.restSec}s`}` : ''}
          </span>
        </div>
        <span className="badge num">{done}/{exercise.sets.length}</span>
      </div>
      {headerActions}
      {exercise.guidance && <p className="small muted">{exercise.guidance}</p>}
      {reference}
      {exercise.cues.length > 0 && (
        <>
          <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start', padding: 0 }} onClick={() => setShowCues((v) => !v)}>
            {showCues ? 'Hide cues' : `Show ${exercise.cues.length} coaching cues`}
          </button>
          {showCues && <ul className="cues">{exercise.cues.map((c, i) => <li key={i}>{c}</li>)}</ul>}
        </>
      )}
      <div className="set-table">
        <div className="set-head"><span>#</span><span>Plan</span><span>kg</span><span>Reps</span><span>RPE</span><span /></div>
        {exercise.sets.map((s, i) => {
          const prevWeight = [...exercise.sets.slice(0, i)].reverse().find((x) => x.weightKg !== null)?.weightKg ?? null;
          return (
            <SetRow
              key={s.id}
              set={s}
              index={i}
              previousWeight={prevWeight}
              onChange={(next) => setSet(i, next)}
              onComplete={() => onSetComplete(exercise.restSec, exercise.name)}
              onRemove={s.addedInSession ? () => {
                onChange({ ...exercise, sets: exercise.sets.filter((x) => x.id !== s.id) });
                onModification(modification('set_removed', exercise.name, `Removed extra set ${i + 1}`));
              } : undefined}
            />
          );
        })}
      </div>
      {(missingRpe || missingWeight) && (
        <p className="field-error">{missingWeight ? 'Enter the weight for completed sets. ' : ''}{missingRpe ? 'Log RPE on each set — progression depends on it.' : ''}</p>
      )}
      <div className="row">
        <button
          type="button"
          className="btn sm"
          disabled={exercise.sets.length >= 20}
          onClick={() => {
            const last = exercise.sets[exercise.sets.length - 1];
            const extra: SetRecord = {
              id: newId(),
              plannedReps: last?.plannedReps ?? null,
              targetRpeMin: last?.targetRpeMin ?? null,
              targetRpeMax: last?.targetRpeMax ?? null,
              label: '',
              actualReps: null,
              weightKg: null,
              rpe: null,
              completed: false,
              completedAt: null,
              addedInSession: true,
            };
            onChange({ ...exercise, sets: [...exercise.sets, extra] });
            onModification(modification('set_added', exercise.name, `Added set ${exercise.sets.length + 1}`));
          }}
        >
          <IconPlus width={16} /> Add set
        </button>
        {exercise.sets.length > 0 && !exercise.sets[exercise.sets.length - 1]!.completed && !exercise.sets[exercise.sets.length - 1]!.addedInSession && (
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => {
              const last = exercise.sets[exercise.sets.length - 1]!;
              onChange({ ...exercise, sets: exercise.sets.slice(0, -1) });
              onModification(modification('set_removed', exercise.name, `Removed planned set ${exercise.sets.length}${last.plannedReps ? ` (${last.plannedReps} reps)` : ''}`));
            }}
          >
            <IconMinus width={16} /> Remove last set
          </button>
        )}
      </div>
      <div className="field">
        <label htmlFor={`notes-${exercise.id}`}>Notes</label>
        <textarea id={`notes-${exercise.id}`} className="textarea" style={{ minHeight: 56 }} maxLength={1000} value={exercise.notes} placeholder="Bar speed, foot pressure, left/right differences…" onChange={(e) => onChange({ ...exercise, notes: e.target.value })} />
      </div>
    </div>
  );
}

function describeSetsLogged(ex: SessionExercise | undefined): string {
  const done = ex?.sets.filter(isPerformed) ?? [];
  if (!done.length) return 'no sets logged';
  return done.map((s) => `${formatNumber(s.weightKg)}×${s.actualReps}${s.rpe !== null ? ` @${s.rpe}` : ''}`).join(', ');
}

/* ───────────── Screen ───────────── */

export function WorkoutScreen({ data, sessionId }: { data: AppData; sessionId: string }) {
  const { value: session, reset, update, status, flush, retry } = useAutosave<WorkoutSession>(async (s) => {
    await saveSession(s);
  });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<SectionKey, boolean> | null>(null);
  const [rest, setRest] = useState<RestState | null>(null);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [finished, setFinished] = useState<ProgressionSuggestion | null>(null);
  const [replacing, setReplacing] = useState<SessionExercise | null>(null);
  const [removing, setRemoving] = useState<SessionExercise | null>(null);
  const [addingCustom, setAddingCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [now, setNow] = useState(Date.now());
  const amended = useRef(false);

  useEffect(() => {
    let cancelled = false;
    db.sessions
      .get(sessionId)
      .then((s) => {
        if (cancelled) return;
        if (!s) {
          setLoadError('This session no longer exists.');
          return;
        }
        reset(s);
        // Open the first section that still needs attention.
        const first: SectionKey = s.status === 'completed' ? 'E' : sectionDone(s, 'A') ? (sectionDone(s, 'B') ? (sectionDone(s, 'C') ? (sectionDone(s, 'D') ? 'E' : 'D') : 'C') : 'B') : 'A';
        setOpen({ A: first === 'A', B: first === 'B', C: first === 'C', D: first === 'D', E: first === 'E' });
      })
      .catch((e) => !cancelled && setLoadError(describeStorageError(e)));
    return () => {
      cancelled = true;
    };
  }, [sessionId, reset]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (loadError) {
    return (
      <main className="screen no-tabs">
        <a className="btn ghost sm" href={href({ name: 'dashboard' })} style={{ alignSelf: 'flex-start' }}><IconBack width={18} /> Home</a>
        <Banner tone="error">{loadError}</Banner>
      </main>
    );
  }
  if (!session || !open) return <main className="screen no-tabs"><p className="faint">Loading session…</p></main>;

  /** Apply a change; edits to a completed session are logged as an amendment (once per visit). */
  const mutate = (fn: (s: WorkoutSession) => WorkoutSession) =>
    update((prev) => {
      let next = fn(prev);
      if (next.status === 'completed' && !amended.current) {
        amended.current = true;
        next = { ...next, amendedAt: [...next.amendedAt, nowIso()] };
      }
      return next;
    });
  const setExercise = (ex: SessionExercise) => mutate((s) => ({ ...s, exercises: s.exercises.map((e) => (e.id === ex.id ? ex : e)) }));
  const addMod = (m: ExerciseModification) => mutate((s) => ({ ...s, modifications: [...s.modifications, m] }));
  const toggle = (k: SectionKey) => setOpen((o) => (o ? { ...o, [k]: !o[k] } : o));

  const primary = primaryExercise(session);
  const accessories = session.exercises.filter((e) => e.role === 'accessory');
  const isCompleted = session.status === 'completed';
  const elapsedMs = now - Date.parse(session.createdAt);
  const r = session.readiness;
  const rv = session.review;

  const previousSame = data.sessions
    .filter((s) => s.variation === session.variation && s.status === 'completed' && s.id !== session.id && (s.completedAt ?? '') < (session.completedAt ?? session.createdAt))
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))[0];
  const suggestion =
    data.suggestions.find((s) => s.id === session.appliedSuggestionId) ??
    data.suggestions
      .filter((s) => previousSame && s.sourceSessionId === previousSame.id && s.targetWeekNumber === session.weekNumber)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const ownSuggestion = data.suggestions.filter((s) => s.sourceSessionId === session.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  const startRest = (restSec: number | null, label: string) => {
    if (!restSec || isCompleted) return;
    setRest({ endAt: Date.now() + restSec * 1000, durationSec: restSec, label });
  };

  const finish = async () => {
    try {
      await flush();
      const latest = await db.sessions.get(session.id);
      const { session: done, suggestion: sug } = await completeSession(latest ?? session);
      amended.current = false;
      reset(done);
      setRest(null);
      setConfirmFinish(false);
      setFinished(sug);
      window.scrollTo(0, 0);
    } catch (e) {
      // Shown inside the confirm dialog, which stays open so the user can retry.
      throw new Error(describeStorageError(e));
    }
  };

  const addAccessory = (key: string, name?: string) => {
    const template = accessoryTemplate(key);
    const ex = exerciseFromTemplate(name ? { ...template, name } : template);
    mutate((s) => ({ ...s, exercises: [...s.exercises, ex], modifications: [...s.modifications, modification('added', ex.name)] }));
  };

  const adherence = planAdherence(primary);
  const warmDone = session.warmup.filter((w) => w.done).length;

  return (
    <main className="screen no-tabs" style={{ paddingBottom: rest ? 'calc(var(--safe-bottom) + 120px)' : undefined }}>
      <div className="workout-bar">
        <div className="row between">
          <button
            type="button"
            className="icon-btn plain"
            aria-label="Back to dashboard"
            onClick={async () => {
              await flush().catch(() => undefined);
              navigate({ name: 'dashboard' });
            }}
          >
            <IconBack />
          </button>
          <div className="stack" style={{ gap: 0, alignItems: 'center', flex: 1, minWidth: 0 }}>
            <strong className="small" style={{ whiteSpace: 'nowrap' }}>Week {session.weekNumber} · {VARIATION_LABEL[session.variation]}</strong>
            <span className="xsmall faint num">
              {isCompleted ? `Completed ${formatDate(session.completedAt)}` : <><IconTimer width={12} height={12} style={{ verticalAlign: '-2px' }} /> {formatDuration(elapsedMs)}</>}
            </span>
          </div>
          <button type="button" className="icon-btn plain" aria-label="Delete session" onClick={() => setConfirmDelete(true)}><IconTrash /></button>
        </div>
        <div className="row between">
          <SaveIndicator status={status} onRetry={retry} />
          {!isCompleted && <button type="button" className="btn sm" onClick={() => setRest({ endAt: Date.now() + (primary?.restSec ?? 120) * 1000, durationSec: primary?.restSec ?? 120, label: 'manual' })}><IconTimer width={16} /> Rest</button>}
        </div>
      </div>

      {status.state === 'error' && (
        <Banner tone="error">
          <strong>Changes not saved yet</strong>
          <span className="small">{status.error} Your entries stay on screen and will be retried automatically.</span>
        </Banner>
      )}

      <div className="stack" style={{ gap: 4 }}>
        <div className="row wrap">{variationBadge(session.variation)}<span className="badge">{PHASES[session.phase].name}</span>{isCompleted ? <span className="badge done">Completed</span> : <span className="badge live">In progress</span>}</div>
        <h1 style={{ fontSize: 24 }}>{session.title}</h1>
      </div>

      {isCompleted && (
        <Banner tone="good">
          <strong>Completed {formatDateTime(session.completedAt)}</strong>
          <span className="small">You can still correct anything — edits save automatically and are recorded as amendments{session.amendedAt.length ? ` (${session.amendedAt.length} so far, last ${formatDateTime(session.amendedAt[session.amendedAt.length - 1])})` : ''}.</span>
        </Banner>
      )}

      {finished && (
        <Modal title="Session completed" onClose={() => setFinished(null)}>
          <p className="muted small">Saved. Here is the suggestion for your next {VARIATION_LABEL[session.variation].toLowerCase()} session — accept, modify or dismiss it.</p>
          <SuggestionCard suggestion={data.suggestions.find((s) => s.id === finished.id) ?? finished} />
          <MedicalNote />
          <button type="button" className="btn primary block" onClick={() => { setFinished(null); navigate({ name: 'dashboard' }); }}>Back to dashboard</button>
        </Modal>
      )}

      {/* A — Readiness */}
      <Section letter="A" title="Readiness check" meta="2–3 min" done={sectionDone(session, 'A')} open={open.A} onToggle={() => toggle('A')}>
        <Rating label="General readiness" min={1} max={5} value={r.readiness} lowLabel="Poor" highLabel="Great" onChange={(v) => mutate((s) => ({ ...s, readiness: { ...s.readiness, readiness: v } }))} />
        <Rating label="Sleep / recovery" min={1} max={5} value={r.sleep} lowLabel="Poor" highLabel="Great" onChange={(v) => mutate((s) => ({ ...s, readiness: { ...s.readiness, sleep: v } }))} />
        <Rating label="Left hip/groin discomfort" min={0} max={10} value={r.hipGroin} lowLabel="None" highLabel="Severe" onChange={(v) => mutate((s) => ({ ...s, readiness: { ...s.readiness, hipGroin: v } }))} />
        <Rating label="Ankle stiffness" min={0} max={10} value={r.ankleStiffness} lowLabel="Free" highLabel="Very stiff" onChange={(v) => mutate((s) => ({ ...s, readiness: { ...s.readiness, ankleStiffness: v } }))} />
        <Rating label="Confidence under the bar" min={1} max={5} value={r.confidence} lowLabel="Low" highLabel="High" onChange={(v) => mutate((s) => ({ ...s, readiness: { ...s.readiness, confidence: v } }))} />
        <div className="grid-2">
          <NumberField label="Knee-to-wall L (cm)" limit="kneeToWallCm" value={r.kneeToWallLeftCm} placeholder="optional" onChange={(v) => mutate((s) => ({ ...s, readiness: { ...s.readiness, kneeToWallLeftCm: v } }))} />
          <NumberField label="Knee-to-wall R (cm)" limit="kneeToWallCm" value={r.kneeToWallRightCm} placeholder="optional" onChange={(v) => mutate((s) => ({ ...s, readiness: { ...s.readiness, kneeToWallRightCm: v } }))} />
        </div>
        <div className="field">
          <label htmlFor="readiness-notes">Notes (optional)</label>
          <textarea id="readiness-notes" className="textarea" maxLength={2000} value={r.notes} onChange={(e) => mutate((s) => ({ ...s, readiness: { ...s.readiness, notes: e.target.value } }))} />
        </div>
        {r.hipGroin !== null && r.hipGroin >= 4 && (
          <Banner tone="warn">
            <strong>Hip/groin {r.hipGroin}/10 before training</strong>
            <span className="small">Consider a lighter session, avoiding anything that provokes it, or resting today. If it is persisting or worsening, see a sports physiotherapist.</span>
          </Banner>
        )}
        {((r.readiness !== null && r.readiness <= 2) || (r.sleep !== null && r.sleep <= 2)) && (
          <Banner tone="info"><span className="small">Low readiness today: keep loads at the bottom of the RPE range and treat it as a technique session.</span></Banner>
        )}
      </Section>

      {/* B — Warm-up */}
      <Section letter="B" title="Mobility & warm-up" meta={`${warmDone}/${session.warmup.length}`} done={sectionDone(session, 'B')} open={open.B} onToggle={() => toggle('B')}>
        <p className="small faint">Ankle range is one possible factor in the left shift — note what you feel rather than assuming the cause.</p>
        <div>
          {session.warmup.map((w) => (
            <div key={w.id} className={`checklist-item ${w.done ? 'done' : ''}`}>
              <CheckButton checked={w.done} label={w.name} onChange={(v) => mutate((s) => ({ ...s, warmup: s.warmup.map((x) => (x.id === w.id ? { ...x, done: v } : x)) }))} />
              <div className="body">
                <div className="title" style={{ fontWeight: 600 }}>{w.name}</div>
                <div className="small muted">{w.prescription}{w.focus ? ` · ${w.focus}` : ''}</div>
                {w.notes && <div className="xsmall faint" style={{ marginTop: 2 }}>{w.notes}</div>}
              </div>
            </div>
          ))}
        </div>
        <p className="xsmall faint">Edit the warm-up list for future sessions from Programme → week → Edit plan.</p>
      </Section>

      {/* C — Primary */}
      <Section letter="C" title="Primary squat" meta={`${adherence.completedSets}/${adherence.plannedSets} sets`} done={sectionDone(session, 'C')} open={open.C} onToggle={() => toggle('C')}>
        {suggestion && !isCompleted && <SuggestionCard suggestion={suggestion} />}
        {primary && (
          <ExerciseCard
            exercise={primary}
            onChange={setExercise}
            onSetComplete={startRest}
            onModification={addMod}
            reference={
              previousSame ? (
                <div className="reference">
                  <strong>Last {VARIATION_LABEL[session.variation].toLowerCase()} (Week {previousSame.weekNumber}, {formatDate(previousSame.completedAt)}):</strong>{' '}
                  {describeSetsLogged(primaryExercise(previousSame))}
                  {averageRpe(primaryExercise(previousSame)?.sets ?? []) !== null ? ` · avg RPE ${averageRpe(primaryExercise(previousSame)?.sets ?? [])}` : ''}
                </div>
              ) : (
                <div className="reference">First {VARIATION_LABEL[session.variation].toLowerCase()} session — choose weights by feel to hit the target RPE. Grey values are the plan; your entries appear in white.</div>
              )
            }
          />
        )}
      </Section>

      {/* D — Accessories */}
      <Section letter="D" title="Accessories" meta="15–20 min" done={sectionDone(session, 'D')} open={open.D} onToggle={() => toggle('D')}>
        {accessories.length === 0 && <p className="small faint">No accessories in this session.</p>}
        {accessories.map((ex, i) => (
          <div key={ex.id} style={{ borderTop: i ? '1px solid var(--border)' : 0, paddingTop: i ? 14 : 0 }}>
            <ExerciseCard
              exercise={ex}
              onChange={setExercise}
              onSetComplete={startRest}
              onModification={addMod}
              headerActions={
                <div className="row" style={{ gap: 6 }}>
                  <button type="button" className="icon-btn" aria-label={`Move ${ex.name} up`} disabled={i === 0} onClick={() => {
                    mutate((s) => {
                      const acc = s.exercises.filter((e) => e.role === 'accessory');
                      return { ...s, exercises: [...s.exercises.filter((e) => e.role === 'primary'), ...move(acc, i, -1)], modifications: [...s.modifications, modification('reordered', ex.name, 'Moved up')] };
                    });
                  }}><IconUp /></button>
                  <button type="button" className="icon-btn" aria-label={`Move ${ex.name} down`} disabled={i === accessories.length - 1} onClick={() => {
                    mutate((s) => {
                      const acc = s.exercises.filter((e) => e.role === 'accessory');
                      return { ...s, exercises: [...s.exercises.filter((e) => e.role === 'primary'), ...move(acc, i, 1)], modifications: [...s.modifications, modification('reordered', ex.name, 'Moved down')] };
                    });
                  }}><IconDown /></button>
                  <button type="button" className="btn sm" onClick={() => setReplacing(ex)}><IconSwap width={16} /> Replace</button>
                  <button type="button" className="icon-btn" aria-label={`Remove ${ex.name}`} onClick={() => setRemoving(ex)}><IconTrash /></button>
                </div>
              }
            />
          </div>
        ))}
        {accessories.length < 8 && (
          <select
            className="select"
            aria-label="Add accessory"
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              if (e.target.value === '__custom') {
                setCustomName('');
                setAddingCustom(true);
                return;
              }
              addAccessory(e.target.value);
            }}
          >
            <option value="">+ Add accessory…</option>
            {Object.values(ACCESSORY).map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
            <option value="__custom">Custom exercise</option>
          </select>
        )}
        {session.modifications.length > 0 && (
          <details>
            <summary className="small faint" style={{ minHeight: 32 }}>Changes from plan ({session.modifications.length})</summary>
            <ul className="bullets" style={{ marginTop: 6 }}>
              {session.modifications.map((m) => <li key={m.id}>{m.kind.replace('_', ' ')}: {m.exerciseName}{m.detail ? ` — ${m.detail}` : ''}</li>)}
            </ul>
          </details>
        )}
      </Section>

      {/* E — Review */}
      <Section letter="E" title="Session review" meta="3–5 min" done={sectionDone(session, 'E')} open={open.E} onToggle={() => toggle('E')}>
        <div className="stack">
          <NumberField label="Session duration (min)" limit="durationMin" value={rv.durationMin} onChange={(v) => mutate((s) => ({ ...s, review: { ...s.review, durationMin: v } }))} />
          {!isCompleted && elapsedMs > 60_000 && elapsedMs < 5 * 3600_000 && (
            <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => mutate((s) => ({ ...s, review: { ...s.review, durationMin: Math.max(1, Math.round(elapsedMs / 60_000)) } }))}>
              Use timer ({Math.round(elapsedMs / 60_000)} min)
            </button>
          )}
        </div>
        <Rating label="Overall session RPE" min={1} max={10} value={rv.sessionRpe === null ? null : Math.round(rv.sessionRpe)} onChange={(v) => mutate((s) => ({ ...s, review: { ...s.review, sessionRpe: v } }))} />
        <Rating label="Hip/groin discomfort after" min={0} max={10} value={rv.hipGroin} lowLabel="None" highLabel="Severe" hint={r.hipGroin !== null ? `Before: ${r.hipGroin}/10` : undefined} onChange={(v) => mutate((s) => ({ ...s, review: { ...s.review, hipGroin: v } }))} />
        <Rating label="Ankle stiffness after" min={0} max={10} value={rv.ankleStiffness} lowLabel="Free" highLabel="Very stiff" hint={r.ankleStiffness !== null ? `Before: ${r.ankleStiffness}/10` : undefined} onChange={(v) => mutate((s) => ({ ...s, review: { ...s.review, ankleStiffness: v } }))} />
        <Rating label="Squat confidence after" min={1} max={5} value={rv.confidence} lowLabel="Low" highLabel="High" hint={r.confidence !== null ? `Before: ${r.confidence}/5` : undefined} onChange={(v) => mutate((s) => ({ ...s, review: { ...s.review, confidence: v } }))} />
        <Rating label="Technique / position quality" min={1} max={5} value={rv.technique} lowLabel="Broke down" highLabel="Excellent" onChange={(v) => mutate((s) => ({ ...s, review: { ...s.review, technique: v } }))} />
        <div className="field">
          <span className="field-label">Weight shift to the left noticed?</span>
          <div className="chip-row">
            {(['none', 'slight', 'marked'] as const).map((w) => (
              <button key={w} type="button" className="chip" aria-pressed={rv.weightShift === w} onClick={() => mutate((s) => ({ ...s, review: { ...s.review, weightShift: s.review.weightShift === w ? null : w } }))}>
                {w[0]!.toUpperCase() + w.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <label className="row between" style={{ minHeight: 48 }}>
          <span className="small">Unusual fatigue today (e.g. heavy CrossFit week)</span>
          <input type="checkbox" checked={rv.unusualFatigue} onChange={(e) => mutate((s) => ({ ...s, review: { ...s.review, unusualFatigue: e.target.checked } }))} className="switch" />
        </label>
        <div className="field">
          <label htmlFor="review-notes">Session notes</label>
          <textarea id="review-notes" className="textarea" maxLength={4000} value={rv.notes} onChange={(e) => mutate((s) => ({ ...s, review: { ...s.review, notes: e.target.value } }))} placeholder="What felt good, what to change next time…" />
        </div>
        {rv.hipGroin !== null && rv.hipGroin >= 4 && (
          <Banner tone="warn"><span className="small">Hip/groin {rv.hipGroin}/10 after training. If it worsens, persists or affects normal movement, stop or modify the aggravating exercise and see a sports physiotherapist.</span></Banner>
        )}
      </Section>

      {ownSuggestion && isCompleted && !finished && <SuggestionCard suggestion={ownSuggestion} />}

      {!isCompleted && (
        <button type="button" className="btn primary lg block" onClick={() => setConfirmFinish(true)}>Finish workout</button>
      )}
      <MedicalNote />

      {confirmFinish && (
        <ConfirmDialog
          title="Mark session as completed?"
          confirmLabel="Mark completed"
          onCancel={() => setConfirmFinish(false)}
          onConfirm={finish}
          message={<FinishSummary session={session} />}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          title="Delete this session?"
          danger
          typeToConfirm="DELETE"
          confirmLabel="Delete session"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await deleteSession(session.id);
            navigate({ name: 'dashboard' }, { replace: true });
          }}
          message={<p>All sets, ratings and notes for Week {session.weekNumber} will be permanently deleted. Other sessions are not affected. Consider exporting a backup first.</p>}
        />
      )}
      {replacing && (
        <ReplaceExercise
          exercise={replacing}
          onCancel={() => setReplacing(null)}
          onReplace={(name, cues) => {
            const original = replacing;
            mutate((s) => ({
              ...s,
              exercises: s.exercises.map((e) => (e.id === original.id ? { ...e, name, cues, templateExerciseId: null, sets: e.sets.map((x) => ({ ...x, actualReps: null, weightKg: null, rpe: null, completed: false, completedAt: null })) } : e)),
              modifications: [...s.modifications, modification('replaced', original.name, `Replaced with ${name}`)],
            }));
            setReplacing(null);
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.name}?`}
          confirmLabel="Remove"
          danger
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const ex = removing;
            mutate((s) => ({ ...s, exercises: s.exercises.filter((e) => e.id !== ex.id), modifications: [...s.modifications, modification('removed', ex.name, `${ex.sets.filter((x) => x.completed).length} set(s) had been logged`)] }));
            setRemoving(null);
          }}
          message={<p>This removes it from this session only (the programme template is unchanged). The removal is recorded in the session's change log.</p>}
        />
      )}
      {addingCustom && (
        <Modal title="Add custom exercise" onClose={() => setAddingCustom(false)}>
          <input className="input" aria-label="Exercise name" maxLength={80} placeholder="Exercise name" value={customName} onChange={(e) => setCustomName(e.target.value)} />
          <p className="small faint">Starts with 3 × 8 @ RPE 6–7 — add or remove sets as needed.</p>
          <div className="grid-2">
            <button type="button" className="btn" onClick={() => setAddingCustom(false)}>Cancel</button>
            <button type="button" className="btn primary" disabled={!customName.trim()} onClick={() => { addAccessory('__custom', customName.trim()); setAddingCustom(false); }}>Add</button>
          </div>
        </Modal>
      )}
      {rest && <RestTimer rest={rest} onChange={setRest} sound={data.settings.restTimerSound} />}
    </main>
  );
}

function FinishSummary({ session }: { session: WorkoutSession }) {
  const a = planAdherence(primaryExercise(session));
  const missing: string[] = [];
  const rv = session.review;
  if (rv.sessionRpe === null) missing.push('session RPE');
  if (rv.hipGroin === null) missing.push('hip/groin after');
  if (rv.confidence === null) missing.push('confidence after');
  if (rv.technique === null) missing.push('technique');
  const noRpe = primaryExercise(session)?.sets.filter((s) => s.completed && s.rpe === null).length ?? 0;
  return (
    <>
      <p>Primary squat: {a.completedSets}/{a.plannedSets} planned sets completed ({a.completedReps}/{a.plannedReps} reps).</p>
      {noRpe > 0 && <p style={{ color: 'var(--warn)' }}>{noRpe} completed set(s) have no RPE.</p>}
      {missing.length > 0 && <p style={{ color: 'var(--warn)' }}>Not yet recorded: {missing.join(', ')}. The suggestion will be more cautious without them.</p>}
      <p className="small">You can still edit the session after completing it.</p>
    </>
  );
}

function ReplaceExercise({ exercise, onCancel, onReplace }: { exercise: SessionExercise; onCancel: () => void; onReplace: (name: string, cues: string[]) => void }) {
  const [key, setKey] = useState('');
  const [custom, setCustom] = useState('');
  const spec = Object.values(ACCESSORY).find((a) => a.key === key);
  const name = key === '__custom' ? custom.trim() : spec?.name ?? '';
  return (
    <Modal title={`Replace ${exercise.name}`} onClose={onCancel}>
      <p className="small muted">Keeps the planned sets and reps; any values logged for this exercise are cleared. Recorded in the change log.</p>
      <select className="select" aria-label="Replacement exercise" value={key} onChange={(e) => setKey(e.target.value)}>
        <option value="">Choose…</option>
        {Object.values(ACCESSORY).filter((a) => a.name !== exercise.name).map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
        <option value="__custom">Custom…</option>
      </select>
      {key === '__custom' && <input className="input" aria-label="Custom exercise name" maxLength={80} placeholder="Exercise name" value={custom} onChange={(e) => setCustom(e.target.value)} />}
      <div className="grid-2">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button type="button" className="btn primary" disabled={!name} onClick={() => onReplace(name, spec ? [...spec.cues] : [])}>Replace</button>
      </div>
    </Modal>
  );
}

export function sectionDone(s: WorkoutSession, k: SectionKey): boolean {
  switch (k) {
    case 'A': {
      const r = s.readiness;
      return [r.readiness, r.sleep, r.hipGroin, r.ankleStiffness, r.confidence].every((v) => v !== null);
    }
    case 'B':
      return s.warmup.length > 0 && s.warmup.every((w) => w.done);
    case 'C': {
      const p = primaryExercise(s);
      return !!p && p.sets.length > 0 && p.sets.every((x) => x.completed);
    }
    case 'D': {
      const acc = s.exercises.filter((e) => e.role === 'accessory');
      return acc.every((e) => e.sets.every((x) => x.completed));
    }
    case 'E':
      return s.review.sessionRpe !== null && s.review.hipGroin !== null && s.review.confidence !== null;
  }
}
