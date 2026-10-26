import { useEffect, useState } from 'react';
import { saveWeek } from '../db/repository';
import { weekStatus } from '../domain/calculations';
import { newId } from '../domain/ids';
import type { ChecklistTemplate, ExerciseTemplate, PlannedSet, ProgrammeWeek } from '../domain/schema';
import { validateRpeRange } from '../domain/validation';
import { PHASES, describeSets, formatRpe } from '../programme/defaultProgramme';
import { ACCESSORY, WARMUP, type ChecklistSpec, type ExerciseSpec } from '../programme/library';
import { IconBack, IconDown, IconEdit, IconPlus, IconTrash, IconUp } from '../components/icons';
import { SaveIndicator } from '../components/SaveIndicator';
import { Banner, NumberField } from '../components/ui';
import type { AppData } from '../state/data';
import { href } from '../state/router';
import { useAutosave } from '../state/useAutosave';
import { openWeekSession, variationBadge } from './Dashboard';
import { STATUS_BADGE } from './Programme';

const WARMUP_LIST: ChecklistSpec[] = Object.values(WARMUP);
const ACCESSORY_LIST: ExerciseSpec[] = Object.values(ACCESSORY);

export function move<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

export function WeekScreen({ data, weekId }: { data: AppData; weekId: string }) {
  const week = data.weeks.find((w) => w.id === weekId);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!week) {
    return (
      <main className="screen">
        <a className="btn ghost sm" href={href({ name: 'programme' })} style={{ alignSelf: 'flex-start' }}><IconBack width={18} /> Programme</a>
        <Banner tone="warn">This week is not part of the active programme.</Banner>
      </main>
    );
  }
  const sessions = data.sessions.filter((s) => s.weekId === week.id);
  const status = weekStatus(week, sessions);
  const session = sessions.find((s) => s.status === 'in_progress') ?? sessions.find((s) => s.status === 'completed');
  const phase = PHASES[week.phase];

  return (
    <main className="screen">
      <header className="screen-header">
        <a className="icon-btn plain" href={href({ name: 'programme' })} aria-label="Back to programme"><IconBack /></a>
        <button type="button" className={`btn sm ${editing ? 'primary' : ''}`} onClick={() => setEditing((v) => !v)}>
          {editing ? 'Done' : <><IconEdit width={16} /> Edit plan</>}
        </button>
      </header>
      <div className="stack">
        <div className="row wrap">
          {variationBadge(week.variation)}
          <span className="badge">{phase.name} · {phase.rpe}</span>
          {status !== 'upcoming' && <span className={`badge ${STATUS_BADGE[status].cls}`}>{STATUS_BADGE[status].text}</span>}
        </div>
        <h1>Week {week.weekNumber}: {week.title}</h1>
        <p className="muted small">~{week.estimatedDurationMin} min</p>
      </div>

      {error && <Banner tone="error">{error}</Banner>}

      {!editing && (
        <button
          type="button"
          className="btn primary lg block"
          onClick={() => openWeekSession(week, setError)}
        >
          {status === 'completed' ? 'Open logged session' : status === 'in_progress' ? 'Resume workout' : 'Start this workout'}
        </button>
      )}
      {session && status === 'completed' && !editing && (
        <p className="small faint">This week has a completed session. Opening it lets you review or amend what you logged.</p>
      )}

      {editing ? <WeekEditor week={week} hasSession={!!session} /> : <WeekPlan week={week} />}
    </main>
  );
}

function WeekPlan({ week }: { week: ProgrammeWeek }) {
  const t = week.template;
  return (
    <>
      <section className="card">
        <span className="eyebrow">Objective</span>
        <p className="muted">{week.objective}</p>
      </section>
      <section className="card">
        <span className="eyebrow">A · Readiness check — 2–3 min</span>
        <p className="small muted">Readiness, sleep, hip/groin, ankle stiffness and confidence before you start.</p>
      </section>
      <section className="card">
        <span className="eyebrow">B · Mobility & warm-up — 10–15 min</span>
        <ul className="list">
          {t.warmup.map((w) => (
            <li key={w.id} className="stack" style={{ gap: 2 }}>
              <strong className="small">{w.name}</strong>
              <span className="small muted">{w.prescription}{w.focus ? ` · ${w.focus}` : ''}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <span className="eyebrow">C · Primary squat — 20–30 min</span>
        <h3>{t.primary.name}</h3>
        <table className="data-table">
          <thead><tr><th>Set</th><th>Reps</th><th>Target RPE</th><th>Rest</th></tr></thead>
          <tbody>
            {t.primary.sets.map((s, i) => (
              <tr key={s.id}>
                <td>{i + 1}{s.label ? ` · ${s.label}` : ''}</td>
                <td>{s.reps ?? '—'}</td>
                <td>{formatRpe(s.targetRpeMin, s.targetRpeMax).replace(' @ RPE ', '') || '—'}</td>
                <td>{t.primary.restSec ? `${Math.round(t.primary.restSec / 60 * 2) / 2} min` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {t.primary.guidance && <p className="small muted">{t.primary.guidance}</p>}
        <ul className="cues">{t.primary.cues.map((c, i) => <li key={i}>{c}</li>)}</ul>
      </section>
      <section className="card">
        <span className="eyebrow">D · Accessories — 15–20 min</span>
        <ul className="list">
          {t.accessories.map((a) => (
            <li key={a.id} className="stack" style={{ gap: 2 }}>
              <strong className="small">{a.name}</strong>
              <span className="small muted">{describeSets(a.sets)}{a.perSide ? ' each side' : ''}{a.restSec ? ` · rest ${a.restSec}s` : ''}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <span className="eyebrow">E · Session review — 3–5 min</span>
        <p className="small muted">Duration, session RPE, hip/groin, ankle, confidence, technique and notes.</p>
      </section>
      <section className="card">
        <span className="eyebrow">Progression criteria</span>
        <div className="stack small">
          <p><strong style={{ color: 'var(--good)' }}>Progress:</strong> <span className="muted">{week.progressionCriteria.progress}</span></p>
          <p><strong style={{ color: 'var(--info)' }}>Repeat:</strong> <span className="muted">{week.progressionCriteria.repeat}</span></p>
          <p><strong style={{ color: 'var(--warn)' }}>Reduce:</strong> <span className="muted">{week.progressionCriteria.reduce}</span></p>
        </div>
      </section>
    </>
  );
}

/* ───────────── Template editor ───────────── */

function WeekEditor({ week, hasSession }: { week: ProgrammeWeek; hasSession: boolean }) {
  const { value, reset, update, status, retry } = useAutosave<ProgrammeWeek>(async (w) => {
    await saveWeek(w);
  });
  useEffect(() => {
    reset(week);
    // Load once per week; afterwards the local copy is authoritative.
  }, [week.id]);
  if (!value) return null;
  const t = value.template;
  const setT = (fn: (t: ProgrammeWeek['template']) => ProgrammeWeek['template']) => update((w) => ({ ...w, template: fn(w.template) }));

  return (
    <div className="stack lg">
      <div className="row between">
        <SaveIndicator status={status} onRetry={retry} />
      </div>
      <Banner tone="info">
        <span className="small">
          Changes save automatically and apply to sessions started after the edit.
          {hasSession ? ' The session already logged for this week keeps its original plan.' : ''} Completed sessions are never changed.
        </span>
      </Banner>
      {status.state === 'error' && <Banner tone="error">{status.error}</Banner>}

      <section className="card">
        <div className="field">
          <label htmlFor="wk-title">Title</label>
          <input id="wk-title" className="input" value={value.title} maxLength={80} onChange={(e) => update((w) => ({ ...w, title: e.target.value }))} />
        </div>
        <div className="field">
          <label htmlFor="wk-obj">Objective</label>
          <textarea id="wk-obj" className="textarea" value={value.objective} maxLength={600} onChange={(e) => update((w) => ({ ...w, objective: e.target.value }))} />
        </div>
        <NumberField label="Estimated duration (min)" limit="durationMin" value={value.estimatedDurationMin} onChange={(v) => v !== null && update((w) => ({ ...w, estimatedDurationMin: Math.max(10, Math.min(180, v)) }))} />
      </section>

      <section className="card">
        <h3>Warm-up checklist</h3>
        {t.warmup.map((item, i) => (
          <ChecklistEditor
            key={item.id}
            item={item}
            onChange={(next) => setT((tt) => ({ ...tt, warmup: tt.warmup.map((x) => (x.id === item.id ? next : x)) }))}
            onMove={(d) => setT((tt) => ({ ...tt, warmup: move(tt.warmup, i, d) }))}
            onRemove={() => setT((tt) => ({ ...tt, warmup: tt.warmup.filter((x) => x.id !== item.id) }))}
          />
        ))}
        <AddFromLibrary
          label="Add warm-up item"
          options={WARMUP_LIST.map((w) => ({ key: w.key, name: w.name }))}
          onAdd={(key) => {
            const spec = WARMUP_LIST.find((w) => w.key === key);
            const item: ChecklistTemplate = spec
              ? { id: newId(), name: spec.name, prescription: spec.prescription, focus: spec.focus, notes: spec.notes ?? '' }
              : { id: newId(), name: 'New item', prescription: '', focus: '', notes: '' };
            setT((tt) => ({ ...tt, warmup: [...tt.warmup, item] }));
          }}
        />
      </section>

      <section className="card">
        <h3>Primary squat</h3>
        <ExerciseEditor exercise={t.primary} onChange={(next) => setT((tt) => ({ ...tt, primary: next }))} />
      </section>

      <section className="card">
        <h3>Accessories</h3>
        {t.accessories.map((a, i) => (
          <div key={a.id} className="stack" style={{ borderTop: i ? '1px solid var(--border)' : 0, paddingTop: i ? 12 : 0 }}>
            <div className="row between">
              <span className="eyebrow">Accessory {i + 1}</span>
              <div className="row" style={{ gap: 4 }}>
                <button type="button" className="icon-btn" aria-label="Move up" onClick={() => setT((tt) => ({ ...tt, accessories: move(tt.accessories, i, -1) }))}><IconUp /></button>
                <button type="button" className="icon-btn" aria-label="Move down" onClick={() => setT((tt) => ({ ...tt, accessories: move(tt.accessories, i, 1) }))}><IconDown /></button>
                <button type="button" className="icon-btn" aria-label={`Remove ${a.name}`} onClick={() => setT((tt) => ({ ...tt, accessories: tt.accessories.filter((x) => x.id !== a.id) }))}><IconTrash /></button>
              </div>
            </div>
            <ExerciseEditor exercise={a} onChange={(next) => setT((tt) => ({ ...tt, accessories: tt.accessories.map((x) => (x.id === a.id ? next : x)) }))} />
          </div>
        ))}
        {t.accessories.length < 8 && (
          <AddFromLibrary
            label="Add accessory"
            options={ACCESSORY_LIST.map((a) => ({ key: a.key, name: a.name }))}
            onAdd={(key) => setT((tt) => ({ ...tt, accessories: [...tt.accessories, accessoryTemplate(key)] }))}
          />
        )}
      </section>

      <section className="card">
        <h3>Progression criteria</h3>
        {(['progress', 'repeat', 'reduce'] as const).map((k) => (
          <div className="field" key={k}>
            <label htmlFor={`crit-${k}`}>{k[0]!.toUpperCase() + k.slice(1)}</label>
            <textarea id={`crit-${k}`} className="textarea" maxLength={500} value={value.progressionCriteria[k]} onChange={(e) => update((w) => ({ ...w, progressionCriteria: { ...w.progressionCriteria, [k]: e.target.value } }))} />
          </div>
        ))}
      </section>
    </div>
  );
}

export function accessoryTemplate(key: string): ExerciseTemplate {
  const spec = ACCESSORY_LIST.find((a) => a.key === key);
  const sets: PlannedSet[] = Array.from({ length: 3 }, () => ({ id: newId(), reps: 8, targetRpeMin: 6, targetRpeMax: 7, label: '' }));
  return {
    id: newId(),
    name: spec?.name ?? 'Custom exercise',
    role: 'accessory',
    prescription: `${describeSets(sets)}${spec?.perSide ? ' (reps each side)' : ''}`,
    guidance: '',
    restSec: spec?.restSec ?? 60,
    perSide: spec?.perSide ?? false,
    cues: spec ? [...spec.cues] : [],
    sets,
  };
}

function AddFromLibrary({ label, options, onAdd }: { label: string; options: { key: string; name: string }[]; onAdd: (key: string) => void }) {
  return (
    <select
      className="select"
      aria-label={label}
      value=""
      onChange={(e) => {
        if (e.target.value) onAdd(e.target.value);
      }}
    >
      <option value="">+ {label}…</option>
      {options.map((o) => <option key={o.key} value={o.key}>{o.name}</option>)}
      <option value="__custom">Custom…</option>
    </select>
  );
}

function ChecklistEditor({ item, onChange, onMove, onRemove }: { item: ChecklistTemplate; onChange: (i: ChecklistTemplate) => void; onMove: (d: number) => void; onRemove: () => void }) {
  return (
    <div className="stack" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
      <div className="row">
        <input className="input" aria-label="Warm-up item name" value={item.name} maxLength={80} onChange={(e) => onChange({ ...item, name: e.target.value })} />
        <button type="button" className="icon-btn" aria-label="Move up" onClick={() => onMove(-1)}><IconUp /></button>
        <button type="button" className="icon-btn" aria-label="Move down" onClick={() => onMove(1)}><IconDown /></button>
        <button type="button" className="icon-btn" aria-label={`Remove ${item.name}`} onClick={onRemove}><IconTrash /></button>
      </div>
      <input className="input" aria-label="Sets, reps or duration" placeholder="e.g. 2 × 30 s each side" value={item.prescription} maxLength={120} onChange={(e) => onChange({ ...item, prescription: e.target.value })} />
    </div>
  );
}

export function ExerciseEditor({ exercise, onChange }: { exercise: ExerciseTemplate; onChange: (e: ExerciseTemplate) => void }) {
  const setSets = (sets: PlannedSet[]) => onChange({ ...exercise, sets, prescription: `${describeSets(sets)}${exercise.perSide ? ' (reps each side)' : ''}` });
  return (
    <div className="stack">
      <div className="field">
        <label>Exercise name</label>
        <input className="input" value={exercise.name} maxLength={80} onChange={(e) => onChange({ ...exercise, name: e.target.value })} />
      </div>
      <div className="grid-2">
        <NumberField label="Rest (seconds)" limit="restSec" value={exercise.restSec} onChange={(v) => onChange({ ...exercise, restSec: v })} />
        <label className="field">
          <span className="field-label">Reps per side</span>
          <select className="select" value={exercise.perSide ? 'yes' : 'no'} onChange={(e) => onChange({ ...exercise, perSide: e.target.value === 'yes' })}>
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </select>
        </label>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <div className="set-head" style={{ gridTemplateColumns: '26px 1fr 1fr 1fr 44px' }}>
          <span>#</span><span>Reps</span><span>RPE min</span><span>RPE max</span><span />
        </div>
        {exercise.sets.map((s, i) => {
          const rangeError = validateRpeRange(s.targetRpeMin, s.targetRpeMax);
          const patch = (p: Partial<PlannedSet>) => setSets(exercise.sets.map((x) => (x.id === s.id ? { ...x, ...p } : x)));
          return (
            <div key={s.id}>
              <div className="set-row" style={{ gridTemplateColumns: '26px 1fr 1fr 1fr 44px' }}>
                <span className="idx">{i + 1}</span>
                <NumberField ariaLabel={`Set ${i + 1} planned reps`} limit="reps" value={s.reps} onChange={(v) => patch({ reps: v })} showError={false} />
                <NumberField ariaLabel={`Set ${i + 1} RPE min`} limit="rpe" value={s.targetRpeMin} onChange={(v) => patch({ targetRpeMin: v })} showError={false} />
                <NumberField ariaLabel={`Set ${i + 1} RPE max`} limit="rpe" value={s.targetRpeMax} onChange={(v) => patch({ targetRpeMax: v })} showError={false} />
                <button type="button" className="icon-btn" aria-label={`Remove set ${i + 1}`} disabled={exercise.sets.length <= 1} onClick={() => setSets(exercise.sets.filter((x) => x.id !== s.id))}><IconTrash /></button>
              </div>
              {rangeError && <span className="field-error">{rangeError}</span>}
            </div>
          );
        })}
        <button
          type="button"
          className="btn sm"
          disabled={exercise.sets.length >= 15}
          onClick={() => {
            const last = exercise.sets[exercise.sets.length - 1];
            setSets([...exercise.sets, { id: newId(), reps: last?.reps ?? 5, targetRpeMin: last?.targetRpeMin ?? 6, targetRpeMax: last?.targetRpeMax ?? 7, label: last?.label ?? '' }]);
          }}
        >
          <IconPlus width={16} /> Add set
        </button>
      </div>
      <div className="field">
        <label>Guidance for this week</label>
        <textarea className="textarea" maxLength={400} value={exercise.guidance} onChange={(e) => onChange({ ...exercise, guidance: e.target.value })} />
      </div>
      <div className="field">
        <label>Coaching cues (one per line)</label>
        <textarea
          className="textarea"
          value={exercise.cues.join('\n')}
          onChange={(e) => onChange({ ...exercise, cues: e.target.value.split('\n').map((c) => c.slice(0, 200)).slice(0, 12) })}
          onBlur={(e) => onChange({ ...exercise, cues: e.target.value.split('\n').map((c) => c.trim()).filter(Boolean).slice(0, 12) })}
        />
      </div>
    </div>
  );
}
