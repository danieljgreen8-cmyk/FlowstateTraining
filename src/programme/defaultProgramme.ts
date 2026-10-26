/**
 * The default 12-week programme.
 *
 * Design rules (verified by programme.test.ts):
 *  - One dedicated squat session per week, 60–75 minutes.
 *  - Odd weeks back squat, even weeks front squat (six of each).
 *  - Load is set by RPE only — no percentages and no 1RM arithmetic.
 *  - Phase RPE ceilings: Rebuild ≤ 6, Develop ≤ 7, Transition ≤ 8.
 *  - Two or three accessories per session, rotated to manage fatigue
 *    alongside 4–5 CrossFit sessions per week.
 *  - Week 12 is a review session, not a 1RM test.
 */
import type { Phase, ProgressionCriteria, SquatVariation } from '../domain/schema';
import { ACCESSORY, WARMUP, type ExerciseSpec, type SetSpec, type ChecklistSpec } from './library';

export interface AccessorySpec {
  exercise: ExerciseSpec;
  sets: number;
  reps: number;
  rpe: [number, number];
}

export interface WeekSpec {
  weekNumber: number;
  phase: Phase;
  variation: SquatVariation;
  title: string;
  objective: string;
  estimatedDurationMin: number;
  primarySets: SetSpec[];
  primaryRestSec: number;
  primaryNote: string;
  extraCues: string[];
  warmup: ChecklistSpec[];
  accessories: AccessorySpec[];
  criteria: ProgressionCriteria;
}

export const PHASES: Record<Phase, { name: string; weeks: string; rpe: string; summary: string }> = {
  rebuild: {
    name: 'Rebuild',
    weeks: 'Weeks 1–4',
    rpe: 'RPE 5–6',
    summary: 'Re-establish consistent squatting: controlled movement, even foot pressure, confidence and repeatable technique. Leave plenty in reserve.',
  },
  develop: {
    name: 'Develop',
    weeks: 'Weeks 5–8',
    rpe: 'RPE 6–7',
    summary: 'Increase the stimulus gradually when recovery and symptoms allow. Moderate-rep strength work plus controlled heavier sets. No grinding.',
  },
  transition: {
    name: 'Transition',
    weeks: 'Weeks 9–12',
    rpe: 'RPE 6–8',
    summary: 'Lower reps and controlled exposure to heavier loads that carry over to the clean and snatch. No mandatory max efforts; finish with a progress review.',
  },
};

export const VARIATION_LABEL: Record<SquatVariation, string> = {
  back_squat: 'Back squat',
  front_squat: 'Front squat',
};

const backWarmup = [WARMUP.general, WARMUP.kneeToWall, WARMUP.soleusStretch, WARMUP.hip9090, WARMUP.adductorRock, WARMUP.gobletPause, WARMUP.barRamp];
const frontWarmup = [WARMUP.general, WARMUP.kneeToWall, WARMUP.soleusStretch, WARMUP.hip9090, WARMUP.frontRack, WARMUP.gobletPause, WARMUP.barRamp];
const transitionBack = [...backWarmup.slice(0, -1), WARMUP.squatJump, WARMUP.barRamp];
const transitionFront = [...frontWarmup.slice(0, -1), WARMUP.squatJump, WARMUP.barRamp];

const acc = (exercise: ExerciseSpec | undefined, sets: number, reps: number, rpe: [number, number]): AccessorySpec => {
  if (!exercise) throw new Error('Unknown accessory');
  return { exercise, sets, reps, rpe };
};
const A = ACCESSORY;

function criteria(phase: Phase, topRpe: number): ProgressionCriteria {
  const symptomRule = 'hip/groin no higher than 2/10 and not up on the pre-session rating';
  return {
    progress:
      phase === 'rebuild'
        ? `All sets and reps completed at or below RPE ${topRpe}, ${symptomRule}, confidence 3+/5. Next same-variation session: add a small amount (e.g. 2.5 kg) or keep the load and make it feel easier.`
        : `All sets and reps completed at or below RPE ${topRpe}, bar speed consistent, ${symptomRule}. Next same-variation session: add a small amount (e.g. 2.5–5 kg) to the working sets.`,
    repeat: `Work completed but RPE crept above ${topRpe}, confidence dipped, or readiness/sleep was poor. Repeat the same loads next time and aim to make them feel easier.`,
    reduce: `Missed reps, RPE at least 1 above target, technique broke down, or hip/groin rose by 2+ points or above 3/10. Next time, reduce the working weight until sets land back inside the target RPE range, or drop a set, and review symptoms before building again.`,
  };
}

const sets = (n: number, reps: number, rpe: [number, number], label = ''): SetSpec => ({ sets: n, reps, rpe, label });

export const DEFAULT_WEEKS: WeekSpec[] = [
  /* ───────── Phase 1 — Rebuild ───────── */
  {
    weekNumber: 1, phase: 'rebuild', variation: 'back_squat',
    title: 'Re-establish the back squat',
    objective: 'Find comfortable working weights at RPE 5–6. Every rep should look the same: even foot pressure, consistent depth and a calm, confident drive out of the bottom. Record honest RPE — this session sets the baseline.',
    estimatedDurationMin: 65,
    primarySets: [sets(4, 6, [5, 6])], primaryRestSec: 150,
    primaryNote: 'Start lighter than you think. If set 1 feels like RPE 5, keep the weight for all sets.',
    extraCues: [],
    warmup: backWarmup,
    accessories: [acc(A.rdl, 3, 8, [6, 6]), acc(A.splitSquat, 2, 8, [6, 6]), acc(A.deadBug, 3, 8, [6, 6])],
    criteria: criteria('rebuild', 6),
  },
  {
    weekNumber: 2, phase: 'rebuild', variation: 'front_squat',
    title: 'Front squat groove',
    objective: 'Re-groove the front squat at RPE 5–6 with an upright torso and high elbows. Prioritise a balanced stand-up over load.',
    estimatedDurationMin: 65,
    primarySets: [sets(4, 5, [5, 6])], primaryRestSec: 150,
    primaryNote: 'Choose a weight well below what feels heavy (the "feels heavy" weight in your profile is not the target).',
    extraCues: [],
    warmup: frontWarmup,
    accessories: [acc(A.stepDown, 2, 8, [6, 6]), acc(A.calfRaise, 3, 12, [6, 6]), acc(A.copenhagen, 2, 6, [5, 6])],
    criteria: criteria('rebuild', 6),
  },
  {
    weekNumber: 3, phase: 'rebuild', variation: 'back_squat',
    title: 'Tempo back squat — control',
    objective: '3-second lowering on every rep to build control and position awareness. Use the slow descent to feel whether weight drifts towards the left heel.',
    estimatedDurationMin: 70,
    primarySets: [sets(4, 5, [6, 6])], primaryRestSec: 150,
    primaryNote: 'Tempo: 3 s down, no pause, normal speed up. Load will be lighter than Week 1 — that is expected.',
    extraCues: ['Count the 3 seconds; the bar should not speed up near the bottom.'],
    warmup: backWarmup,
    accessories: [acc(A.rdl, 3, 8, [6, 6]), acc(A.splitSquat, 2, 8, [6, 6]), acc(A.pallof, 2, 10, [6, 6])],
    criteria: criteria('rebuild', 6),
  },
  {
    weekNumber: 4, phase: 'rebuild', variation: 'front_squat',
    title: 'Paused front squat — own the bottom',
    objective: '1-second pause in the bottom to build confidence in the receiving position and an even drive out of the hole.',
    estimatedDurationMin: 70,
    primarySets: [sets(5, 4, [6, 6])], primaryRestSec: 150,
    primaryNote: 'Pause 1 s in the bottom, stay tight, then drive up evenly through both feet.',
    extraCues: ['In the pause: elbows up, chest up, heels heavy.'],
    warmup: frontWarmup,
    accessories: [acc(A.stepDown, 2, 8, [6, 6]), acc(A.seatedCalf, 3, 15, [6, 6]), acc(A.deadBug, 3, 8, [6, 6])],
    criteria: criteria('rebuild', 6),
  },
  /* ───────── Phase 2 — Develop ───────── */
  {
    weekNumber: 5, phase: 'develop', variation: 'back_squat',
    title: 'Back squat volume',
    objective: 'Build on Phase 1 with an extra set at RPE 6–7. Only increase load if Week 3 felt easy and symptoms were quiet.',
    estimatedDurationMin: 70,
    primarySets: [sets(5, 5, [6, 7])], primaryRestSec: 180,
    primaryNote: 'Hold the same weight for all five sets. If the last set goes above RPE 7, note it.',
    extraCues: [],
    warmup: backWarmup,
    accessories: [acc(A.rdl, 3, 8, [6, 7]), acc(A.splitSquat, 3, 8, [6, 7]), acc(A.copenhagen, 2, 8, [6, 6])],
    criteria: criteria('develop', 7),
  },
  {
    weekNumber: 6, phase: 'develop', variation: 'front_squat',
    title: 'Front squat volume',
    objective: 'Five sets of four at RPE 6–7 with consistent depth and rack position across every set.',
    estimatedDurationMin: 70,
    primarySets: [sets(5, 4, [6, 7])], primaryRestSec: 180,
    primaryNote: 'Same weight across sets. Stop a set early if elbows drop.',
    extraCues: [],
    warmup: frontWarmup,
    accessories: [acc(A.stepDown, 3, 8, [6, 7]), acc(A.calfRaise, 3, 12, [7, 7]), acc(A.pallof, 3, 10, [6, 6])],
    criteria: criteria('develop', 7),
  },
  {
    weekNumber: 7, phase: 'develop', variation: 'back_squat',
    title: 'Top set + back-offs',
    objective: 'First controlled heavier set of the programme (RPE 7), then moderate back-off volume. The top set should be fast and confident, not a grind.',
    estimatedDurationMin: 75,
    primarySets: [sets(1, 4, [7, 7], 'Top set'), sets(3, 6, [6, 6], 'Back-off')], primaryRestSec: 180,
    primaryNote: 'Back-off weight: drop the load until 6 reps feel like RPE 6.',
    extraCues: [],
    warmup: backWarmup,
    accessories: [acc(A.rdl, 3, 6, [7, 7]), acc(A.splitSquat, 3, 6, [7, 7]), acc(A.deadBug, 3, 8, [6, 6])],
    criteria: criteria('develop', 7),
  },
  {
    weekNumber: 8, phase: 'develop', variation: 'front_squat',
    title: 'Front squat top set + back-offs',
    objective: 'Controlled heavier triple at RPE 7, then back-off sets. Assess front squat confidence before Phase 3.',
    estimatedDurationMin: 72,
    primarySets: [sets(1, 3, [7, 7], 'Top set'), sets(3, 4, [6, 7], 'Back-off')], primaryRestSec: 180,
    primaryNote: 'If the top set is above RPE 7, keep the back-offs at RPE 6.',
    extraCues: [],
    warmup: frontWarmup,
    accessories: [acc(A.stepDown, 3, 8, [6, 7]), acc(A.seatedCalf, 3, 15, [7, 7]), acc(A.copenhagen, 2, 8, [6, 6])],
    criteria: criteria('develop', 7),
  },
  /* ───────── Phase 3 — Transition ───────── */
  {
    weekNumber: 9, phase: 'transition', variation: 'back_squat',
    title: 'Heavier triples',
    objective: 'Lower reps for weightlifting carry-over: one top triple at RPE 7–8, then sets of four at RPE 7. Bar speed matters more than the number on the bar.',
    estimatedDurationMin: 75,
    primarySets: [sets(1, 3, [7, 8], 'Top set'), sets(3, 4, [7, 7], 'Back-off')], primaryRestSec: 180,
    primaryNote: 'RPE 8 is a ceiling, not a target. Stop the top set if the bar slows markedly.',
    extraCues: ['Drive out of the bottom with intent — this is the strength you need in the clean recovery.'],
    warmup: transitionBack,
    accessories: [acc(A.rdl, 3, 6, [7, 7]), acc(A.splitSquat, 2, 6, [7, 7]), acc(A.pallof, 3, 10, [6, 6])],
    criteria: criteria('transition', 8),
  },
  {
    weekNumber: 10, phase: 'transition', variation: 'front_squat',
    title: 'Front squat doubles — clean recovery',
    objective: 'One heavy double at RPE 7–8, then triples at RPE 7. Fast, upright stand-ups that feel like recovering a clean.',
    estimatedDurationMin: 72,
    primarySets: [sets(1, 2, [7, 8], 'Top set'), sets(4, 3, [7, 7], 'Back-off')], primaryRestSec: 180,
    primaryNote: 'Use the bounce out of the bottom you use in a clean — controlled, not collapsing.',
    extraCues: ['Stand up fast and straight; finish tall with elbows high.'],
    warmup: transitionFront,
    accessories: [acc(A.stepDown, 2, 8, [6, 7]), acc(A.calfRaise, 3, 10, [7, 7]), acc(A.deadBug, 3, 8, [6, 6])],
    criteria: criteria('transition', 8),
  },
  {
    weekNumber: 11, phase: 'transition', variation: 'back_squat',
    title: 'Back squat doubles',
    objective: 'Heaviest back squat exposure of the programme: one double at RPE 7–8, then triples at RPE 7. Finish the session feeling you had more.',
    estimatedDurationMin: 72,
    primarySets: [sets(1, 2, [7, 8], 'Top set'), sets(3, 3, [7, 7], 'Back-off')], primaryRestSec: 210,
    primaryNote: 'No mandatory max. If anything feels off (hip, foot pressure, confidence), stop at RPE 7.',
    extraCues: [],
    warmup: transitionBack,
    accessories: [acc(A.rdl, 3, 5, [7, 7]), acc(A.splitSquat, 2, 6, [7, 7]), acc(A.copenhagen, 2, 8, [6, 6])],
    criteria: criteria('transition', 8),
  },
  {
    weekNumber: 12, phase: 'transition', variation: 'front_squat',
    title: 'Review session',
    objective: 'Work up to a confident heavy double (up to RPE 8 — optional; stop at 7 if in doubt), then two easy triples. Afterwards, review the 12 weeks in the Progress screen. This is a progress check, not a 1RM test.',
    estimatedDurationMin: 62,
    primarySets: [sets(1, 2, [7, 8], 'Top set (optional)'), sets(2, 3, [6, 7], 'Back-off')], primaryRestSec: 180,
    primaryNote: 'Compare against Weeks 2, 6 and 10: load, RPE and how confident it felt.',
    extraCues: [],
    warmup: transitionFront,
    accessories: [acc(A.calfRaise, 2, 12, [6, 6]), acc(A.deadBug, 2, 8, [6, 6])],
    criteria: {
      progress: 'Programme complete. Use the Progress screen to compare like-for-like sessions and decide the next block.',
      repeat: 'If confidence or symptoms were not where you want them, repeat Phase 2 or 3 as a new cycle.',
      reduce: 'If symptoms rose over the block, take a lighter week and seek a physiotherapy review before the next cycle.',
    },
  },
];

export function describeSets(groups: { reps: number | null; targetRpeMin: number | null; targetRpeMax: number | null; label?: string }[]): string {
  // Collapse consecutive identical planned sets: "1 × 3 @ RPE 7–8, 3 × 4 @ RPE 7".
  const parts: string[] = [];
  let i = 0;
  while (i < groups.length) {
    const g = groups[i]!;
    let n = 1;
    while (
      i + n < groups.length &&
      groups[i + n]!.reps === g.reps &&
      groups[i + n]!.targetRpeMin === g.targetRpeMin &&
      groups[i + n]!.targetRpeMax === g.targetRpeMax
    ) n++;
    parts.push(`${n} × ${g.reps ?? '?'}${formatRpe(g.targetRpeMin, g.targetRpeMax)}`);
    i += n;
  }
  return parts.join(', ');
}

export function formatRpe(min: number | null, max: number | null): string {
  if (min === null && max === null) return '';
  if (min === null || max === null || min === max) return ` @ RPE ${min ?? max}`;
  return ` @ RPE ${min}–${max}`;
}
