/**
 * Hyrox Prep — PLACEHOLDER track.
 *
 * Four short weeks so track selection and switching can be tested with a
 * real second track. The full programme is still to be written; keep the id
 * (HYROX_PREP_TRACK_ID) when it is. Sessions use the existing squat-shaped
 * model: a back/front squat strength block plus Hyrox-station accessories,
 * loaded by RPE only.
 */
import type { ProgressionCriteria } from '../domain/schema';
import type { AccessorySpec, WeekSpec } from '../programme/defaultProgramme';
import { WARMUP, type ChecklistSpec, type ExerciseSpec } from '../programme/library';
import { HYROX_PREP_TRACK_ID } from './ids';
import type { TrackDefinition } from './types';

const STATION = {
  wallBall: {
    key: 'hyroxWallBall',
    name: 'Wall balls',
    restSec: 90,
    cues: ['Full-depth squat, drive the ball up with the legs.', 'Find a breathing rhythm you could hold for 100 reps.'],
  },
  sandbagLunge: {
    key: 'hyroxSandbagLunge',
    name: 'Sandbag walking lunge',
    restSec: 90,
    perSide: true,
    cues: ['Bag high on the shoulders, torso tall.', 'Back knee touches lightly every rep.'],
  },
  burpeeBroadJump: {
    key: 'hyroxBurpeeBroadJump',
    name: 'Burpee broad jump',
    restSec: 90,
    cues: ['Steady, repeatable rhythm over distance.', 'Land soft with both feet.'],
  },
} satisfies Record<string, ExerciseSpec>;

const ergWarmup: ChecklistSpec = {
  key: 'hyroxErg',
  name: 'Row or SkiErg',
  prescription: '5 min easy, last minute at race pace',
  focus: 'General',
};

const warmup = [ergWarmup, WARMUP.hip9090, WARMUP.gobletPause, WARMUP.barRamp];

const acc = (exercise: ExerciseSpec, sets: number, reps: number, rpe: [number, number]): AccessorySpec => ({ exercise, sets, reps, rpe });

const criteria = (topRpe: number): ProgressionCriteria => ({
  progress: `All work completed at or below RPE ${topRpe} with steady pacing on the stations. Next same-variation session: add a small amount to the squat or a few station reps.`,
  repeat: `Work completed but RPE crept above ${topRpe}, or recovery was poor. Repeat the same loads and aim to make them feel easier.`,
  reduce: `Missed reps or RPE at least 1 above target. Reduce the squat load or station volume next time.`,
});

const PLACEHOLDER = 'Placeholder session — the full Hyrox programme is still to be written.';

export const HYROX_WEEKS: WeekSpec[] = [
  {
    weekNumber: 1, phase: 'rebuild', variation: 'back_squat',
    title: 'Strength base + wall balls',
    objective: `${PLACEHOLDER} Establish comfortable squat loads at RPE 5–6 and a sustainable wall-ball rhythm.`,
    estimatedDurationMin: 60,
    primarySets: [{ sets: 4, reps: 6, rpe: [5, 6] }], primaryRestSec: 120,
    primaryNote: 'Choose a weight that leaves 4–5 reps in reserve.',
    extraCues: [], warmup,
    accessories: [acc(STATION.wallBall, 3, 15, [5, 6]), acc(STATION.sandbagLunge, 2, 10, [5, 6])],
    criteria: criteria(6),
  },
  {
    weekNumber: 2, phase: 'rebuild', variation: 'front_squat',
    title: 'Front squat + lunges',
    objective: `${PLACEHOLDER} Upright-torso strength for wall balls and sandbag lunges.`,
    estimatedDurationMin: 60,
    primarySets: [{ sets: 4, reps: 5, rpe: [5, 6] }], primaryRestSec: 120,
    primaryNote: 'Smooth reps, elbows high.',
    extraCues: [], warmup,
    accessories: [acc(STATION.sandbagLunge, 3, 10, [5, 6]), acc(STATION.burpeeBroadJump, 3, 8, [5, 6])],
    criteria: criteria(6),
  },
  {
    weekNumber: 3, phase: 'develop', variation: 'back_squat',
    title: 'Strength + station density',
    objective: `${PLACEHOLDER} A little more squat volume, with shorter rests on the stations.`,
    estimatedDurationMin: 65,
    primarySets: [{ sets: 5, reps: 5, rpe: [6, 7] }], primaryRestSec: 150,
    primaryNote: 'Build to RPE 7 on the last set at most.',
    extraCues: [], warmup,
    accessories: [acc(STATION.wallBall, 4, 15, [6, 7]), acc(STATION.burpeeBroadJump, 3, 8, [6, 7])],
    criteria: criteria(7),
  },
  {
    weekNumber: 4, phase: 'develop', variation: 'front_squat',
    title: 'Front squat + compromised lunges',
    objective: `${PLACEHOLDER} Lunges straight after wall balls, to rehearse the race finish.`,
    estimatedDurationMin: 65,
    primarySets: [{ sets: 4, reps: 4, rpe: [6, 7] }], primaryRestSec: 150,
    primaryNote: 'Stop the set if the front rack slips.',
    extraCues: [], warmup,
    accessories: [acc(STATION.wallBall, 3, 15, [6, 7]), acc(STATION.sandbagLunge, 3, 10, [6, 7])],
    criteria: criteria(7),
  },
];

export const HYROX_PREP: TrackDefinition = {
  id: HYROX_PREP_TRACK_ID,
  name: 'Hyrox Prep (placeholder)',
  shortName: 'Hyrox Prep',
  tagline: 'Strength and station work for Hyrox. Placeholder: 4 sample weeks while the full programme is written.',
  description:
    'A placeholder Hyrox track for trying out track switching. Each week pairs a back or front squat strength block with Hyrox stations (wall balls, sandbag lunges, burpee broad jumps), loaded by RPE.',
  facts: ['4 weeks (sample)', '1 session / week', '60–65 min', 'RPE-based'],
  loading: 'rpe',
  programmeIntro: 'Placeholder Hyrox programme: one strength + stations session per week, back and front squat alternating. Tap a week to see the plan, start the session or edit the template.',
  howItWorks: [
    'This is a placeholder: four sample weeks, not a complete Hyrox programme.',
    'Odd weeks: back squat. Even weeks: front squat. Then two Hyrox stations.',
    'Each session: readiness check → warm-up → squat → stations → review.',
    'Everything you log is saved immediately and kept if you switch tracks.',
  ],
  weeks: HYROX_WEEKS,
};
