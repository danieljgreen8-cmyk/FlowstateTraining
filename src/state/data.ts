import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { getActiveProgramme, getAppSettings, getWeeks } from '../db/repository';
import type { AppSettings, Programme, ProgrammeWeek, ProgressionSuggestion, UserProfile, WorkoutSession } from '../domain/schema';

export interface AppData {
  settings: AppSettings;
  profile: UserProfile | null;
  programme: Programme | null;
  /** Every programme stored on the device (all tracks and cycles), newest first. */
  programmes: Programme[];
  weeks: ProgrammeWeek[];
  /** All sessions, newest first. */
  sessions: WorkoutSession[];
  suggestions: ProgressionSuggestion[];
}

/**
 * Live view of the whole (small) dataset. Re-renders when any table changes,
 * including changes written from another tab.
 */
export function useAppData(): AppData | undefined {
  return useLiveQuery(async () => {
    const [settings, profile, programme, programmes, sessions, suggestions] = await Promise.all([
      getAppSettings(),
      db.settings.get('profile'),
      getActiveProgramme(),
      db.programmes.toArray(),
      db.sessions.toArray(),
      db.suggestions.toArray(),
    ]);
    const weeks = programme ? await getWeeks(programme.id) : [];
    programmes.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    sessions.sort((a, b) => (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt));
    return {
      settings,
      profile: profile && profile.id === 'profile' ? profile : null,
      programme: programme ?? null,
      programmes,
      weeks,
      sessions,
      suggestions,
    };
  }, []);
}

/** Completed sessions oldest → newest. */
export function completedChronological(sessions: WorkoutSession[]): WorkoutSession[] {
  return sessions
    .filter((s) => s.status === 'completed')
    .sort((a, b) => (a.completedAt ?? a.createdAt).localeCompare(b.completedAt ?? b.createdAt));
}

export function formatDate(iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB', opts);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
