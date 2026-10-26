import { describe, expect, it } from 'vitest';
import {
  averageRpe,
  formatDuration,
  loggedPrs,
  nextWeek,
  planAdherence,
  primaryExercise,
  squatVolume,
  summariseSession,
  topSetKg,
  weekStatus,
  weeklyStreak,
} from './calculations';
import { instantiateSession } from '../programme/build';
import { completedSession, programmeFixture, weekByNumber } from '../test/fixtures';

const { weeks } = programmeFixture();
const w1 = weekByNumber(weeks, 1); // back squat 4 × 6

describe('volume and top set', () => {
  it('computes volume as weight × completed reps over completed sets only', () => {
    const s = completedSession(w1, [
      { kg: 80, reps: 6, rpe: 5 },
      { kg: 85, reps: 6, rpe: 6 },
      { kg: 85, reps: 5, rpe: 6.5 },
      { kg: 90, reps: 6, rpe: 7, done: false }, // not completed → excluded
    ]);
    expect(squatVolume(s)).toBe(80 * 6 + 85 * 6 + 85 * 5);
    expect(topSetKg(s)).toBe(85);
  });

  it('ignores completed sets with missing weight or reps', () => {
    const s = completedSession(w1, [
      { kg: null, reps: 6, rpe: 5 },
      { kg: 85, reps: null, rpe: 6 },
      { kg: 85, reps: 6, rpe: 6 },
      { kg: 85, reps: 6, rpe: 6 },
    ]);
    expect(squatVolume(s)).toBe(85 * 12);
  });

  it('returns null top set when nothing was lifted', () => {
    expect(topSetKg(instantiateSession(w1))).toBeNull();
  });
});

describe('RPE and adherence', () => {
  it('averages RPE over completed sets that have RPE', () => {
    const s = completedSession(w1, [
      { kg: 80, reps: 6, rpe: 5 },
      { kg: 85, reps: 6, rpe: 6 },
      { kg: 85, reps: 6, rpe: null },
      { kg: 85, reps: 6, rpe: 7 },
    ]);
    expect(averageRpe(primaryExercise(s)!.sets)).toBe(6);
  });

  it('compares planned and actual work, capping reps at the plan per set', () => {
    const s = completedSession(w1, [
      { kg: 80, reps: 8, rpe: 5 }, // 8 > planned 6 → counts as 6
      { kg: 85, reps: 6, rpe: 6 },
      { kg: 85, reps: 4, rpe: 7 },
      { kg: 85, reps: null, rpe: null, done: false },
    ]);
    const a = planAdherence(primaryExercise(s));
    expect(a).toMatchObject({ plannedSets: 4, completedSets: 3, plannedReps: 24, completedReps: 16, missedRepSets: 1 });
    expect(a.repRatio).toBeCloseTo(16 / 24);
  });

  it('excludes sets added in the session from adherence', () => {
    const s = completedSession(w1, 'asPlanned');
    const p = primaryExercise(s)!;
    p.sets.push({ ...p.sets[0]!, id: 'extra', addedInSession: true });
    expect(planAdherence(p).plannedSets).toBe(4);
  });

  it('summarises a session', () => {
    const s = completedSession(w1, 'asPlanned', { kg: 80 });
    expect(summariseSession(s)).toMatchObject({ topSetKg: 80, volumeKg: 80 * 24, totalReps: 24, avgRpe: 6, weekNumber: 1 });
  });
});

describe('logged PRs', () => {
  it('keeps the heaviest weight per rep count per variation', () => {
    const a = completedSession(w1, [
      { kg: 100, reps: 6, rpe: 6 },
      { kg: 105, reps: 5, rpe: 7 },
      { kg: 0, reps: 0, rpe: null },
      { kg: 90, reps: 6, rpe: 6 },
    ]);
    const b = completedSession(weekByNumber(weeks, 3), [
      { kg: 110, reps: 5, rpe: 7 },
      { kg: 95, reps: 6, rpe: 6 },
    ]);
    const front = completedSession(weekByNumber(weeks, 2), [{ kg: 150, reps: 5, rpe: 9 }]);
    const prs = loggedPrs([a, b, front], 'back_squat');
    expect(prs.map((p) => [p.reps, p.weightKg])).toEqual([
      [5, 110],
      [6, 100],
    ]);
    expect(loggedPrs([a, b, front], 'front_squat')[0]?.weightKg).toBe(150);
  });
});

describe('programme status', () => {
  it('derives week status and the next week from sessions', () => {
    const done = completedSession(w1, 'asPlanned');
    const live = instantiateSession(weekByNumber(weeks, 2));
    expect(weekStatus(w1, [done, live])).toBe('completed');
    expect(weekStatus(weekByNumber(weeks, 2), [done, live])).toBe('in_progress');
    expect(weekStatus(weekByNumber(weeks, 3), [done, live])).toBe('upcoming');
    expect(nextWeek(weeks, [done, live])?.weekNumber).toBe(2);
    expect(nextWeek(weeks, [])?.weekNumber).toBe(1);
  });
});

describe('weeklyStreak', () => {
  const now = new Date(2026, 9, 28, 12); // Wed 28 Oct 2026
  const iso = (y: number, m: number, d: number) => new Date(y, m, d, 18).toISOString();

  it('counts consecutive calendar weeks with a completed session', () => {
    expect(weeklyStreak([iso(2026, 9, 26), iso(2026, 9, 20), iso(2026, 9, 14)], now)).toBe(3);
  });

  it('keeps the streak alive if this week has not been trained yet', () => {
    expect(weeklyStreak([iso(2026, 9, 21), iso(2026, 9, 14)], now)).toBe(2);
  });

  it('breaks on a missed week and handles no data', () => {
    expect(weeklyStreak([iso(2026, 9, 27), iso(2026, 9, 12)], now)).toBe(1);
    expect(weeklyStreak([], now)).toBe(0);
  });
});

describe('formatDuration', () => {
  it('formats elapsed time', () => {
    expect(formatDuration(65_000)).toBe('1:05');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
    expect(formatDuration(-5)).toBe('0:00');
  });
});
