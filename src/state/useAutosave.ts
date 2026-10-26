import { useCallback, useEffect, useRef, useState } from 'react';
import { describeStorageError } from '../db/errors';
import { AutoSaver, type SaveStatus } from './autosave';

/**
 * Local editable copy of a record that is persisted automatically.
 * Changes are applied to the screen immediately and written in the
 * background; pending writes are flushed when the app is hidden (iOS app
 * switch / lock) and when the screen unmounts.
 */
export function useAutosave<T>(write: (value: T) => Promise<void>) {
  const [value, setValue] = useState<T | undefined>(undefined);
  const [status, setStatus] = useState<SaveStatus>({ state: 'idle', lastSavedAt: null, error: null });
  const valueRef = useRef<T | undefined>(undefined);
  const writeRef = useRef(write);
  writeRef.current = write;
  const saverRef = useRef<AutoSaver<T> | null>(null);
  if (!saverRef.current) {
    saverRef.current = new AutoSaver<T>({
      write: (v) => writeRef.current(v),
      onStatus: setStatus,
      describeError: describeStorageError,
    });
  }
  const saver = saverRef.current;

  /** Replace the local value without saving (initial load). */
  const reset = useCallback((v: T) => {
    valueRef.current = v;
    setValue(v);
  }, []);

  const update = useCallback(
    (fn: (prev: T) => T) => {
      if (valueRef.current === undefined) return;
      const next = fn(valueRef.current);
      if (next === valueRef.current) return;
      valueRef.current = next;
      setValue(next);
      saver.schedule(next);
    },
    [saver],
  );

  const flush = useCallback(() => saver.flush(), [saver]);
  const retry = useCallback(() => saver.retry(), [saver]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void saver.flush().catch(() => undefined);
    };
    const onPageHide = () => void saver.flush().catch(() => undefined);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      void saver.flush().catch(() => undefined);
    };
  }, [saver]);

  return { value, reset, update, status, flush, retry, hasUnsaved: () => saver.hasUnsaved };
}
