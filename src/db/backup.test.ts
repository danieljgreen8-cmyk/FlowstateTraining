import { describe, expect, it } from 'vitest';
import { db } from './database';
import { applyBackup, createBackup, csvCell, parseBackup, serialiseBackup, sessionsToCsv } from './backup';
import { completeSession, getActiveProgramme, getWeeks, initialise, saveSession, startOrResumeSession, startTrack, deleteAllData } from './repository';
import { SQUAT_REBUILD_TRACK_ID } from '../tracks/ids';

async function seedWithSession(kg = 80) {
  await initialise();
  await startTrack(SQUAT_REBUILD_TRACK_ID);
  const programme = (await getActiveProgramme())!;
  const weeks = await getWeeks(programme.id);
  const s = await startOrResumeSession(weeks[0]!.id);
  s.exercises[0]!.sets = s.exercises[0]!.sets.map((x) => ({ ...x, weightKg: kg, actualReps: 6, rpe: 6, completed: true, completedAt: new Date().toISOString() }));
  s.review = { ...s.review, notes: 'Felt solid, "even" heels, comma, here', hipGroin: 1, sessionRpe: 7, confidence: 4, technique: 4 };
  s.readiness = { ...s.readiness, hipGroin: 1 };
  const { session } = await completeSession(s);
  return { programme, weeks, session };
}

describe('export', () => {
  it('produces a versioned file containing every table', async () => {
    await seedWithSession();
    const backup = await createBackup();
    expect(backup).toMatchObject({ format: 'squat-tracker-backup', formatVersion: 1, schemaVersion: 2 });
    expect(backup.data.weeks).toHaveLength(12);
    expect(backup.data.sessions).toHaveLength(1);
    expect(backup.data.suggestions).toHaveLength(1);
    expect(backup.data.settings).toHaveLength(2);
  });

  it('round-trips: export → wipe → import restores identical data', async () => {
    const { session } = await seedWithSession(92.5);
    const text = serialiseBackup(await createBackup());
    await deleteAllData();
    expect(await db.sessions.count()).toBe(0);

    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.summary).toMatchObject({ sessions: 1, completedSessions: 1, weeks: 12 });
    await applyBackup(parsed.backup, 'replace');

    expect(await db.sessions.get(session.id)).toEqual(session);
    expect((await db.settings.get('app')) as { lastBackupAt: string }).toMatchObject({ lastBackupAt: parsed.backup.exportedAt });
    expect(await db.programmes.filter((p) => p.active).count()).toBe(1);
    expect(await db.weeks.count()).toBe(12);
  });
});

describe('import validation', () => {
  it('rejects non-JSON, foreign JSON and newer versions without touching data', async () => {
    await seedWithSession();
    const before = await db.sessions.count();
    expect(parseBackup('not json')).toMatchObject({ ok: false });
    expect(parseBackup('{"hello":1}')).toMatchObject({ ok: false, errors: ['This file is not a Flowstate Training backup.'] });
    const newer = JSON.stringify({ format: 'squat-tracker-backup', formatVersion: 99 });
    const r = parseBackup(newer);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/newer version/);
    expect(await db.sessions.count()).toBe(before);
  });

  it('rejects files with invalid records and reports where', async () => {
    await seedWithSession();
    const backup = await createBackup();
    backup.data.sessions[0]!.exercises[0]!.sets[0]!.weightKg = -10;
    const r = parseBackup(JSON.stringify(backup));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toMatch(/data\.sessions\.0\.exercises\.0\.sets\.0\.weightKg/);
  });

  it('rejects inconsistent files (duplicate ids, weeks without a programme)', async () => {
    await seedWithSession();
    const backup = await createBackup();
    const dup = structuredClone(backup);
    dup.data.sessions.push(dup.data.sessions[0]!);
    expect(parseBackup(JSON.stringify(dup)).ok).toBe(false);
    const orphan = structuredClone(backup);
    orphan.data.programmes = [];
    expect(parseBackup(JSON.stringify(orphan)).ok).toBe(false);
  });
});

describe('backups from earlier versions', () => {
  it('imports a schema v1 backup (no track ids) and assigns the squat track', async () => {
    await seedWithSession();
    const backup = JSON.parse(serialiseBackup(await createBackup()));
    backup.schemaVersion = 1;
    for (const p of backup.data.programmes) delete p.trackId;
    await deleteAllData();
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    await applyBackup(parsed.backup, 'replace');
    expect(await getActiveProgramme()).toMatchObject({ trackId: SQUAT_REBUILD_TRACK_ID });
  });
});

describe('import modes', () => {
  it('merge adds missing sessions and never deletes existing ones', async () => {
    const { session: original } = await seedWithSession();
    const backupText = serialiseBackup(await createBackup());

    // Fresh device: different programme, one new local session.
    await deleteAllData();
    await startTrack(SQUAT_REBUILD_TRACK_ID);
    const localProgramme = (await getActiveProgramme())!;
    const local = await startOrResumeSession((await getWeeks(localProgramme.id))[1]!.id);

    const parsed = parseBackup(backupText);
    if (!parsed.ok) throw new Error('parse failed');
    const result = await applyBackup(parsed.backup, 'merge');
    expect(result.added).toBeGreaterThan(0);
    expect(await db.sessions.get(local.id)).toBeDefined();
    expect(await db.sessions.get(original.id)).toBeDefined();
    // The restored programme (with training activity) becomes the active one.
    const active = await db.programmes.filter((p) => p.active).toArray();
    expect(active).toHaveLength(1);
    expect(active[0]!.id).toBe(original.programmeId);
  });

  it('merge keeps the newer copy of a session', async () => {
    const { session } = await seedWithSession();
    const older = await createBackup();
    await saveSession({ ...session, review: { ...session.review, notes: 'Edited later' } });
    await applyBackup(older, 'merge');
    expect((await db.sessions.get(session.id))!.review.notes).toBe('Edited later');
  });

  it('replace removes data that is not in the backup', async () => {
    await initialise();
    const empty = await createBackup();
    await seedWithSession();
    expect(await db.sessions.count()).toBe(1);
    await applyBackup(empty, 'replace');
    expect(await db.sessions.count()).toBe(0);
  });
});

describe('CSV export', () => {
  it('writes one row per set with escaped text', async () => {
    const { session } = await seedWithSession();
    const csv = sessionsToCsv([session]);
    const lines = csv.trim().split('\r\n');
    const setCount = session.exercises.reduce((a, e) => a + e.sets.length, 0);
    expect(lines).toHaveLength(1 + setCount);
    expect(lines[0]).toMatch(/^session_id,date,week,/);
    expect(lines[1]).toContain(',Back squat,primary,1,');
    // planned_reps, rpe_min, rpe_max, actual_reps, weight_kg, actual_rpe, completed
    expect(lines[1]).toContain(',6,5,6,6,80,6,yes,');
  });

  it('escapes quotes, commas, newlines and formula prefixes', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell('=SUM(A1)')).toBe('"=SUM(A1)"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(82.5)).toBe('82.5');
  });
});
