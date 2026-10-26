/**
 * Backup export / import and CSV export.
 *
 * Import is two-phase: `parseBackup` validates the whole file (JSON syntax,
 * format/version, every record against the schema, referential integrity)
 * without touching the database; `applyBackup` then writes it in a single
 * transaction, either merging or — only when explicitly requested — replacing.
 */
import { z } from 'zod';
import { formatNumber } from '../domain/validation';
import {
  Programme,
  ProgrammeWeek,
  ProgressionSuggestion,
  SCHEMA_VERSION,
  SettingsRecord,
  WorkoutSession,
} from '../domain/schema';
import { nowIso } from '../domain/ids';
import { VARIATION_LABEL } from '../programme/defaultProgramme';
import { db, type SquatDatabase } from './database';
import { AppError, formatIssues } from './errors';
import { initialise, updateAppSettings } from './repository';

// The format id predates the Flowstate name; it stays unchanged so backups
// exported by earlier versions keep importing.
export const BACKUP_FORMAT = 'squat-tracker-backup';
export const BACKUP_FORMAT_VERSION = 1;

export const BackupFile = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.literal(BACKUP_FORMAT_VERSION),
  schemaVersion: z.number().int().min(1),
  exportedAt: z.iso.datetime({ offset: true }),
  appVersion: z.string().max(40),
  data: z.object({
    programmes: z.array(Programme),
    weeks: z.array(ProgrammeWeek),
    sessions: z.array(WorkoutSession),
    suggestions: z.array(ProgressionSuggestion),
    settings: z.array(SettingsRecord),
  }),
});
export type BackupFile = z.infer<typeof BackupFile>;

export const APP_VERSION = '1.1.0';

export async function createBackup(database: SquatDatabase = db): Promise<BackupFile> {
  return database.transaction('r', database.allTables, async () => ({
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowIso(),
    appVersion: APP_VERSION,
    data: {
      programmes: await database.programmes.toArray(),
      weeks: await database.weeks.toArray(),
      sessions: await database.sessions.toArray(),
      suggestions: await database.suggestions.toArray(),
      settings: await database.settings.toArray(),
    },
  }));
}

export function backupFileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `flowstate-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.json`;
}

export function serialiseBackup(backup: BackupFile): string {
  return JSON.stringify(backup, null, 2);
}

/** Record that a backup was exported (drives the "back up soon" reminder). */
export async function markBackedUp(database: SquatDatabase = db): Promise<void> {
  await updateAppSettings({ lastBackupAt: nowIso() }, database);
}

/**
 * Upgrade an older backup structure to the current format. Version 1 is the
 * only format so far; future versions add steps here.
 */
export function migrateBackup(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw;
  const r = raw as { format?: unknown; formatVersion?: unknown; schemaVersion?: unknown };
  if (r.format !== BACKUP_FORMAT) {
    throw new AppError('This file is not a Flowstate Training backup.');
  }
  if (typeof r.formatVersion === 'number' && r.formatVersion > BACKUP_FORMAT_VERSION) {
    throw new AppError('This backup was made by a newer version of the app. Update the app, then import again.');
  }
  if (typeof r.schemaVersion === 'number' && r.schemaVersion > SCHEMA_VERSION) {
    throw new AppError('This backup uses a newer data format. Update the app, then import again.');
  }
  return raw;
}

export interface BackupSummary {
  exportedAt: string;
  programmes: number;
  weeks: number;
  sessions: number;
  completedSessions: number;
  suggestions: number;
  firstSession: string | null;
  lastSession: string | null;
}

export type ParseOutcome =
  | { ok: true; backup: BackupFile; summary: BackupSummary; warnings: string[] }
  | { ok: false; errors: string[] };

export function parseBackup(text: string): ParseOutcome {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['The file is not valid JSON. Make sure you picked the original .json backup file.'] };
  }
  try {
    raw = migrateBackup(raw);
  } catch (e) {
    return { ok: false, errors: [e instanceof AppError ? e.userMessage : 'Unrecognised backup file.'] };
  }
  const parsed = BackupFile.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, errors: ['The backup failed validation — nothing was imported:', ...formatIssues(parsed.error, 8)] };
  }
  const backup = parsed.data;
  const { programmes, weeks, sessions, suggestions } = backup.data;
  const errors: string[] = [];
  const warnings: string[] = [];

  const dupes = (label: string, ids: string[]) => {
    if (new Set(ids).size !== ids.length) errors.push(`Duplicate ${label} identifiers found.`);
  };
  dupes('programme', programmes.map((p) => p.id));
  dupes('week', weeks.map((w) => w.id));
  dupes('session', sessions.map((s) => s.id));
  dupes('suggestion', suggestions.map((s) => s.id));

  const programmeIds = new Set(programmes.map((p) => p.id));
  const weekIds = new Set(weeks.map((w) => w.id));
  const sessionIds = new Set(sessions.map((s) => s.id));
  if (weeks.some((w) => !programmeIds.has(w.programmeId))) errors.push('Some programme weeks refer to a programme that is not in the file.');
  const orphanSessions = sessions.filter((s) => !weekIds.has(s.weekId)).length;
  if (orphanSessions) warnings.push(`${orphanSessions} session(s) refer to programme weeks not in the file. They will still appear in History.`);
  const orphanSuggestions = suggestions.filter((s) => !sessionIds.has(s.sourceSessionId)).length;
  if (orphanSuggestions) warnings.push(`${orphanSuggestions} suggestion(s) refer to missing sessions and will be ignored.`);
  if (errors.length) return { ok: false, errors: ['The backup is inconsistent — nothing was imported:', ...errors] };

  const dates = sessions.map((s) => s.completedAt ?? s.createdAt).sort();
  return {
    ok: true,
    backup,
    warnings,
    summary: {
      exportedAt: backup.exportedAt,
      programmes: programmes.length,
      weeks: weeks.length,
      sessions: sessions.length,
      completedSessions: sessions.filter((s) => s.status === 'completed').length,
      suggestions: suggestions.length,
      firstSession: dates[0] ?? null,
      lastSession: dates[dates.length - 1] ?? null,
    },
  };
}

export type ImportMode = 'merge' | 'replace';

export interface ImportResult {
  added: number;
  updated: number;
  unchanged: number;
}

/**
 * Write a validated backup.
 *  - merge:   records are matched by ID; new ones are added, and an existing
 *             record is overwritten only if the backup copy is newer
 *             (updatedAt). Nothing is deleted.
 *  - replace: all current data is deleted first. The caller must have
 *             obtained explicit confirmation.
 */
export async function applyBackup(backup: BackupFile, mode: ImportMode, database: SquatDatabase = db): Promise<ImportResult> {
  const result: ImportResult = { added: 0, updated: 0, unchanged: 0 };
  const sessionIds = new Set(backup.data.sessions.map((s) => s.id));
  const suggestions = backup.data.suggestions.filter((s) => sessionIds.has(s.sourceSessionId));

  await database.transaction('rw', database.allTables, async () => {
    if (mode === 'replace') {
      for (const t of database.allTables) await t.clear();
      await database.programmes.bulkPut(backup.data.programmes);
      await database.weeks.bulkPut(backup.data.weeks);
      await database.sessions.bulkPut(backup.data.sessions);
      await database.suggestions.bulkPut(suggestions);
      await database.settings.bulkPut(backup.data.settings);
      result.added = backup.data.programmes.length + backup.data.weeks.length + backup.data.sessions.length + suggestions.length;
    } else {
      const merge = async <T extends { id: string }>(
        rows: T[],
        get: (id: string) => Promise<T | undefined>,
        put: (row: T) => Promise<unknown>,
        stamp: (r: T) => string,
      ) => {
        for (const row of rows) {
          const existing = await get(row.id);
          if (!existing) {
            await put(row);
            result.added++;
          } else if (stamp(row) > stamp(existing)) {
            await put(row);
            result.updated++;
          } else {
            result.unchanged++;
          }
        }
      };
      const d = backup.data;
      await merge(d.programmes, (id) => database.programmes.get(id), (r) => database.programmes.put(r), (r) => r.updatedAt);
      await merge(d.weeks, (id) => database.weeks.get(id), (r) => database.weeks.put(r), (r) => r.updatedAt);
      await merge(d.sessions, (id) => database.sessions.get(id), (r) => database.sessions.put(r), (r) => r.updatedAt);
      await merge(suggestions, (id) => database.suggestions.get(id), (r) => database.suggestions.put(r), (r) => r.decidedAt ?? r.createdAt);
      // Profile: newer wins. App settings stay local (they describe this device).
      const profile = d.settings.find((s) => s.id === 'profile');
      if (profile) {
        await merge([profile], async () => { const s = await database.settings.get('profile'); return s?.id === 'profile' ? s : undefined; }, (r) => database.settings.put(r), (r) => r.updatedAt);
      }
      await normaliseActiveProgramme(database);
    }
  });
  await initialise(database);
  // The imported data is, by definition, already in a backup file.
  const settings = await database.settings.get('app');
  const last = settings?.id === 'app' ? settings.lastBackupAt : null;
  if (!last || last < backup.exportedAt) await updateAppSettings({ lastBackupAt: backup.exportedAt }, database);
  return result;
}

/**
 * After a merge there may be two active programmes (e.g. a freshly installed
 * app plus the restored one). Keep active the one with the most completed
 * sessions (ties: most recent activity, then newest), so restored history
 * drives the dashboard.
 */
async function normaliseActiveProgramme(database: SquatDatabase): Promise<void> {
  const active = await database.programmes.filter((p) => p.active).toArray();
  if (active.length <= 1) return;
  const scored = await Promise.all(
    active.map(async (p) => {
      const sessions = await database.sessions.where('programmeId').equals(p.id).toArray();
      return {
        p,
        completed: sessions.filter((s) => s.status === 'completed').length,
        last: sessions.map((s) => s.updatedAt).sort().pop() ?? '',
      };
    }),
  );
  scored.sort((a, b) => b.completed - a.completed || b.last.localeCompare(a.last) || b.p.createdAt.localeCompare(a.p.createdAt));
  for (const { p } of scored.slice(1)) await database.programmes.put({ ...p, active: false });
}

/* ───────────── CSV ───────────── */

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One row per set, across all sessions (oldest first). */
export function sessionsToCsv(sessions: WorkoutSession[]): string {
  const header = [
    'session_id', 'date', 'week', 'phase', 'variation', 'status', 'exercise', 'role', 'set', 'set_label',
    'planned_reps', 'target_rpe_min', 'target_rpe_max', 'actual_reps', 'weight_kg', 'actual_rpe', 'completed',
    'readiness', 'sleep', 'hip_groin_pre', 'ankle_pre', 'confidence_pre',
    'session_rpe', 'hip_groin_post', 'ankle_post', 'confidence_post', 'technique', 'duration_min',
  ];
  const rows = [header.join(',')];
  const sorted = [...sessions].sort((a, b) => (a.completedAt ?? a.createdAt).localeCompare(b.completedAt ?? b.createdAt));
  for (const s of sorted) {
    for (const ex of s.exercises) {
      ex.sets.forEach((set, i) => {
        rows.push(
          [
            s.id, (s.completedAt ?? s.createdAt).slice(0, 10), s.weekNumber, s.phase, VARIATION_LABEL[s.variation], s.status,
            ex.name, ex.role, i + 1, set.label,
            set.plannedReps, set.targetRpeMin, set.targetRpeMax, set.actualReps, formatNumber(set.weightKg), set.rpe, set.completed ? 'yes' : 'no',
            s.readiness.readiness, s.readiness.sleep, s.readiness.hipGroin, s.readiness.ankleStiffness, s.readiness.confidence,
            s.review.sessionRpe, s.review.hipGroin, s.review.ankleStiffness, s.review.confidence, s.review.technique, s.review.durationMin,
          ].map(csvCell).join(','),
        );
      });
    }
  }
  return rows.join('\r\n') + '\r\n';
}
