/**
 * Minimal hash router. Hash routing works from any static host and from the
 * Home Screen without server rewrite rules, and survives offline reloads.
 */
import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'dashboard' }
  | { name: 'programme' }
  | { name: 'week'; weekId: string }
  | { name: 'workout'; sessionId: string }
  | { name: 'history' }
  | { name: 'progress' }
  | { name: 'settings' }
  /** `from` records which tab opened the screen, for its back link. */
  | { name: 'tracks'; from?: 'programme' };

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  const parts = path.split('/').filter(Boolean);
  switch (parts[0]) {
    case undefined:
      return { name: 'dashboard' };
    case 'programme':
      return { name: 'programme' };
    case 'week':
      return parts[1] ? { name: 'week', weekId: decodeURIComponent(parts[1]) } : { name: 'programme' };
    case 'workout':
      return parts[1] ? { name: 'workout', sessionId: decodeURIComponent(parts[1]) } : { name: 'dashboard' };
    case 'history':
      return { name: 'history' };
    case 'progress':
      return { name: 'progress' };
    case 'settings':
      return { name: 'settings' };
    case 'tracks':
      return parts[1] === 'programme' ? { name: 'tracks', from: 'programme' } : { name: 'tracks' };
    default:
      return { name: 'dashboard' };
  }
}

export function href(route: Route): string {
  switch (route.name) {
    case 'dashboard':
      return '#/';
    case 'week':
      return `#/week/${encodeURIComponent(route.weekId)}`;
    case 'workout':
      return `#/workout/${encodeURIComponent(route.sessionId)}`;
    case 'tracks':
      return route.from ? `#/tracks/${route.from}` : '#/tracks';
    default:
      return `#/${route.name}`;
  }
}

export function navigate(route: Route, opts: { replace?: boolean } = {}): void {
  const target = href(route);
  if (opts.replace) history.replaceState(null, '', target);
  else history.pushState(null, '', target);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  window.scrollTo(0, 0);
}

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  window.addEventListener('popstate', cb);
  return () => {
    window.removeEventListener('hashchange', cb);
    window.removeEventListener('popstate', cb);
  };
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => '');
  return parseHash(hash);
}
