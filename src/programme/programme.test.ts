import { describe, expect, it } from 'vitest';
import { DEFAULT_WEEKS, describeSets } from './defaultProgramme';
import { buildProgramme, instantiateSession } from './build';
import { ProgrammeWeek, WorkoutSession } from '../domain/schema';
import { HYROX_PREP } from '../tracks/hyroxPrep';
import { TRACKS } from '../tracks/registry';

const RPE_CEILING = { rebuild: 6, develop: 7, transition: 8 } as const;

describe('default 12-week programme', () => {
  const { programme, weeks } = buildProgramme();

  it('has 12 weeks in three 4-week phases', () => {
    expect(weeks).toHaveLength(12);
    expect(weeks.map((w) => w.phase)).toEqual([
      ...Array(4).fill('rebuild'),
      ...Array(4).fill('develop'),
      ...Array(4).fill('transition'),
    ]);
  });

  it('alternates back squat (odd weeks) and front squat (even weeks), six each', () => {
    for (const w of weeks) expect(w.variation).toBe(w.weekNumber % 2 ? 'back_squat' : 'front_squat');
    expect(weeks.filter((w) => w.variation === 'back_squat')).toHaveLength(6);
    expect(weeks[0]!.template.primary.name).toBe('Back squat');
    expect(weeks[1]!.template.primary.name).toBe('Front squat');
  });

  it('keeps every planned RPE within the phase ceiling and never prescribes a max', () => {
    for (const w of weeks) {
      const all = [w.template.primary, ...w.template.accessories].flatMap((e) => e.sets);
      for (const s of all) {
        expect(s.targetRpeMax).not.toBeNull();
        expect(s.targetRpeMax!).toBeLessThanOrEqual(RPE_CEILING[w.phase]);
        expect(s.targetRpeMin!).toBeLessThanOrEqual(s.targetRpeMax!);
      }
    }
    // Rebuild starts conservatively
    expect(weeks[0]!.template.primary.sets.every((s) => s.targetRpeMin === 5 && s.targetRpeMax === 6)).toBe(true);
  });

  it('uses RPE only — no percentage loading anywhere', () => {
    const text = JSON.stringify(DEFAULT_WEEKS);
    expect(text).not.toMatch(/\d+\s?%/);
    expect(text).not.toMatch(/percent/i);
  });

  it('defines objective, rest, warm-up, accessories, cues, duration and criteria each week', () => {
    for (const w of weeks) {
      expect(w.objective.length).toBeGreaterThan(20);
      expect(w.estimatedDurationMin).toBeGreaterThanOrEqual(60);
      expect(w.estimatedDurationMin).toBeLessThanOrEqual(75);
      expect(w.template.primary.restSec).toBeGreaterThanOrEqual(120);
      expect(w.template.warmup.length).toBeGreaterThanOrEqual(5);
      expect(w.template.primary.cues.length).toBeGreaterThanOrEqual(3);
      expect(w.template.accessories.length).toBeGreaterThanOrEqual(2);
      expect(w.template.accessories.length).toBeLessThanOrEqual(3);
      expect(w.progressionCriteria.progress && w.progressionCriteria.repeat && w.progressionCriteria.reduce).toBeTruthy();
    }
  });

  it('warm-ups cover ankle, calf, hip, squat position and loaded preparation', () => {
    for (const w of weeks) {
      const foci = new Set(w.template.warmup.map((x) => x.focus));
      for (const f of ['Ankle dorsiflexion', 'Calf mobility', 'Hip mobility', 'Squat position', 'Loaded preparation']) expect(foci).toContain(f);
    }
  });

  it('rotates accessories rather than including every one every session', () => {
    const names = new Set(weeks.flatMap((w) => w.template.accessories.map((a) => a.name)));
    expect(names.size).toBeGreaterThanOrEqual(6);
    for (const w of weeks) expect(w.template.accessories.length).toBeLessThan(names.size);
  });

  it('ends with a review session, not a 1RM test', () => {
    const last = weeks[11]!;
    expect(last.title).toMatch(/review/i);
    expect(last.template.primary.sets.every((s) => (s.reps ?? 0) >= 2)).toBe(true);
  });

  it('produces records that pass schema validation, with unique stable ids', () => {
    const ids = new Set<string>();
    for (const w of weeks) {
      expect(ProgrammeWeek.safeParse(w).success).toBe(true);
      expect(w.programmeId).toBe(programme.id);
      for (const id of [w.id, w.template.primary.id, ...w.template.warmup.map((x) => x.id), ...w.template.primary.sets.map((s) => s.id)]) {
        expect(ids.has(id)).toBe(false);
        ids.add(id);
      }
    }
  });
});

describe('instantiateSession', () => {
  it('snapshots the template so later edits do not change the session', () => {
    const week = buildProgramme().weeks[0]!;
    const session = instantiateSession(week);
    expect(WorkoutSession.safeParse(session).success).toBe(true);
    const plannedBefore = session.exercises[0]!.sets.map((s) => s.plannedReps);
    week.template.primary.sets[0]!.reps = 1;
    week.template.warmup[0]!.name = 'Changed';
    expect(session.exercises[0]!.sets.map((s) => s.plannedReps)).toEqual(plannedBefore);
    expect(session.warmup[0]!.name).not.toBe('Changed');
  });

  it('pre-populates planned values and leaves actual values empty (null, not 0)', () => {
    const session = instantiateSession(buildProgramme().weeks[0]!);
    for (const s of session.exercises[0]!.sets) {
      expect(s.plannedReps).toBe(6);
      expect(s.actualReps).toBeNull();
      expect(s.weightKg).toBeNull();
      expect(s.rpe).toBeNull();
      expect(s.completed).toBe(false);
    }
    expect(session.readiness.hipGroin).toBeNull();
  });
});

describe('describeSets', () => {
  it('collapses identical sets', () => {
    expect(describeSets([
      { reps: 3, targetRpeMin: 7, targetRpeMax: 8 },
      { reps: 4, targetRpeMin: 7, targetRpeMax: 7 },
      { reps: 4, targetRpeMin: 7, targetRpeMax: 7 },
    ])).toBe('1 × 3 @ RPE 7–8, 2 × 4 @ RPE 7');
  });
});

describe('Hyrox Prep placeholder track', () => {
  const { programme, weeks } = buildProgramme(1, HYROX_PREP);

  it('builds four valid weeks tagged with its own track id', () => {
    expect(programme).toMatchObject({ trackId: 'hyrox-prep', weekCount: 4 });
    expect(weeks.map((w) => w.weekNumber)).toEqual([1, 2, 3, 4]);
    for (const w of weeks) expect(ProgrammeWeek.safeParse(w).success).toBe(true);
    expect(new Set(TRACKS.map((t) => t.id)).size).toBe(TRACKS.length);
  });

  it('uses RPE only, within the phase ceilings', () => {
    for (const w of weeks) {
      for (const s of [w.template.primary, ...w.template.accessories].flatMap((e) => e.sets)) {
        expect(s.targetRpeMax!).toBeLessThanOrEqual(RPE_CEILING[w.phase]);
      }
    }
    expect(JSON.stringify(HYROX_PREP)).not.toMatch(/%|1RM|percent/i);
  });

  it('is clearly labelled as a placeholder', () => {
    expect(HYROX_PREP.name).toMatch(/placeholder/i);
    for (const w of weeks) expect(w.objective).toMatch(/Placeholder/);
  });
});
