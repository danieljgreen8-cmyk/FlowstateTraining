/**
 * Repository — every read/write of training data goes through here.
 *
 * Multi-record operations run inside Dexie read-write transactions so they
 * are atomic: a crash or the app being killed mid-operation leaves the
 * database in its previous consistent state.
 */
import { newId, nowIso } from '../domain/ids';
import { evaluateSession } from '../domain/progression';
import {
  AppSettings,
  ProgrammeWeek as ProgrammeWeekSchema,
  SCHEMA_VERSION,
  UserProfile,
  WorkoutSession as WorkoutSessionSchema,
  type Programme,
  type ProgrammeWeek,
  type ProgressionSuggestion,
  type WorkoutSession,
} from '../domain/schema';
import { buildProgramme, buildWeekTemplate, instantiateSession } from '../programme/build';
import { getTrack } from '../tracks/registry';
import { db, type SquatDatabase } from './database';
import { AppError, formatIssues } from './errors';

export function defaultAppSettings(): AppSettings {
  return {
    id: 'app',
    schemaVersion: SCHEMA_VERSION,
    unit: 'kg',
    onboardingCompletedAt: null,
    disclaimerAcceptedAt: null,
    lastBackupAt: null,
    restTimerSound: true,
    updatedAt: nowIso(),
  };
}

export function defaultProfile(): UserProfile {
  return {
    id: 'profile',
    name: '',
    // Blank by design: personal numbers and notes are entered in Settings and
    // never ship in the (public) source.
    previousBackSquat1RmKg: null,
    estimatedBackSquat1RmKg: null,
    heavyFrontSquatKg: null,
    notes: '',
    updatedAt: nowIso(),
  };
}

/**
 * Create settings if missing. Idempotent. No programme is created here — the
 * user chooses a training track first (see startTrack).
 */
export async function initialise(database: SquatDatabase = db): Promise<void> {
  await database.transaction('rw', database.settings, async () => {
    if (!(await database.settings.get('app'))) await database.settings.put(defaultAppSettings());
    if (!(await database.settings.get('profile'))) await database.settings.put(defaultProfile());
  });
}

/**
 * Begin a training track: deactivate the current programme (its history is
 * kept) and create a fresh programme for the track at Week 1. Cycles are
 * numbered per track. Atomic, so a double tap cannot create two programmes.
 */
export async function startTrack(trackId: string, database: SquatDatabase = db): Promise<Programme> {
  const track = getTrack(trackId);
  if (!track) throw new AppError('That training track is not available in this version of the app.');
  return database.transaction('rw', database.programmes, database.weeks, async () => {
    const all = await database.programmes.toArray();
    const now = nowIso();
    await database.programmes.bulkPut(all.map((p) => ({ ...p, active: false, updatedAt: p.active ? now : p.updatedAt })));
    const cycle = Math.max(0, ...all.filter((p) => p.trackId === trackId).map((p) => p.cycle)) + 1;
    const { programme, weeks } = buildProgramme(cycle, track);
    await database.programmes.add(programme);
    await database.weeks.bulkAdd(weeks);
    return programme;
  });
}

/**
 * Make an existing programme the active one (switch track, or go back to an
 * earlier cycle). Only the `active` flags change — weeks, sessions and
 * suggestions are untouched. Atomic, so exactly one programme stays active.
 */
export async function switchToProgramme(programmeId: string, database: SquatDatabase = db): Promise<Programme> {
  return database.transaction('rw', database.programmes, async () => {
    const target = await database.programmes.get(programmeId);
    if (!target) throw new AppError('That programme is no longer on this device.');
    if (!getTrack(target.trackId)) throw new AppError('That programme’s track is not available in this version of the app.');
    const all = await database.programmes.toArray();
    const now = nowIso();
    const next = all.map((p) => {
      const active = p.id === programmeId;
      return active === p.active ? p : { ...p, active, updatedAt: now };
    });
    await database.programmes.bulkPut(next);
    return next.find((p) => p.id === programmeId)!;
  });
}

/** The programme to resume for a track: its active one, else its latest cycle. */
export function latestProgrammeFor(trackId: string, programmes: Programme[]): Programme | undefined {
  return programmes
    .filter((p) => p.trackId === trackId)
    .sort((a, b) => Number(b.active) - Number(a.active) || b.cycle - a.cycle)[0];
}

export async function getAppSettings(database: SquatDatabase = db): Promise<AppSettings> {
  const s = await database.settings.get('app');
  return s && s.id === 'app' ? s : defaultAppSettings();
}

export async function updateAppSettings(patch: Partial<Omit<AppSettings, 'id'>>, database: SquatDatabase = db): Promise<void> {
  await database.transaction('rw', database.settings, async () => {
    const current = await getAppSettings(database);
    await database.settings.put({ ...current, ...patch, id: 'app', updatedAt: nowIso() });
  });
}

export async function updateProfile(patch: Partial<Omit<UserProfile, 'id'>>, database: SquatDatabase = db): Promise<void> {
  await database.transaction('rw', database.settings, async () => {
    const current = await database.settings.get('profile');
    const base = current && current.id === 'profile' ? current : defaultProfile();
    const next = { ...base, ...patch, id: 'profile' as const, updatedAt: nowIso() };
    const parsed = UserProfile.safeParse(next);
    if (!parsed.success) throw new AppError(`Profile not saved: ${formatIssues(parsed.error).join('; ')}`);
    await database.settings.put(parsed.data);
  });
}

export async function getActiveProgramme(database: SquatDatabase = db): Promise<Programme | undefined> {
  return database.programmes.filter((p) => p.active).first();
}

export async function getWeeks(programmeId: string, database: SquatDatabase = db): Promise<ProgrammeWeek[]> {
  return database.weeks.where('programmeId').equals(programmeId).sortBy('weekNumber');
}

/** The suggestion that applies to a given week (pending or accepted/modified). */
export async function suggestionForWeek(week: ProgrammeWeek, database: SquatDatabase = db): Promise<ProgressionSuggestion | undefined> {
  const sessions = await database.sessions.where('programmeId').equals(week.programmeId).toArray();
  const sourceIds = new Set(sessions.map((s) => s.id));
  const candidates = await database.suggestions
    .where('variation')
    .equals(week.variation)
    .filter((s) => s.targetWeekNumber === week.weekNumber && sourceIds.has(s.sourceSessionId) && s.status !== 'dismissed')
    .toArray();
  return candidates.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

/**
 * Open the session for a week, creating it only if none exists.
 * Runs in one transaction, so double taps or concurrent calls cannot
 * create duplicate sessions for the same week.
 */
export async function startOrResumeSession(weekId: string, database: SquatDatabase = db): Promise<WorkoutSession> {
  return database.transaction('rw', database.sessions, database.weeks, database.suggestions, async () => {
    const existing = await database.sessions.where('weekId').equals(weekId).toArray();
    const inProgress = existing.find((s) => s.status === 'in_progress');
    if (inProgress) return inProgress;
    const completed = existing.find((s) => s.status === 'completed');
    if (completed) return completed;
    const week = await database.weeks.get(weekId);
    if (!week) throw new AppError('That programme week no longer exists.');
    const suggestion = await suggestionForWeek(week, database);
    const session = instantiateSession(week, suggestion?.id ?? null);
    await database.sessions.add(session);
    return session;
  });
}

export function validateSession(session: WorkoutSession): WorkoutSession {
  const parsed = WorkoutSessionSchema.safeParse(session);
  if (!parsed.success) throw new AppError(`Not saved — invalid data: ${formatIssues(parsed.error, 2).join('; ')}`);
  return parsed.data;
}

/**
 * Persist the full session state (autosave target). Edits to a completed
 * session stay completed (history is amended, not replaced — the caller
 * appends to `amendedAt`) and refresh a still-pending suggestion.
 */
export async function saveSession(session: WorkoutSession, database: SquatDatabase = db): Promise<WorkoutSession> {
  const next = validateSession({ ...session, updatedAt: nowIso() });
  await database.transaction('rw', database.sessions, database.suggestions, database.programmes, async () => {
    const stored = await database.sessions.get(next.id);
    if (!stored) throw new AppError('This session was deleted. Go back to the dashboard.');
    await database.sessions.put(next);
    if (next.status === 'completed') await refreshPendingSuggestion(next, database);
  });
  return next;
}

async function completedHistory(database: SquatDatabase): Promise<WorkoutSession[]> {
  return database.sessions.where('status').equals('completed').sortBy('completedAt');
}

async function weekCountFor(programmeId: string, database: SquatDatabase): Promise<number> {
  return (await database.programmes.get(programmeId))?.weekCount ?? 12;
}

async function refreshPendingSuggestion(session: WorkoutSession, database: SquatDatabase): Promise<void> {
  const existing = await database.suggestions.where('sourceSessionId').equals(session.id).toArray();
  const pending = existing.find((s) => s.status === 'pending');
  if (!pending) return;
  const draft = evaluateSession(session, { history: await completedHistory(database), weekCount: await weekCountFor(session.programmeId, database) });
  await database.suggestions.put({ ...pending, ...draft });
}

/** Mark complete and generate the progression suggestion, atomically. */
export async function completeSession(session: WorkoutSession, database: SquatDatabase = db): Promise<{ session: WorkoutSession; suggestion: ProgressionSuggestion }> {
  const now = nowIso();
  const next = validateSession({ ...session, status: 'completed', completedAt: session.completedAt ?? now, updatedAt: now });
  return database.transaction('rw', database.sessions, database.suggestions, database.programmes, async () => {
    await database.sessions.put(next);
    const draft = evaluateSession(next, { history: await completedHistory(database), weekCount: await weekCountFor(next.programmeId, database) });
    // Replace any undecided suggestion from this session (e.g. re-completion).
    const old = await database.suggestions.where('sourceSessionId').equals(next.id).toArray();
    await database.suggestions.bulkDelete(old.filter((s) => s.status === 'pending').map((s) => s.id));
    const suggestion: ProgressionSuggestion = { ...draft, id: newId(), status: 'pending', userNote: '', createdAt: now, decidedAt: null };
    await database.suggestions.add(suggestion);
    return { session: next, suggestion };
  });
}

export async function decideSuggestion(
  id: string,
  status: 'accepted' | 'modified' | 'dismissed',
  userNote: string,
  database: SquatDatabase = db,
): Promise<void> {
  const updated = await database.suggestions.update(id, { status, userNote: userNote.slice(0, 1000), decidedAt: nowIso() });
  if (!updated) throw new AppError('Suggestion not found.');
}

export async function deleteSession(id: string, database: SquatDatabase = db): Promise<void> {
  await database.transaction('rw', database.sessions, database.suggestions, async () => {
    await database.sessions.delete(id);
    await database.suggestions.where('sourceSessionId').equals(id).delete();
  });
}

/** Save an edited week template. Never touches existing sessions. */
export async function saveWeek(week: ProgrammeWeek, database: SquatDatabase = db): Promise<ProgrammeWeek> {
  const parsed = ProgrammeWeekSchema.safeParse({ ...week, updatedAt: nowIso() });
  if (!parsed.success) throw new AppError(`Week not saved: ${formatIssues(parsed.error, 2).join('; ')}`);
  await database.weeks.put(parsed.data);
  return parsed.data;
}

/** Restore the default templates for the active programme. Sessions untouched. */
export async function resetProgrammeTemplates(database: SquatDatabase = db): Promise<void> {
  await database.transaction('rw', database.programmes, database.weeks, async () => {
    const programme = await getActiveProgramme(database);
    if (!programme) return;
    const track = getTrack(programme.trackId);
    if (!track) throw new AppError('This programme’s track is not available in this version of the app.');
    const weeks = await getWeeks(programme.id, database);
    const now = nowIso();
    await database.weeks.bulkPut(
      track.weeks.map((spec) => {
        const existing = weeks.find((w) => w.weekNumber === spec.weekNumber);
        return {
          id: existing?.id ?? newId(),
          programmeId: programme.id,
          weekNumber: spec.weekNumber,
          phase: spec.phase,
          variation: spec.variation,
          title: spec.title,
          objective: spec.objective,
          estimatedDurationMin: spec.estimatedDurationMin,
          progressionCriteria: spec.criteria,
          template: buildWeekTemplate(spec),
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
      }),
    );
  });
}

/** Restart the current track from Week 1. Previous sessions remain in history. */
export async function startNewCycle(database: SquatDatabase = db): Promise<Programme> {
  const active = await getActiveProgramme(database);
  if (!active) throw new AppError('Choose a training track first.');
  return startTrack(active.trackId, database);
}

/** Delete all workout sessions and suggestions. Programme and settings kept. */
export async function deleteTrainingHistory(database: SquatDatabase = db): Promise<void> {
  await database.transaction('rw', database.sessions, database.suggestions, async () => {
    await database.sessions.clear();
    await database.suggestions.clear();
  });
}

/** Delete everything and return the app to first launch (track selection). */
export async function deleteAllData(database: SquatDatabase = db): Promise<void> {
  await database.transaction('rw', database.allTables, async () => {
    for (const t of database.allTables) await t.clear();
  });
  await initialise(database);
}
