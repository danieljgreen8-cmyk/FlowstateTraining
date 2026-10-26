import { describe, expect, it } from 'vitest';
import { decideAction, evaluateSession } from './progression';
import { completedSession, programmeFixture, weekByNumber } from '../test/fixtures';
import type { WorkoutSession } from './schema';

const { weeks } = programmeFixture();
const w1 = weekByNumber(weeks, 1); // BS 4×6 @ RPE 5–6
const w2 = weekByNumber(weeks, 2); // FS
const w3 = weekByNumber(weeks, 3); // BS 4×5 @ 6

const evaluate = (s: WorkoutSession, history: WorkoutSession[] = []) => evaluateSession(s, { history, weekCount: 12 });
const at = (day: number) => new Date(2026, 9, day, 18).toISOString();

describe('evaluateSession', () => {
  it('suggests a slight progression when everything is on target', () => {
    const s = completedSession(w1, 'asPlanned', { rpe: 6 });
    const r = evaluate(s);
    expect(r.action).toBe('progress');
    expect(r.headline).toBe('Progress slightly');
    expect(r.checks.every((c) => c.status === 'pass')).toBe(true);
    expect(r.reasons.length).toBeGreaterThan(0);
  });

  it('targets the next session of the same variation (two weeks later)', () => {
    expect(evaluate(completedSession(w1, 'asPlanned')).targetWeekNumber).toBe(3);
    expect(evaluate(completedSession(w2, 'asPlanned')).targetWeekNumber).toBe(4);
    expect(evaluate(completedSession(weekByNumber(weeks, 11), 'asPlanned')).targetWeekNumber).toBeNull();
  });

  it('never prescribes a specific kg increase', () => {
    const r = evaluate(completedSession(w1, 'asPlanned', { rpe: 5 }));
    expect(r.guidance).toMatch(/small amount/);
    expect(r.guidance).toMatch(/otherwise keep the load/);
  });

  it('repeats when RPE creeps slightly over the target', () => {
    const r = evaluate(completedSession(w1, 'asPlanned', { rpe: 6.5 }));
    expect(r.action).toBe('repeat');
    expect(r.checks.find((c) => c.key === 'rpe')?.status).toBe('warn');
  });

  it('reduces when RPE is a full point or more above target', () => {
    const r = evaluate(completedSession(w1, 'asPlanned', { rpe: 7 }));
    expect(r.action).toBe('reduce');
    expect(r.reasons.join(' ')).toMatch(/RPE above its target ceiling/);
  });

  it('reduces when significant work is missed', () => {
    const s = completedSession(w1, [
      { kg: 90, reps: 6, rpe: 6 },
      { kg: 90, reps: 4, rpe: 6 },
      { kg: 90, reps: 3, rpe: 6 },
      { kg: null, reps: null, rpe: null, done: false },
    ]);
    expect(evaluate(s).action).toBe('reduce');
  });

  it('repeats when most but not all work was completed', () => {
    const s = completedSession(w1, [
      { kg: 90, reps: 6, rpe: 6 },
      { kg: 90, reps: 6, rpe: 6 },
      { kg: 90, reps: 6, rpe: 6 },
      { kg: 90, reps: 5, rpe: 6 },
    ]);
    expect(evaluate(s).action).toBe('repeat');
  });

  it('reduces when technique broke down', () => {
    expect(evaluate(completedSession(w1, 'asPlanned', { review: { technique: 2 } })).action).toBe('reduce');
  });

  it('repeats when confidence dropped during the session', () => {
    const s = completedSession(w1, 'asPlanned', { readiness: { confidence: 4 }, review: { confidence: 3 } });
    expect(evaluate(s).action).toBe('repeat');
  });

  it('asks for a symptom review when hip/groin rises by 2+ points', () => {
    const s = completedSession(w1, 'asPlanned', { readiness: { hipGroin: 1 }, review: { hipGroin: 3 } });
    const r = evaluate(s);
    expect(r.action).toBe('review_symptoms');
    expect(r.guidance).toMatch(/physiotherapist/);
  });

  it('asks for a symptom review when hip/groin is 4/10 or more afterwards — even if lifting went well', () => {
    const s = completedSession(w1, 'asPlanned', { readiness: { hipGroin: 3 }, review: { hipGroin: 4 } });
    expect(evaluate(s).action).toBe('review_symptoms');
  });

  it('flags a rising symptom trend across sessions of both variations', () => {
    const a = completedSession(w1, 'asPlanned', { completedAt: at(1), readiness: { hipGroin: 1 }, review: { hipGroin: 1 } });
    const b = completedSession(w2, 'asPlanned', { completedAt: at(8), readiness: { hipGroin: 2 }, review: { hipGroin: 2 } });
    const c = completedSession(w3, 'asPlanned', { completedAt: at(15), readiness: { hipGroin: 2 }, review: { hipGroin: 3 } });
    const r = evaluate(c, [a, b]);
    expect(r.action).toBe('review_symptoms');
    expect(r.reasons.join(' ')).toMatch(/1 → 2 → 3/);
  });

  it('cautions (repeat) for a small symptom increase', () => {
    const s = completedSession(w1, 'asPlanned', { readiness: { hipGroin: 1 }, review: { hipGroin: 2 } });
    expect(evaluate(s).action).toBe('repeat');
  });

  it('repeats after poor readiness or unusual fatigue', () => {
    expect(evaluate(completedSession(w1, 'asPlanned', { readiness: { readiness: 2 } })).action).toBe('repeat');
    expect(evaluate(completedSession(w1, 'asPlanned', { review: { unusualFatigue: true } })).action).toBe('repeat');
    expect(evaluate(completedSession(w1, 'asPlanned', { review: { sessionRpe: 9 } })).action).toBe('repeat');
  });

  it('is conservative when core data is missing', () => {
    const noRpe = completedSession(w1, 'asPlanned', { rpe: undefined });
    for (const set of noRpe.exercises[0]!.sets) set.rpe = null;
    const r = evaluate(noRpe);
    expect(r.checks.find((c) => c.key === 'rpe')?.status).toBe('unknown');
    expect(r.action).toBe('repeat');

    const noSymptoms = completedSession(w1, 'asPlanned', { review: { hipGroin: null } });
    expect(evaluate(noSymptoms).action).toBe('repeat');
  });

  it('compares with the previous session of the same variation, not the other one', () => {
    const prevBack = completedSession(w1, 'asPlanned', { kg: 90, rpe: 5, completedAt: at(1) });
    const front = completedSession(w2, 'asPlanned', { kg: 60, rpe: 6, completedAt: at(8) });
    const now = completedSession(w3, 'asPlanned', { kg: 85, rpe: 6, completedAt: at(15) });
    const trend = evaluate(now, [prevBack, front]).checks.find((c) => c.key === 'trend')!;
    expect(trend.detail).toMatch(/Week 1/);
    expect(trend.status).toBe('warn'); // lower load (85 vs 90) but RPE up 5 → 6
  });

  it('cautions on cumulative fatigue across recent sessions', () => {
    const a = completedSession(w1, 'asPlanned', { completedAt: at(1), review: { sessionRpe: 8.5 } });
    const b = completedSession(w2, 'asPlanned', { completedAt: at(8), review: { sessionRpe: 9 } });
    const c = completedSession(w3, 'asPlanned', { completedAt: at(15), rpe: 6 });
    const r = evaluate(c, [a, b]);
    expect(r.checks.find((x) => x.key === 'trend')?.status).toBe('warn');
    expect(r.action).toBe('repeat');
  });
});

describe('RPE-only guidance', () => {
  it('never expresses load changes as percentages', () => {
    const cases = [
      completedSession(w1, 'asPlanned', { rpe: 6 }),
      completedSession(w1, 'asPlanned', { rpe: 6.5 }),
      completedSession(w1, 'asPlanned', { rpe: 8 }),
      completedSession(w1, 'asPlanned', { review: { hipGroin: 6 } }),
    ];
    const actions = new Set<string>();
    for (const s of cases) {
      const r = evaluate(s);
      actions.add(r.action);
      expect(r.guidance).not.toMatch(/%/);
    }
    expect(actions.size).toBe(4);
  });
});

describe('decideAction priority', () => {
  const chk = (key: string, status: 'pass' | 'warn' | 'fail' | 'unknown') => ({ key, label: key, status, detail: '' });
  it('symptoms outrank everything, then failures, then warnings', () => {
    expect(decideAction([chk('symptoms', 'fail'), chk('rpe', 'fail')])).toBe('review_symptoms');
    expect(decideAction([chk('symptoms', 'pass'), chk('rpe', 'fail'), chk('completion', 'pass')])).toBe('reduce');
    expect(decideAction([chk('symptoms', 'pass'), chk('rpe', 'pass'), chk('completion', 'pass'), chk('trend', 'warn')])).toBe('repeat');
    expect(decideAction([chk('symptoms', 'pass'), chk('rpe', 'pass'), chk('completion', 'pass')])).toBe('progress');
  });
});
