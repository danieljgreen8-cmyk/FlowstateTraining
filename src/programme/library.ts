/**
 * Exercise library used by the default programme and the "add exercise"
 * pickers. Templates here carry no IDs; IDs are assigned when a programme is
 * built (see buildProgramme), so every stored record has its own stable ID.
 */

export interface ChecklistSpec {
  key: string;
  name: string;
  prescription: string;
  focus: string;
  notes?: string;
}

export interface SetSpec {
  sets: number;
  reps: number;
  rpe: [number, number];
  label?: string;
}

export interface ExerciseSpec {
  key: string;
  name: string;
  restSec: number;
  perSide?: boolean;
  cues: string[];
}

export const WARMUP = {
  general: {
    key: 'general',
    name: 'General warm-up (bike, row or ski)',
    prescription: '4–5 min easy, building to moderate',
    focus: 'General',
  },
  kneeToWall: {
    key: 'kneeToWall',
    name: 'Knee-to-wall ankle rocks',
    prescription: '2 × 10 each side',
    focus: 'Ankle dorsiflexion',
    notes: 'Heel stays down, knee tracks over the 2nd–3rd toe. Optionally measure your best toe-to-wall distance each side and log it in the readiness check — it shows whether ankle range actually differs left vs right.',
  },
  soleusStretch: {
    key: 'soleusStretch',
    name: 'Bent-knee calf / soleus stretch',
    prescription: '2 × 30 s each side',
    focus: 'Calf mobility',
  },
  hip9090: {
    key: 'hip9090',
    name: '90/90 hip switches',
    prescription: '2 × 6 each side',
    focus: 'Hip mobility',
  },
  adductorRock: {
    key: 'adductorRock',
    name: 'Adductor rock-backs',
    prescription: '2 × 8 each side',
    focus: 'Hip mobility',
    notes: 'Gentle, pain-free range. Stop short of any groin pinch.',
  },
  gobletPause: {
    key: 'gobletPause',
    name: 'Goblet squat, 3 s pause',
    prescription: '2 × 5',
    focus: 'Squat position',
    notes: 'Tripod foot: big toe, little toe, heel. In the pause, check pressure is even between both heels — note if you drift left.',
  },
  frontRack: {
    key: 'frontRack',
    name: 'Front-rack mobility (lat + wrist)',
    prescription: '1 × 30 s each side',
    focus: 'Front rack',
  },
  barRamp: {
    key: 'barRamp',
    name: 'Ramp-up sets',
    prescription: 'Empty bar × 8, then 3–5 sets of 2–5 reps up to the first working weight',
    focus: 'Loaded preparation',
    notes: 'Use the ramp to judge the day. If warm-ups feel heavy, choose a lighter working weight — RPE decides the load, not the plan.',
  },
  squatJump: {
    key: 'squatJump',
    name: 'Squat jumps (bodyweight)',
    prescription: '2 × 3, full reset between reps',
    focus: 'Loaded preparation',
    notes: 'Crisp, even take-off from both feet. Skip if hip/groin is above 2/10.',
  },
} satisfies Record<string, ChecklistSpec>;

export const PRIMARY: Record<'back_squat' | 'front_squat', ExerciseSpec> = {
  back_squat: {
    key: 'back_squat',
    name: 'Back squat',
    restSec: 150,
    cues: [
      'Brace before every descent; keep the brace through the sticking point.',
      'Tripod foot — even pressure through both heels. Film from behind once per session.',
      'Knees track over toes; sit between the heels, not back.',
      'Upright chest and constant bar speed — no grinding reps.',
    ],
  },
  front_squat: {
    key: 'front_squat',
    name: 'Front squat',
    restSec: 150,
    cues: [
      'Elbows high from the first inch; the bar stays on the shoulders, not the hands.',
      'Upright torso, as in the receiving position of the clean.',
      'Even pressure through both heels — stand up straight, not twisting left.',
      'Stop a set when elbows drop or the bar speed stalls.',
    ],
  },
};

export const ACCESSORY = {
  rdl: {
    key: 'rdl',
    name: 'Romanian deadlift',
    restSec: 90,
    cues: ['Hinge with soft knees; bar stays close.', 'Stop where the hamstrings limit range — neutral back.'],
  },
  splitSquat: {
    key: 'splitSquat',
    name: 'Rear-foot-elevated split squat (DB)',
    restSec: 75,
    perSide: true,
    cues: ['Start with the left leg; match reps and load on the right.', 'Front heel heavy, knee travels over toes.', 'Note any left/right difference.'],
  },
  stepDown: {
    key: 'stepDown',
    name: 'Slow front-foot step-down',
    restSec: 60,
    perSide: true,
    cues: ['3 s lowering, knee forward over toes, heel down.', 'Hips level — no hip hike or drop.'],
  },
  calfRaise: {
    key: 'calfRaise',
    name: 'Standing calf raise (straight knee)',
    restSec: 60,
    cues: ['Full stretch at the bottom, 1 s pause at the top.'],
  },
  seatedCalf: {
    key: 'seatedCalf',
    name: 'Seated calf raise (bent knee)',
    restSec: 60,
    cues: ['Targets the soleus — slow and full range.'],
  },
  copenhagen: {
    key: 'copenhagen',
    name: 'Copenhagen adduction (short lever)',
    restSec: 60,
    perSide: true,
    cues: ['Knee on the bench (short lever). Slow and controlled.', 'Skip or reduce range if groin discomfort is above 2/10.'],
  },
  deadBug: {
    key: 'deadBug',
    name: 'Dead bug',
    restSec: 45,
    perSide: true,
    cues: ['Low back stays heavy on the floor; exhale fully.'],
  },
  pallof: {
    key: 'pallof',
    name: 'Pallof press',
    restSec: 45,
    perSide: true,
    cues: ['Resist rotation — hips and ribs square.'],
  },
} satisfies Record<string, ExerciseSpec>;
