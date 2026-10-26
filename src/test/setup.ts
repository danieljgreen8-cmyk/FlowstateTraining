import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { db } from '../db/database';

// jsdom does not implement scrolling.
window.scrollTo = () => undefined;

beforeEach(async () => {
  await db.transaction('rw', db.allTables, async () => {
    for (const t of db.allTables) await t.clear();
  });
  window.location.hash = '';
});

afterEach(() => {
  cleanup();
});
