/**
 * Data model — single source of truth.
 *
 * Every persisted record is described by a Zod schema here. TypeScript types
 * are inferred from the schemas, and the same schemas validate backup files
 * before import, so the stored shape, the compile-time types and the import
 * validation cannot drift apart.
 *
 * Conventions
 *  - Identifiers are stable random UUIDs (never array positions or names).
 *  - Timestamps are ISO-8601 UTC strings produced by `new Date().toISOString()`.
 *  - "Not recorded" is `null`, never 0. Zero is a real value (e.g. 0/10 pain).
 *  - Programme templates (weeks) are separate from workout records (sessions).
 *    A session holds a snapshot of its plan, so later template edits never
 *    rewrite history.
 */
import { z } from 'zod';
import { LIMITS } from './limits';
import { isOnStep } from './validation';
import { SQUAT_REBUILD_TRACK_ID } from '../tracks/ids';

/** 2: programmes carry a trackId (older records default to the squat track). */
export const SCHEMA_VERSION = 2;

const id = z.string().min(1).max(64);
const timestamp = z.iso.datetime({ offset: true });
const text = (max: number) => z.string().max(max);

const bounded = (min: number, max: number, step?: number) => {
  let n = z.number().finite().min(min).max(max);
  if (step === 1) n = n.int();
  else if (step) n = n.refine((v) => isOnStep(v, step), `Must be a multiple of ${step}`);
  return n;
};
const nullable = <T extends z.ZodTypeAny>(s: T) => s.nullable();

export const weight = bounded(LIMITS.weightKg.min, LIMITS.weightKg.max, LIMITS.weightKg.step);
export const reps = bounded(LIMITS.reps.min, LIMITS.reps.max, 1);
export const rpe = bounded(LIMITS.rpe.min, LIMITS.rpe.max, LIMITS.rpe.step);
export const rating1to5 = bounded(1, 5, 1);
export const rating0to10 = bounded(0, 10, 1);

export const SquatVariation = z.enum(['back_squat', 'front_squat']);
export const Phase = z.enum(['rebuild', 'develop', 'transition']);
export const ExerciseRole = z.enum(['primary', 'accessory']);

/* ───────────── Programme templates ───────────── */

export const PlannedSet = z.object({
  id,
  reps: nullable(reps),
  targetRpeMin: nullable(rpe),
  targetRpeMax: nullable(rpe),
  /** Optional label such as "Top set" or "Back-off". */
  label: text(40).default(''),
});

/** A warm-up / mobility checklist item (ticked, not logged set by set). */
export const ChecklistTemplate = z.object({
  id,
  name: text(80).min(1),
  prescription: text(120),
  focus: text(60).default(''),
  notes: text(400).default(''),
});

/** An exercise logged set by set (primary squat or accessory). */
export const ExerciseTemplate = z.object({
  id,
  name: text(80).min(1),
  role: ExerciseRole,
  /** Human-readable target, e.g. "3 × 8 each side @ RPE 6–7". */
  prescription: text(120).default(''),
  /** Coaching note for this week, e.g. tempo or how to pick the load. */
  guidance: text(400).default(''),
  restSec: nullable(bounded(0, 900, 1)),
  perSide: z.boolean().default(false),
  cues: z.array(text(200)).max(12).default([]),
  sets: z.array(PlannedSet).max(15),
});

export const WorkoutTemplate = z.object({
  warmup: z.array(ChecklistTemplate).max(20),
  primary: ExerciseTemplate,
  accessories: z.array(ExerciseTemplate).max(8),
});

export const ProgressionCriteria = z.object({
  progress: text(500),
  repeat: text(500),
  reduce: text(500),
});

export const ProgrammeWeek = z.object({
  id,
  programmeId: id,
  weekNumber: bounded(1, 52, 1),
  phase: Phase,
  variation: SquatVariation,
  title: text(80),
  objective: text(600),
  estimatedDurationMin: bounded(10, 180, 1),
  progressionCriteria: ProgressionCriteria,
  template: WorkoutTemplate,
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const Programme = z.object({
  id,
  /** Which training track this programme instance belongs to. */
  trackId: z.string().min(1).max(64).default(SQUAT_REBUILD_TRACK_ID),
  name: text(80),
  /** 1, 2, 3… — a new cycle is started with "Start a new 12-week cycle". */
  cycle: bounded(1, 999, 1),
  weekCount: bounded(1, 52, 1),
  active: z.boolean(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

/* ───────────── Workout records ───────────── */

export const ReadinessAssessment = z.object({
  readiness: nullable(rating1to5),
  sleep: nullable(rating1to5),
  hipGroin: nullable(rating0to10),
  ankleStiffness: nullable(rating0to10),
  confidence: nullable(rating1to5),
  /** Optional objective ankle measure: knee-to-wall distance in cm. */
  kneeToWallLeftCm: nullable(bounded(0, 30, 0.5)),
  kneeToWallRightCm: nullable(bounded(0, 30, 0.5)),
  notes: text(2000),
});

export const WeightShift = z.enum(['none', 'slight', 'marked']);

export const PostSessionAssessment = z.object({
  durationMin: nullable(bounded(1, 300, 1)),
  sessionRpe: nullable(rpe),
  hipGroin: nullable(rating0to10),
  ankleStiffness: nullable(rating0to10),
  confidence: nullable(rating1to5),
  /** Self-rated squat technique / position quality, 1 = poor, 5 = excellent. */
  technique: nullable(rating1to5),
  weightShift: nullable(WeightShift),
  unusualFatigue: z.boolean(),
  notes: text(4000),
});

export const ChecklistItem = ChecklistTemplate.extend({
  templateItemId: nullable(id),
  done: z.boolean(),
});

export const SetRecord = z.object({
  id,
  /** Planned values (snapshot of the template at session start). */
  plannedReps: nullable(reps),
  targetRpeMin: nullable(rpe),
  targetRpeMax: nullable(rpe),
  label: text(40).default(''),
  /** Actual values — null means "not entered". */
  actualReps: nullable(reps),
  weightKg: nullable(weight),
  rpe: nullable(rpe),
  completed: z.boolean(),
  completedAt: nullable(timestamp),
  /** True when the set was added during the session (not in the plan). */
  addedInSession: z.boolean().default(false),
});

export const SessionExercise = z.object({
  id,
  templateExerciseId: nullable(id),
  name: text(80).min(1),
  role: ExerciseRole,
  prescription: text(120),
  guidance: text(400).default(''),
  restSec: nullable(bounded(0, 900, 1)),
  perSide: z.boolean(),
  cues: z.array(text(200)).max(12),
  sets: z.array(SetRecord).max(20),
  notes: text(1000),
});

/** Traceable record of how a session deviated from its template. */
export const ExerciseModification = z.object({
  id,
  at: timestamp,
  kind: z.enum(['added', 'removed', 'replaced', 'reordered', 'set_added', 'set_removed']),
  exerciseName: text(80),
  detail: text(200),
});

export const SessionStatus = z.enum(['in_progress', 'completed']);

export const WorkoutSession = z.object({
  id,
  programmeId: id,
  weekId: id,
  weekNumber: bounded(1, 52, 1),
  phase: Phase,
  variation: SquatVariation,
  title: text(80),
  status: SessionStatus,
  createdAt: timestamp,
  updatedAt: timestamp,
  completedAt: nullable(timestamp),
  /** Edits made after completion — history is amended, never replaced. */
  amendedAt: z.array(timestamp).max(500),
  readiness: ReadinessAssessment,
  warmup: z.array(ChecklistItem).max(30),
  exercises: z.array(SessionExercise).max(12),
  review: PostSessionAssessment,
  modifications: z.array(ExerciseModification).max(500),
  /** Copy of the suggestion that was active when the session was started. */
  appliedSuggestionId: nullable(id),
});

/* ───────────── Progression suggestions ───────────── */

export const SuggestionAction = z.enum(['progress', 'repeat', 'reduce', 'review_symptoms']);
export const CheckStatus = z.enum(['pass', 'warn', 'fail', 'unknown']);

export const SuggestionCheck = z.object({
  key: text(40),
  label: text(80),
  status: CheckStatus,
  detail: text(300),
});

export const ProgressionSuggestion = z.object({
  id,
  sourceSessionId: id,
  variation: SquatVariation,
  /** Week the suggestion is aimed at (next session of the same variation). */
  targetWeekNumber: nullable(bounded(1, 52, 1)),
  action: SuggestionAction,
  headline: text(200),
  reasons: z.array(text(400)).max(20),
  guidance: text(600),
  checks: z.array(SuggestionCheck).max(20),
  status: z.enum(['pending', 'accepted', 'modified', 'dismissed']),
  userNote: text(1000),
  createdAt: timestamp,
  decidedAt: nullable(timestamp),
});

/* ───────────── Settings ───────────── */

export const UserProfile = z.object({
  id: z.literal('profile'),
  name: text(60),
  /** Context only — the programme never derives loads from these numbers. */
  previousBackSquat1RmKg: nullable(weight),
  estimatedBackSquat1RmKg: nullable(weight),
  heavyFrontSquatKg: nullable(weight),
  notes: text(2000),
  updatedAt: timestamp,
});

export const AppSettings = z.object({
  id: z.literal('app'),
  schemaVersion: z.number().int().min(1),
  unit: z.literal('kg'),
  onboardingCompletedAt: nullable(timestamp),
  disclaimerAcceptedAt: nullable(timestamp),
  lastBackupAt: nullable(timestamp),
  restTimerSound: z.boolean(),
  updatedAt: timestamp,
});

export const SettingsRecord = z.discriminatedUnion('id', [UserProfile, AppSettings]);

export type SquatVariation = z.infer<typeof SquatVariation>;
export type Phase = z.infer<typeof Phase>;
export type ExerciseRole = z.infer<typeof ExerciseRole>;
export type PlannedSet = z.infer<typeof PlannedSet>;
export type ChecklistTemplate = z.infer<typeof ChecklistTemplate>;
export type ExerciseTemplate = z.infer<typeof ExerciseTemplate>;
export type WorkoutTemplate = z.infer<typeof WorkoutTemplate>;
export type ProgressionCriteria = z.infer<typeof ProgressionCriteria>;
export type ProgrammeWeek = z.infer<typeof ProgrammeWeek>;
export type Programme = z.infer<typeof Programme>;
export type ReadinessAssessment = z.infer<typeof ReadinessAssessment>;
export type WeightShift = z.infer<typeof WeightShift>;
export type PostSessionAssessment = z.infer<typeof PostSessionAssessment>;
export type ChecklistItem = z.infer<typeof ChecklistItem>;
export type SetRecord = z.infer<typeof SetRecord>;
export type SessionExercise = z.infer<typeof SessionExercise>;
export type ExerciseModification = z.infer<typeof ExerciseModification>;
export type SessionStatus = z.infer<typeof SessionStatus>;
export type WorkoutSession = z.infer<typeof WorkoutSession>;
export type SuggestionAction = z.infer<typeof SuggestionAction>;
export type CheckStatus = z.infer<typeof CheckStatus>;
export type SuggestionCheck = z.infer<typeof SuggestionCheck>;
export type ProgressionSuggestion = z.infer<typeof ProgressionSuggestion>;
export type UserProfile = z.infer<typeof UserProfile>;
export type AppSettings = z.infer<typeof AppSettings>;
export type SettingsRecord = z.infer<typeof SettingsRecord>;
