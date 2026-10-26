/**
 * AutoSaver — persists the latest value of an object being edited.
 *
 *  - Debounced: rapid edits (typing a weight) coalesce into one write.
 *  - Serialised: never two writes in flight; a newer value queued during a
 *    write is written immediately after it.
 *  - Latest wins: only the most recent value is ever written.
 *  - Resilient: on failure the value is kept, status becomes "error", and the
 *    write is retried with back-off (and can be retried manually).
 *  - flush() forces an immediate write — used when the app is backgrounded
 *    (iOS may kill a backgrounded PWA without further warning).
 */
export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

export interface SaveStatus {
  state: SaveState;
  lastSavedAt: number | null;
  error: string | null;
}

export interface AutoSaverOptions<T> {
  write: (value: T) => Promise<void>;
  onStatus: (status: SaveStatus) => void;
  describeError?: (err: unknown) => string;
  delayMs?: number;
  retryDelaysMs?: number[];
}

export class AutoSaver<T> {
  private pending: { value: T } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  private retryIndex = 0;
  private status: SaveStatus = { state: 'idle', lastSavedAt: null, error: null };
  private disposed = false;

  constructor(private readonly opts: AutoSaverOptions<T>) {}

  get current(): SaveStatus {
    return this.status;
  }

  get hasUnsaved(): boolean {
    return this.pending !== null || this.inFlight !== null;
  }

  schedule(value: T): void {
    this.pending = { value };
    this.setStatus({ state: 'pending' });
    this.arm(this.opts.delayMs ?? 400);
  }

  /** Write any pending value now and wait until everything is persisted. */
  async flush(): Promise<void> {
    this.clearTimer();
    while (this.pending || this.inFlight) {
      if (this.inFlight) await this.inFlight.catch(() => undefined);
      else await this.run();
      if (this.status.state === 'error') throw new Error(this.status.error ?? 'Save failed');
    }
  }

  retry(): void {
    this.retryIndex = 0;
    this.arm(0);
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
  }

  private arm(delay: number) {
    this.clearTimer();
    this.timer = setTimeout(() => void this.run(), delay);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async run(): Promise<void> {
    this.timer = null;
    if (this.inFlight) return; // the in-flight write re-runs when it finishes
    if (!this.pending) return;
    const { value } = this.pending;
    this.pending = null;
    this.setStatus({ state: 'saving' });
    this.inFlight = (async () => {
      try {
        await this.opts.write(value);
        this.retryIndex = 0;
        if (!this.pending) this.setStatus({ state: 'saved', lastSavedAt: Date.now(), error: null });
      } catch (err) {
        // Keep the failed value unless something newer arrived meanwhile.
        if (!this.pending) this.pending = { value };
        const message = this.opts.describeError?.(err) ?? (err instanceof Error ? err.message : 'Save failed');
        this.setStatus({ state: 'error', error: message });
        const delays = this.opts.retryDelaysMs ?? [1000, 3000, 10000];
        const delay = delays[Math.min(this.retryIndex, delays.length - 1)]!;
        this.retryIndex++;
        if (!this.disposed && this.retryIndex <= delays.length) this.arm(delay);
        throw err;
      } finally {
        this.inFlight = null;
      }
    })();
    try {
      await this.inFlight;
    } catch {
      return;
    }
    if (this.pending && !this.disposed) await this.run();
  }

  private setStatus(patch: Partial<SaveStatus>) {
    this.status = { ...this.status, ...patch };
    if (patch.state && patch.state !== 'error') this.status.error = null;
    if (!this.disposed) this.opts.onStatus(this.status);
  }
}
