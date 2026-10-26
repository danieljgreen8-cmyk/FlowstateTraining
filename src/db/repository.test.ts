import { describe, expect, it } from 'vitest';
import { db } from './database';
import {
  completeSession,
  decideSuggestion,
  deleteSession,
  deleteTrainingHistory,
  getActiveProgramme,
  getWeeks,
  initialise,
  latestProgrammeFor,
  resetProgrammeTemplates,
  saveSession,
  saveWeek,
  startNewCycle,
  startOrResumeSession,
  startTrack,
  switchToProgramme,
} from './repository';
import Dexie from 'dexie';
import { AppError } from './errors';
import { SquatDatabase } from './database';
import type { WorkoutSession } from '../domain/schema';
import { SQUAT_REBUILD_TRACK_ID } from '../tracks/ids';

async function setup() {
  await initialise();
  await startTrack(SQUAT_REBUILD_TRACK_ID);
  const programme = (await getActiveProgramme())!;
  const weeks = await getWeeks(programme.id);
  return { programme, weeks };
}

function logPrimary(s: WorkoutSession, kg: number, rpe: number): WorkoutSession {
  const [primary, ...rest] = s.exercises;
  return {
    ...s,
    exercises: [
      { ...primary!, sets: primary!.sets.map((x) => ({ ...x, weightKg: kg, actualReps: x.plannedReps, rpe, completed: true, completedAt: new Date().toISOString() })) },
      ...rest,
    ],
    readiness: { ...s.readiness, readiness: 4, sleep: 4, hipGroin: 1, ankleStiffness: 2, confidence: 4 },
    review: { ...s.review, sessionRpe: 7, hipGroin: 1, ankleStiffness: 2, confidence: 4, technique: 4 },
  };
}

describe('initialise and tracks', () => {
  it('seeds settings idempotently but creates no programme until a track is chosen', async () => {
    await Promise.all([initialise(), initialise()]);
    await initialise();
    expect(await db.programmes.count()).toBe(0);
    expect(await db.settings.get('app')).toMatchObject({ unit: 'kg', onboardingCompletedAt: null });
  });

  it('starting a track creates one active 12-week programme tagged with the track', async () => {
    await initialise();
    const p = await startTrack(SQUAT_REBUILD_TRACK_ID);
    expect(p).toMatchObject({ trackId: SQUAT_REBUILD_TRACK_ID, name: '12-Week Squat Rebuild', cycle: 1, active: true, weekCount: 12 });
    expect(await db.weeks.where('programmeId').equals(p.id).count()).toBe(12);
  });

  it('keeps exactly one active programme even if a track is started twice at once', async () => {
    await initialise();
    await Promise.all([startTrack(SQUAT_REBUILD_TRACK_ID), startTrack(SQUAT_REBUILD_TRACK_ID)]);
    expect(await db.programmes.filter((p) => p.active).count()).toBe(1);
  });

  it('rejects an unknown track without changing anything', async () => {
    await initialise();
    await expect(startTrack('no-such-track')).rejects.toBeInstanceOf(AppError);
    expect(await db.programmes.count()).toBe(0);
  });

  it('upgrades a version-1 database: existing programmes join the squat track', async () => {
    const name = 'migration-test';
    const v1 = new Dexie(name);
    v1.version(1).stores({ programmes: 'id, active, createdAt', weeks: 'id', sessions: 'id', suggestions: 'id', settings: 'id' });
    await v1.table('programmes').add({ id: 'p1', name: '12-week squat rebuild', cycle: 1, weekCount: 12, active: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
    v1.close();
    const upgraded = new SquatDatabase(name);
    expect(await upgraded.programmes.get('p1')).toMatchObject({ trackId: SQUAT_REBUILD_TRACK_ID, name: '12-Week Squat Rebuild' });
    upgraded.close();
    await Dexie.delete(name);
  });
});

describe('sessions', () => {
  it('creates a session once and resumes it thereafter (no duplicates, even concurrently)', async () => {
    const { weeks } = await setup();
    const [a, b, c] = await Promise.all([startOrResumeSession(weeks[0]!.id), startOrResumeSession(weeks[0]!.id), startOrResumeSession(weeks[0]!.id)]);
    expect(new Set([a.id, b.id, c.id]).size).toBe(1);
    expect(await db.sessions.count()).toBe(1);
    const again = await startOrResumeSession(weeks[0]!.id);
    expect(again.id).toBe(a.id);
  });

  it('persists every change and restores the exact state', async () => {
    const { weeks } = await setup();
    const s = await startOrResumeSession(weeks[0]!.id);
    const edited: WorkoutSession = {
      ...s,
      readiness: { ...s.readiness, hipGroin: 1, notes: 'felt good' },
      warmup: s.warmup.map((w, i) => (i < 2 ? { ...w, done: true } : w)),
    };
    edited.exercises[0]!.sets[0] = { ...edited.exercises[0]!.sets[0]!, weightKg: 82.5, actualReps: 6, rpe: 5.5, completed: true, completedAt: new Date().toISOString() };
    await saveSession(edited);
    const reopened = await startOrResumeSession(weeks[0]!.id);
    expect(reopened.status).toBe('in_progress');
    expect(reopened.readiness.notes).toBe('felt good');
    expect(reopened.warmup.filter((w) => w.done)).toHaveLength(2);
    expect(reopened.exercises[0]!.sets[0]).toMatchObject({ weightKg: 82.5, actualReps: 6, rpe: 5.5, completed: true });
    expect(reopened.exercises[0]!.sets[1]!.weightKg).toBeNull();
    expect(Date.parse(reopened.updatedAt)).toBeGreaterThanOrEqual(Date.parse(s.updatedAt));
  });

  it('refuses to store invalid data', async () => {
    const { weeks } = await setup();
    const s = await startOrResumeSession(weeks[0]!.id);
    s.exercises[0]!.sets[0]!.rpe = 12;
    await expect(saveSession(s)).rejects.toBeInstanceOf(AppError);
    const stored = await db.sessions.get(s.id);
    expect(stored!.exercises[0]!.sets[0]!.rpe).toBeNull();
  });

  it('refuses to resurrect a deleted session through autosave', async () => {
    const { weeks } = await setup();
    const s = await startOrResumeSession(weeks[0]!.id);
    await deleteSession(s.id);
    await expect(saveSession(s)).rejects.toThrow(/deleted/);
    expect(await db.sessions.count()).toBe(0);
  });

  it('completes a session with a timestamp and a progression suggestion, atomically', async () => {
    const { weeks } = await setup();
    const s = logPrimary(await startOrResumeSession(weeks[0]!.id), 80, 6);
    const { session, suggestion } = await completeSession(s);
    expect(session.status).toBe('completed');
    expect(session.completedAt).not.toBeNull();
    expect(suggestion).toMatchObject({ sourceSessionId: s.id, variation: 'back_squat', targetWeekNumber: 3, action: 'progress', status: 'pending' });
    expect(await db.suggestions.count()).toBe(1);
    // Re-opening the same week returns the completed session, not a new one.
    expect((await startOrResumeSession(weeks[0]!.id)).id).toBe(s.id);
    expect(await db.sessions.count()).toBe(1);
  });

  it('completing twice does not duplicate suggestions', async () => {
    const { weeks } = await setup();
    const s = logPrimary(await startOrResumeSession(weeks[0]!.id), 80, 6);
    await completeSession(s);
    await completeSession(s);
    expect(await db.suggestions.count()).toBe(1);
  });

  it('allows a completed session to be edited, keeping completion and recording amendments', async () => {
    const { weeks } = await setup();
    const { session } = await completeSession(logPrimary(await startOrResumeSession(weeks[0]!.id), 80, 6));
    const amended = { ...session, amendedAt: [new Date().toISOString()], review: { ...session.review, notes: 'Corrected' } };
    amended.exercises[0]!.sets[0]!.rpe = 8;
    await saveSession(amended);
    const stored = (await db.sessions.get(session.id))!;
    expect(stored.status).toBe('completed');
    expect(stored.completedAt).toBe(session.completedAt);
    expect(stored.amendedAt).toHaveLength(1);
    expect(stored.review.notes).toBe('Corrected');
    // The still-pending suggestion is re-evaluated against the corrected data.
    const sug = (await db.suggestions.where('sourceSessionId').equals(session.id).first())!;
    expect(sug.action).toBe('reduce');
  });

  it('attaches the suggestion to the next same-variation session and records decisions', async () => {
    const { weeks } = await setup();
    const { suggestion } = await completeSession(logPrimary(await startOrResumeSession(weeks[0]!.id), 80, 6));
    await decideSuggestion(suggestion.id, 'modified', 'Repeat 80 kg');
    const week3 = await startOrResumeSession(weeks[2]!.id);
    expect(week3.appliedSuggestionId).toBe(suggestion.id);
    const week2 = await startOrResumeSession(weeks[1]!.id);
    expect(week2.appliedSuggestionId).toBeNull();
    expect(await db.suggestions.get(suggestion.id)).toMatchObject({ status: 'modified', userNote: 'Repeat 80 kg' });
  });
});

describe('templates vs history', () => {
  it('editing a template never rewrites existing sessions', async () => {
    const { weeks } = await setup();
    const { session } = await completeSession(logPrimary(await startOrResumeSession(weeks[0]!.id), 80, 6));
    const w = weeks[0]!;
    await saveWeek({ ...w, template: { ...w.template, primary: { ...w.template.primary, name: 'Pause back squat', sets: w.template.primary.sets.slice(0, 2) } } });
    const stored = (await db.sessions.get(session.id))!;
    expect(stored.exercises[0]!.name).toBe('Back squat');
    expect(stored.exercises[0]!.sets).toHaveLength(4);
    expect((await db.weeks.get(w.id))!.template.primary.name).toBe('Pause back squat');
  });

  it('rejects an invalid template edit', async () => {
    const { weeks } = await setup();
    await expect(saveWeek({ ...weeks[0]!, title: 'x'.repeat(81) })).rejects.toBeInstanceOf(AppError);
  });

  it('restoring default templates keeps week ids and sessions', async () => {
    const { weeks } = await setup();
    const s = await startOrResumeSession(weeks[0]!.id);
    await saveWeek({ ...weeks[0]!, title: 'Edited' });
    await resetProgrammeTemplates();
    const after = await getWeeks(weeks[0]!.programmeId);
    expect(after.map((w) => w.id)).toEqual(weeks.map((w) => w.id));
    expect(after[0]!.title).toBe('Re-establish the back squat');
    expect(await db.sessions.get(s.id)).toBeDefined();
  });

  it('starting a new cycle keeps history and starts again at week 1', async () => {
    const { weeks, programme } = await setup();
    await completeSession(logPrimary(await startOrResumeSession(weeks[0]!.id), 80, 6));
    const next = await startNewCycle();
    expect(next.cycle).toBe(2);
    expect((await getActiveProgramme())!.id).toBe(next.id);
    expect((await db.programmes.get(programme.id))!.active).toBe(false);
    expect(await db.sessions.count()).toBe(1);
    const newWeeks = await getWeeks(next.id);
    const s = await startOrResumeSession(newWeeks[0]!.id);
    expect(s.status).toBe('in_progress');
    expect(await db.sessions.count()).toBe(2);
  });

  it('deleting history keeps the programme and settings', async () => {
    const { weeks } = await setup();
    await completeSession(logPrimary(await startOrResumeSession(weeks[0]!.id), 80, 6));
    await deleteTrainingHistory();
    expect(await db.sessions.count()).toBe(0);
    expect(await db.suggestions.count()).toBe(0);
    expect(await db.weeks.count()).toBe(12);
    expect(await db.settings.get('app')).toBeDefined();
  });
});

describe('switching programmes', () => {
  it('reactivates an earlier cycle without touching weeks, sessions or suggestions', async () => {
    const { programme: first, weeks } = await setup();
    const s = await startOrResumeSession(weeks[0]!.id);
    await completeSession(logPrimary(s, 80, 6));
    const second = await startNewCycle();
    const before = { weeks: await db.weeks.toArray(), sessions: await db.sessions.toArray(), suggestions: await db.suggestions.toArray() };

    const switched = await switchToProgramme(first.id);
    expect(switched).toMatchObject({ id: first.id, active: true });
    expect((await getActiveProgramme())!.id).toBe(first.id);
    expect((await db.programmes.get(second.id))!.active).toBe(false);
    expect(await db.programmes.filter((p) => p.active).count()).toBe(1);
    expect(await db.weeks.toArray()).toEqual(before.weeks);
    expect(await db.sessions.toArray()).toEqual(before.sessions);
    expect(await db.suggestions.toArray()).toEqual(before.suggestions);

    // And back again.
    await switchToProgramme(second.id);
    expect((await getActiveProgramme())!.id).toBe(second.id);
    expect(await db.programmes.count()).toBe(2);
  });

  it('switching to the active programme is a no-op', async () => {
    const { programme } = await setup();
    await switchToProgramme(programme.id);
    expect(await db.programmes.toArray()).toEqual([programme]);
  });

  it('rejects a missing programme or an unavailable track without changing anything', async () => {
    const { programme } = await setup();
    await expect(switchToProgramme('nope')).rejects.toBeInstanceOf(AppError);
    await db.programmes.add({ ...programme, id: 'future', trackId: 'from-a-newer-app', active: false });
    await expect(switchToProgramme('future')).rejects.toThrow(/not available/);
    expect((await getActiveProgramme())!.id).toBe(programme.id);
  });

  it('picks the active, else the latest cycle, of a track to resume', async () => {
    const { programme: first } = await setup();
    const second = await startNewCycle();
    const all = await db.programmes.toArray();
    expect(latestProgrammeFor(SQUAT_REBUILD_TRACK_ID, all)!.id).toBe(second.id);
    await switchToProgramme(first.id);
    expect(latestProgrammeFor(SQUAT_REBUILD_TRACK_ID, await db.programmes.toArray())!.id).toBe(first.id);
    const paused = (await db.programmes.toArray()).map((p) => ({ ...p, active: false }));
    expect(latestProgrammeFor(SQUAT_REBUILD_TRACK_ID, paused)!.id).toBe(second.id);
    expect(latestProgrammeFor('other', all)).toBeUndefined();
  });
});
