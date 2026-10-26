import type { z } from 'zod';

/** An error with a message written for the user, plus the technical cause. */
export class AppError extends Error {
  constructor(
    public readonly userMessage: string,
    public readonly cause?: unknown,
  ) {
    super(userMessage);
    this.name = 'AppError';
  }
}

export function formatIssues(error: z.ZodError, max = 5): string[] {
  return error.issues.slice(0, max).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
}

/** Turn an IndexedDB/Dexie failure into an actionable message. */
export function describeStorageError(err: unknown): string {
  if (err instanceof AppError) return err.userMessage;
  const name = (err as { name?: string } | null)?.name ?? '';
  if (name === 'QuotaExceededError' || name === 'QuotaExceeded') {
    return 'Storage is full. Export a backup, then free space on the device (Settings → General → iPhone Storage).';
  }
  if (name === 'InvalidStateError' || name === 'DatabaseClosedError') {
    return 'The database was closed by the system. Close and reopen the app; your last saved changes are kept.';
  }
  if (name === 'VersionError' || name === 'UpgradeError') {
    return 'The stored data is from a newer app version. Reload the app to update.';
  }
  if (name === 'MissingAPIError' || name === 'OpenFailedError') {
    return 'Storage is unavailable. Private Browsing blocks saving — open the app normally from the Home Screen.';
  }
  return `Could not save (${name || 'unknown error'}). Your entries are kept on screen — tap Retry.`;
}
