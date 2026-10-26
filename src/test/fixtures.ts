import { buildProgramme, instantiateSession } from '../programme/build';
import type { ProgrammeWeek, WorkoutSession } from '../domain/schema';

export const programmeFixture = () => buildProgramme(1);

export interface SetInput {
  kg: number | null;
  reps: number | null;
  rpe: number | null;
  done?: boolean;
}

/**
 * A completed session for a week with the primary sets filled from `sets`
 * (one entry per planned set) and sensible "all good" ratings, overridable.
 */
export function completedSession(
  week: ProgrammeWeek,
  sets: SetInput[] | 'asPlanned',
  opts: {
    completedAt?: string;
    readiness?: Partial<WorkoutSession['readiness']>;
    review?: Partial<WorkoutSession['review']>;
    kg?: number;
    rpe?: number;
  } = {},
): WorkoutSession {
  const s = instantiateSession(week);
  const primary = s.exercises[0]!;
  const at = opts.completedAt ?? new Date().toISOString();
  primary.sets = primary.sets.map((set, i) => {
    const input: SetInput | undefined =
      sets === 'asPlanned' ? { kg: opts.kg ?? 80, reps: set.plannedReps, rpe: opts.rpe ?? set.targetRpeMax } : sets[i];
    if (!input) return set;
    return {
      ...set,
      weightKg: input.kg,
      actualReps: input.reps,
      rpe: input.rpe,
      completed: input.done ?? true,
      completedAt: input.done === false ? null : at,
    };
  });
  return {
    ...s,
    status: 'completed',
    completedAt: at,
    updatedAt: at,
    readiness: { ...s.readiness, readiness: 4, sleep: 4, hipGroin: 1, ankleStiffness: 3, confidence: 4, ...opts.readiness },
    review: { ...s.review, durationMin: 65, sessionRpe: 7, hipGroin: 1, ankleStiffness: 2, confidence: 4, technique: 4, weightShift: 'none', ...opts.review },
  };
}

export function weekByNumber(weeks: ProgrammeWeek[], n: number): ProgrammeWeek {
  const w = weeks.find((x) => x.weekNumber === n);
  if (!w) throw new Error(`No week ${n}`);
  return w;
}
