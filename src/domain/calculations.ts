import type { ProgrammeWeek, SessionExercise, SetRecord, SquatVariation, WorkoutSession } from './schema';

/** A set counts as "performed" when ticked complete with reps and weight recorded. */
export function isPerformed(s: SetRecord): s is SetRecord & { actualReps: number; weightKg: number } {
  return s.completed && s.actualReps !== null && s.weightKg !== null;
}

export function primaryExercise(session: WorkoutSession): SessionExercise | undefined {
  return session.exercises.find((e) => e.role === 'primary');
}

/** Volume = Σ weight × completed reps over performed sets. */
export function exerciseVolume(ex: SessionExercise | undefined): number {
  if (!ex) return 0;
  return ex.sets.filter(isPerformed).reduce((sum, s) => sum + s.weightKg * s.actualReps, 0);
}

export function squatVolume(session: WorkoutSession): number {
  return exerciseVolume(primaryExercise(session));
}

export function topSetKg(session: WorkoutSession): number | null {
  const weights = primaryExercise(session)?.sets.filter(isPerformed).map((s) => s.weightKg) ?? [];
  return weights.length ? Math.max(...weights) : null;
}

export function averageRpe(sets: SetRecord[]): number | null {
  const rpes = sets.filter((s) => s.completed && s.rpe !== null).map((s) => s.rpe!);
  if (!rpes.length) return null;
  return Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10;
}

export function maxRpe(sets: SetRecord[]): number | null {
  const rpes = sets.filter((s) => s.completed && s.rpe !== null).map((s) => s.rpe!);
  return rpes.length ? Math.max(...rpes) : null;
}

export interface PlanAdherence {
  plannedSets: number;
  completedSets: number;
  plannedReps: number;
  completedReps: number;
  /** completedReps / plannedReps on planned sets, 0–1; null when nothing planned. */
  repRatio: number | null;
  missedRepSets: number;
}

export function planAdherence(ex: SessionExercise | undefined): PlanAdherence {
  const planned = ex?.sets.filter((s) => !s.addedInSession && s.plannedReps !== null) ?? [];
  const completed = planned.filter((s) => s.completed);
  const plannedReps = planned.reduce((a, s) => a + (s.plannedReps ?? 0), 0);
  // Reps only count towards the plan up to the planned number for that set.
  const completedReps = completed.reduce((a, s) => a + Math.min(s.actualReps ?? 0, s.plannedReps ?? 0), 0);
  return {
    plannedSets: planned.length,
    completedSets: completed.length,
    plannedReps,
    completedReps,
    repRatio: plannedReps > 0 ? completedReps / plannedReps : null,
    missedRepSets: completed.filter((s) => (s.actualReps ?? 0) < (s.plannedReps ?? 0)).length,
  };
}

export interface SessionSummary {
  sessionId: string;
  date: string;
  weekNumber: number;
  variation: SquatVariation;
  topSetKg: number | null;
  volumeKg: number;
  avgRpe: number | null;
  totalReps: number;
  adherence: PlanAdherence;
}

export function summariseSession(session: WorkoutSession): SessionSummary {
  const primary = primaryExercise(session);
  const performed = primary?.sets.filter(isPerformed) ?? [];
  return {
    sessionId: session.id,
    date: session.completedAt ?? session.createdAt,
    weekNumber: session.weekNumber,
    variation: session.variation,
    topSetKg: topSetKg(session),
    volumeKg: squatVolume(session),
    avgRpe: averageRpe(primary?.sets ?? []),
    totalReps: performed.reduce((a, s) => a + s.actualReps, 0),
    adherence: planAdherence(primary),
  };
}

export interface LoggedPr {
  reps: number;
  weightKg: number;
  rpe: number | null;
  date: string;
  sessionId: string;
  weekNumber: number;
}

/**
 * Best logged training set for each rep count (1–10) of one variation.
 * These are heaviest weights moved in training, NOT tested one-rep maxes.
 */
export function loggedPrs(sessions: WorkoutSession[], variation: SquatVariation): LoggedPr[] {
  const best = new Map<number, LoggedPr>();
  for (const session of sessions) {
    if (session.variation !== variation) continue;
    for (const s of primaryExercise(session)?.sets.filter(isPerformed) ?? []) {
      if (s.actualReps < 1 || s.actualReps > 10) continue;
      const current = best.get(s.actualReps);
      if (!current || s.weightKg > current.weightKg) {
        best.set(s.actualReps, {
          reps: s.actualReps,
          weightKg: s.weightKg,
          rpe: s.rpe,
          date: s.completedAt ?? session.updatedAt,
          sessionId: session.id,
          weekNumber: session.weekNumber,
        });
      }
    }
  }
  return [...best.values()].sort((a, b) => a.reps - b.reps);
}

export type WeekStatus = 'completed' | 'in_progress' | 'upcoming';

export function weekStatus(week: ProgrammeWeek, sessions: WorkoutSession[]): WeekStatus {
  const own = sessions.filter((s) => s.weekId === week.id);
  if (own.some((s) => s.status === 'completed')) return 'completed';
  if (own.some((s) => s.status === 'in_progress')) return 'in_progress';
  return 'upcoming';
}

/** The next week to train: the first week (by number) that is not completed. */
export function nextWeek(weeks: ProgrammeWeek[], sessions: WorkoutSession[]): ProgrammeWeek | undefined {
  return [...weeks].sort((a, b) => a.weekNumber - b.weekNumber).find((w) => weekStatus(w, sessions) !== 'completed');
}

/** Monday 00:00 (local time) of the week containing `d`, as epoch ms. */
export function weekStart(d: Date): number {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offset = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - offset);
  return x.getTime();
}

/**
 * Consecutive calendar weeks (Mon–Sun) with at least one completed session.
 * The streak stays alive through the current week if last week counted.
 */
export function weeklyStreak(completedAt: string[], now: Date = new Date()): number {
  const weeks = new Set(completedAt.map((iso) => weekStart(new Date(iso))));
  const DAY = 86_400_000;
  let cursor = weekStart(now);
  if (!weeks.has(cursor)) cursor = weekStart(new Date(cursor - 3 * DAY));
  let streak = 0;
  while (weeks.has(cursor)) {
    streak++;
    cursor = weekStart(new Date(cursor - 3 * DAY));
  }
  return streak;
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}
