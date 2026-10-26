import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoSaver, type SaveStatus } from './autosave';

describe('AutoSaver', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function make(write: (v: number) => Promise<void>) {
    const statuses: SaveStatus['state'][] = [];
    const saver = new AutoSaver<number>({ write, onStatus: (s) => statuses.push(s.state), delayMs: 300, retryDelaysMs: [1000, 2000] });
    return { saver, statuses };
  }

  it('debounces rapid edits into one write of the latest value', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const { saver, statuses } = make(write);
    saver.schedule(1);
    saver.schedule(2);
    saver.schedule(3);
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(3);
    expect(statuses.at(-1)).toBe('saved');
  });

  it('serialises writes: a value scheduled during a write is written afterwards', async () => {
    let release!: () => void;
    const write = vi.fn().mockImplementationOnce(() => new Promise<void>((r) => (release = r))).mockResolvedValue(undefined);
    const { saver } = make(write);
    saver.schedule(1);
    await vi.advanceTimersByTimeAsync(300);
    saver.schedule(2);
    await vi.advanceTimersByTimeAsync(300);
    expect(write).toHaveBeenCalledTimes(1); // still waiting for the first write
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith(2);
  });

  it('flush writes immediately and resolves once persisted', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const { saver } = make(write);
    saver.schedule(7);
    await saver.flush();
    expect(write).toHaveBeenCalledWith(7);
    expect(saver.hasUnsaved).toBe(false);
  });

  it('keeps the value on failure, reports an error and retries automatically', async () => {
    const write = vi.fn().mockRejectedValueOnce(Object.assign(new Error('boom'), { name: 'QuotaExceededError' })).mockResolvedValue(undefined);
    const statuses: SaveStatus[] = [];
    const saver = new AutoSaver<number>({ write, onStatus: (s) => statuses.push(s), delayMs: 300, retryDelaysMs: [1000], describeError: () => 'Storage is full.' });
    saver.schedule(5);
    await vi.advanceTimersByTimeAsync(300);
    expect(statuses.at(-1)).toMatchObject({ state: 'error', error: 'Storage is full.' });
    expect(saver.hasUnsaved).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith(5);
    expect(statuses.at(-1)?.state).toBe('saved');
  });

  it('a newer edit after a failure supersedes the failed value', async () => {
    const write = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined);
    const { saver } = make(write);
    saver.schedule(1);
    await vi.advanceTimersByTimeAsync(300);
    saver.schedule(2);
    await vi.advanceTimersByTimeAsync(300);
    expect(write).toHaveBeenLastCalledWith(2);
  });

  it('flush rejects when the write fails, so callers do not proceed', async () => {
    const write = vi.fn().mockRejectedValue(new Error('nope'));
    const { saver } = make(write);
    saver.schedule(1);
    await expect(saver.flush()).rejects.toThrow();
  });
});
