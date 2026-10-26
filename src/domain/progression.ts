/**
 * Progression engine — transparent, rule-based and conservative.
 *
 * After a session is completed, six checks are evaluated. Each check yields
 * pass / warn / fail / unknown with a plain-English explanation. The action is
 * the most conservative one any check calls for:
 *
 *   symptoms fail                          → review_symptoms
 *   completion, RPE or technique fail      → reduce
 *   any warn, or missing core data         → repeat
 *   everything passes                      → progress (slightly)
 *
 * The engine never prescribes a load from session completion alone; it
 * suggests a direction and the reasons, and the lifter accepts, modifies or
 * dismisses it. Suggestions target the next session of the same variation
 * (back and front squat alternate weekly).
 */
import { averageRpe, planAdherence, primaryExercise, topSetKg } from './calculations';
import type { ProgressionSuggestion, SuggestionAction, SuggestionCheck, WorkoutSession } from './schema';

export type SuggestionDraft = Omit<ProgressionSuggestion, 'id' | 'status' | 'userNote' | 'createdAt' | 'decidedAt'>;

export const ACTION_LABEL: Record<SuggestionAction, string> = {
  progress: 'Progress slightly',
  repeat: 'Repeat the same load',
  reduce: 'Reduce load or volume',
  review_symptoms: 'Review symptoms before progressing',
};

const check = (key: string, label: string, status: SuggestionCheck['status'], detail: string): SuggestionCheck => ({ key, label, status, detail });

export function checkCompletion(session: WorkoutSession): SuggestionCheck {
  const a = planAdherence(primaryExercise(session));
  const label = 'Prescribed work completed';
  if (a.plannedSets === 0) return check('completion', label, 'unknown', 'No planned sets to compare against.');
  if (a.completedSets === 0) return check('completion', label, 'fail', 'No primary squat sets were marked complete.');
  const pct = Math.round((a.repRatio ?? 0) * 100);
  const summary = `${a.completedSets}/${a.plannedSets} sets, ${a.completedReps}/${a.plannedReps} planned reps (${pct}%).`;
  if (a.completedSets === a.plannedSets && a.completedReps === a.plannedReps) return check('completion', label, 'pass', `All planned work completed: ${summary}`);
  if ((a.repRatio ?? 0) >= 0.8) return check('completion', label, 'warn', `Most of the work completed: ${summary}`);
  return check('completion', label, 'fail', `Significant work missed: ${summary}`);
}

export function checkRpe(session: WorkoutSession): SuggestionCheck {
  const label = 'RPE within target range';
  const sets = primaryExercise(session)?.sets.filter((s) => s.completed) ?? [];
  const rated = sets.filter((s) => s.rpe !== null && s.targetRpeMax !== null);
  if (sets.length === 0 || rated.length < Math.ceil(sets.length / 2)) {
    return check('rpe', label, 'unknown', 'RPE was not recorded for most completed sets — log RPE on every working set so progress can be judged.');
  }
  const overshoot = Math.max(...rated.map((s) => s.rpe! - s.targetRpeMax!));
  const avg = averageRpe(sets);
  if (overshoot >= 1) return check('rpe', label, 'fail', `At least one set was ${overshoot} RPE above its target ceiling (average RPE ${avg}).`);
  if (overshoot > 0) return check('rpe', label, 'warn', `Slightly above target on at least one set (+${overshoot}; average RPE ${avg}).`);
  const easy = rated.every((s) => s.targetRpeMin !== null && s.rpe! < s.targetRpeMin);
  return check('rpe', label, 'pass', easy ? `All sets below the target range (average RPE ${avg}) — the load was conservative.` : `All sets at or below the target ceiling (average RPE ${avg}).`);
}

export function checkTechnique(session: WorkoutSession): SuggestionCheck {
  const label = 'Technique and confidence held';
  const { technique, confidence, weightShift } = session.review;
  const before = session.readiness.confidence;
  if (technique === null && confidence === null) return check('technique', label, 'unknown', 'Technique and confidence were not rated after the session.');
  if (technique !== null && technique <= 2) return check('technique', label, 'fail', `Technique rated ${technique}/5 — positions broke down.`);
  if (confidence !== null && confidence <= 2) return check('technique', label, 'fail', `Confidence after training was ${confidence}/5.`);
  if (confidence !== null && before !== null && confidence < before) {
    return check('technique', label, 'warn', `Confidence dropped from ${before}/5 to ${confidence}/5 during the session.`);
  }
  if (weightShift === 'marked') return check('technique', label, 'warn', 'A marked weight shift was noted — consolidate before adding load.');
  const parts = [technique !== null ? `technique ${technique}/5` : null, confidence !== null ? `confidence ${confidence}/5` : null].filter(Boolean);
  return check('technique', label, 'pass', `Stable: ${parts.join(', ')}.`);
}

/**
 * Hip/groin symptom check. `history` is completed sessions (any variation),
 * oldest first, ending with `session`, used to detect a rising trend.
 */
export function checkSymptoms(session: WorkoutSession, history: WorkoutSession[]): SuggestionCheck {
  const label = 'Hip/groin symptoms not increased';
  const post = session.review.hipGroin;
  const pre = session.readiness.hipGroin;
  if (post === null) return check('symptoms', label, 'unknown', 'Hip/groin discomfort after training was not recorded.');
  const delta = pre !== null ? post - pre : null;
  if (post >= 4) return check('symptoms', label, 'fail', `Hip/groin discomfort was ${post}/10 after training.`);
  if (delta !== null && delta >= 2) return check('symptoms', label, 'fail', `Hip/groin discomfort rose from ${pre}/10 to ${post}/10 during the session.`);
  const recent = history.map((s) => s.review.hipGroin).filter((v): v is number => v !== null).slice(-3);
  if (recent.length === 3 && recent[0]! < recent[1]! && recent[1]! < recent[2]! && recent[2]! >= 3) {
    return check('symptoms', label, 'fail', `Post-session hip/groin ratings have risen three sessions running (${recent.join(' → ')}/10).`);
  }
  if (post === 3 || (delta !== null && delta === 1)) {
    return check('symptoms', label, 'warn', `Hip/groin ${post}/10 after training${delta ? ` (up ${delta} from before)` : ''}.`);
  }
  const ankle = session.review.ankleStiffness;
  if (ankle !== null && ankle >= 7) return check('symptoms', label, 'warn', `Hip/groin fine (${post}/10) but ankle stiffness was ${ankle}/10.`);
  return check('symptoms', label, 'pass', `Hip/groin ${post}/10 after training${pre !== null ? ` (${pre}/10 before)` : ''}.`);
}

export function checkReadiness(session: WorkoutSession): SuggestionCheck {
  const label = 'Readiness and fatigue normal';
  const { readiness, sleep } = session.readiness;
  const issues: string[] = [];
  if (readiness !== null && readiness <= 2) issues.push(`readiness ${readiness}/5`);
  if (sleep !== null && sleep <= 2) issues.push(`sleep/recovery ${sleep}/5`);
  if (session.review.unusualFatigue) issues.push('unusual fatigue reported');
  if (session.review.sessionRpe !== null && session.review.sessionRpe >= 9) issues.push(`session RPE ${session.review.sessionRpe}`);
  if (issues.length) return check('readiness', label, 'warn', `Performance may not reflect normal capacity: ${issues.join(', ')}.`);
  if (readiness === null && sleep === null) return check('readiness', label, 'unknown', 'Readiness was not recorded.');
  return check('readiness', label, 'pass', 'No signs of unusual fatigue.');
}

/**
 * Trend vs the previous session of the same variation, plus overall load
 * across recent sessions of both variations.
 */
export function checkTrend(session: WorkoutSession, history: WorkoutSession[]): SuggestionCheck {
  const label = 'Training trend';
  const prior = history.filter((s) => s.id !== session.id);
  const recentHard = [...prior.slice(-2), session].filter((s) => (s.review.sessionRpe ?? 0) >= 8.5).length;
  if (recentHard >= 2) return check('trend', label, 'warn', `${recentHard} of the last 3 sessions had session RPE 8.5+ — cumulative fatigue is likely.`);
  const prev = [...prior].reverse().find((s) => s.variation === session.variation);
  if (!prev) return check('trend', label, 'pass', 'First session of this variation — baseline set.');
  const [topNow, topPrev] = [topSetKg(session), topSetKg(prev)];
  const [rpeNow, rpePrev] = [averageRpe(primaryExercise(session)?.sets ?? []), averageRpe(primaryExercise(prev)?.sets ?? [])];
  if (topNow === null || topPrev === null || rpeNow === null || rpePrev === null) {
    return check('trend', label, 'pass', `Compared with Week ${prev.weekNumber}: not enough data for a like-for-like comparison.`);
  }
  if (topNow <= topPrev && rpeNow >= rpePrev + 1) {
    return check('trend', label, 'warn', `Same or lower load than Week ${prev.weekNumber} (${topNow} vs ${topPrev} kg) but average RPE up from ${rpePrev} to ${rpeNow}.`);
  }
  return check('trend', label, 'pass', `Week ${prev.weekNumber}: top set ${topPrev} kg @ avg RPE ${rpePrev} → now ${topNow} kg @ avg RPE ${rpeNow}.`);
}

export function decideAction(checks: SuggestionCheck[]): SuggestionAction {
  const by = (key: string) => checks.find((c) => c.key === key);
  if (by('symptoms')?.status === 'fail') return 'review_symptoms';
  if (['completion', 'rpe', 'technique'].some((k) => by(k)?.status === 'fail')) return 'reduce';
  const coreUnknown = ['completion', 'rpe', 'symptoms'].some((k) => by(k)?.status === 'unknown');
  if (checks.some((c) => c.status === 'warn') || coreUnknown) return 'repeat';
  return 'progress';
}

function guidanceFor(action: SuggestionAction, target: number | null): string {
  const when = target ? `in Week ${target}` : 'next time';
  switch (action) {
    case 'progress':
      return `Use this session's working weights as the reference ${when}. If bar speed was good, add a small amount (e.g. 2.5 kg); otherwise keep the load and aim for a lower RPE. That week's plan still sets the reps and RPE ceiling.`;
    case 'repeat':
      return `Keep the same working weights ${when} and aim to make them move better or feel easier before adding load.`;
    case 'reduce':
      return `Use lighter working weights ${when} — enough that every set lands inside the target RPE range — or drop one working set, and rebuild from there.`;
    case 'review_symptoms':
      return `Do not add load ${when}. Stay at or below this session's load, modify or skip anything that provokes symptoms, and if symptoms worsen, persist or affect normal movement, stop the aggravating exercise and see a sports physiotherapist.`;
  }
}

export interface EvaluationContext {
  /** Completed sessions (any variation, oldest first). May include `session`. */
  history: WorkoutSession[];
  weekCount: number;
}

export function evaluateSession(session: WorkoutSession, ctx: EvaluationContext): SuggestionDraft {
  const history = [...ctx.history.filter((s) => s.id !== session.id && s.status === 'completed'), session].sort((a, b) =>
    (a.completedAt ?? a.createdAt).localeCompare(b.completedAt ?? b.createdAt),
  );
  const checks = [
    checkCompletion(session),
    checkRpe(session),
    checkTechnique(session),
    checkSymptoms(session, history),
    checkReadiness(session),
    checkTrend(session, history),
  ];
  const action = decideAction(checks);
  const target = session.weekNumber + 2 <= ctx.weekCount ? session.weekNumber + 2 : null;
  const reasons =
    action === 'progress'
      ? checks.filter((c) => c.status === 'pass').map((c) => c.detail)
      : checks.filter((c) => c.status !== 'pass').map((c) => `${c.label}: ${c.detail}`);
  return {
    sourceSessionId: session.id,
    variation: session.variation,
    targetWeekNumber: target,
    action,
    headline: ACTION_LABEL[action],
    reasons,
    guidance: guidanceFor(action, target),
    checks,
  };
}
