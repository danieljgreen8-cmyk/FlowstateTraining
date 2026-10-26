/**
 * IndexedDB database (via Dexie).
 *
 * Schema migrations: never edit an existing `version(n)` block once it has
 * shipped. To change the schema, add a new block, e.g.
 *
 *   this.version(3).stores({ sessions: 'id, weekId, status, variation, createdAt, completedAt, newIndex' })
 *     .upgrade(tx => tx.table('sessions').toCollection().modify(s => { s.newField = null; }));
 *
 * and bump SCHEMA_VERSION in domain/schema.ts so backups record it. Dexie
 * runs upgrades in order on the user's device the next time the app opens.
 */
import Dexie, { type EntityTable } from 'dexie';
import type { Programme, ProgrammeWeek, ProgressionSuggestion, SettingsRecord, WorkoutSession } from '../domain/schema';
import { SQUAT_REBUILD_TRACK_ID } from '../tracks/ids';

// Kept from the app's original name: renaming the database would orphan
// existing on-device data.
export const DB_NAME = 'squat-tracker';

export class SquatDatabase extends Dexie {
  programmes!: EntityTable<Programme, 'id'>;
  weeks!: EntityTable<ProgrammeWeek, 'id'>;
  sessions!: EntityTable<WorkoutSession, 'id'>;
  suggestions!: EntityTable<ProgressionSuggestion, 'id'>;
  settings!: EntityTable<SettingsRecord, 'id'>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      programmes: 'id, active, createdAt',
      weeks: 'id, programmeId, [programmeId+weekNumber]',
      sessions: 'id, weekId, programmeId, status, variation, createdAt, completedAt, updatedAt',
      suggestions: 'id, sourceSessionId, variation, status, createdAt',
      settings: 'id',
    });
    // v2 — training tracks: every programme records which track it belongs to.
    this.version(2)
      .stores({ programmes: 'id, active, createdAt, trackId' })
      .upgrade((tx) =>
        tx
          .table('programmes')
          .toCollection()
          .modify((p: { trackId?: string; name?: string }) => {
            p.trackId ??= SQUAT_REBUILD_TRACK_ID;
            if (p.name === '12-week squat rebuild') p.name = '12-Week Squat Rebuild';
          }),
      );
  }

  get allTables() {
    return [this.programmes, this.weeks, this.sessions, this.suggestions, this.settings];
  }
}

export const db = new SquatDatabase();
