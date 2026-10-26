import { newId, nowIso } from '../domain/ids';
import type {
  ChecklistItem,
  ExerciseTemplate,
  PlannedSet,
  PostSessionAssessment,
  Programme,
  ProgrammeWeek,
  ReadinessAssessment,
  SessionExercise,
  SetRecord,
  WorkoutSession,
} from '../domain/schema';
import { describeSets, type WeekSpec } from './defaultProgramme';
import { SQUAT_REBUILD } from '../tracks/squatRebuild';
import type { TrackDefinition } from '../tracks/types';
import { PRIMARY } from './library';

function plannedSets(groups: { sets: number; reps: number; rpe: [number, number]; label?: string }[]): PlannedSet[] {
  return groups.flatMap((g) =>
    Array.from({ length: g.sets }, () => ({
      id: newId(),
      reps: g.reps,
      targetRpeMin: g.rpe[0],
      targetRpeMax: g.rpe[1],
      label: g.label ?? '',
    })),
  );
}

export function buildWeekTemplate(spec: WeekSpec): ProgrammeWeek['template'] {
  const primarySpec = PRIMARY[spec.variation];
  const primarySets = plannedSets(spec.primarySets);
  const primary: ExerciseTemplate = {
    id: newId(),
    name: primarySpec.name,
    role: 'primary',
    prescription: describeSets(primarySets),
    guidance: spec.primaryNote,
    restSec: spec.primaryRestSec,
    perSide: false,
    cues: [...primarySpec.cues, ...spec.extraCues],
    sets: primarySets,
  };
  return {
    warmup: spec.warmup.map((w) => ({
      id: newId(),
      name: w.name,
      prescription: w.prescription,
      focus: w.focus,
      notes: w.notes ?? '',
    })),
    primary,
    accessories: spec.accessories.map((a) => {
      const s = plannedSets([{ sets: a.sets, reps: a.reps, rpe: a.rpe }]);
      return {
        id: newId(),
        name: a.exercise.name,
        role: 'accessory' as const,
        prescription: `${describeSets(s)}${a.exercise.perSide ? ' (reps each side)' : ''}`,
        guidance: '',
        restSec: a.exercise.restSec,
        perSide: a.exercise.perSide ?? false,
        cues: a.exercise.cues,
        sets: s,
      };
    }),
  };
}

export function buildWeek(spec: WeekSpec, programmeId: string, id: string = newId()): ProgrammeWeek {
  const now = nowIso();
  return {
    id,
    programmeId,
    weekNumber: spec.weekNumber,
    phase: spec.phase,
    variation: spec.variation,
    title: spec.title,
    objective: spec.objective,
    estimatedDurationMin: spec.estimatedDurationMin,
    progressionCriteria: spec.criteria,
    template: buildWeekTemplate(spec),
    createdAt: now,
    updatedAt: now,
  };
}

export function buildProgramme(cycle = 1, track: TrackDefinition = SQUAT_REBUILD): { programme: Programme; weeks: ProgrammeWeek[] } {
  const now = nowIso();
  const programme: Programme = {
    id: newId(),
    trackId: track.id,
    name: track.name,
    cycle,
    weekCount: track.weeks.length,
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  return { programme, weeks: track.weeks.map((spec) => buildWeek(spec, programme.id)) };
}

export function emptyReadiness(): ReadinessAssessment {
  return {
    readiness: null,
    sleep: null,
    hipGroin: null,
    ankleStiffness: null,
    confidence: null,
    kneeToWallLeftCm: null,
    kneeToWallRightCm: null,
    notes: '',
  };
}

export function emptyReview(): PostSessionAssessment {
  return {
    durationMin: null,
    sessionRpe: null,
    hipGroin: null,
    ankleStiffness: null,
    confidence: null,
    technique: null,
    weightShift: null,
    unusualFatigue: false,
    notes: '',
  };
}

export function setFromPlan(p: PlannedSet, addedInSession = false): SetRecord {
  return {
    id: newId(),
    plannedReps: p.reps,
    targetRpeMin: p.targetRpeMin,
    targetRpeMax: p.targetRpeMax,
    label: p.label,
    actualReps: null,
    weightKg: null,
    rpe: null,
    completed: false,
    completedAt: null,
    addedInSession,
  };
}

export function exerciseFromTemplate(t: ExerciseTemplate): SessionExercise {
  return {
    id: newId(),
    templateExerciseId: t.id,
    name: t.name,
    role: t.role,
    prescription: t.prescription,
    guidance: t.guidance,
    restSec: t.restSec,
    perSide: t.perSide,
    cues: [...t.cues],
    sets: t.sets.map((s) => setFromPlan(s)),
    notes: '',
  };
}

/**
 * Create a new workout record from a week template. The template is copied
 * (snapshotted), so later template edits do not alter this session.
 */
export function instantiateSession(week: ProgrammeWeek, appliedSuggestionId: string | null = null): WorkoutSession {
  const now = nowIso();
  const t = week.template;
  return {
    id: newId(),
    programmeId: week.programmeId,
    weekId: week.id,
    weekNumber: week.weekNumber,
    phase: week.phase,
    variation: week.variation,
    title: week.title,
    status: 'in_progress',
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    amendedAt: [],
    readiness: emptyReadiness(),
    warmup: t.warmup.map<ChecklistItem>((w) => ({ ...w, id: newId(), templateItemId: w.id, done: false })),
    exercises: [exerciseFromTemplate(t.primary), ...t.accessories.map(exerciseFromTemplate)],
    review: emptyReview(),
    modifications: [],
    appliedSuggestionId,
  };
}
