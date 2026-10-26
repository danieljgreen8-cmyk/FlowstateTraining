import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Registers the service worker. A new version is never applied silently —
 * the page would reload under you mid-workout — so the user taps "Update".
 * Workout data is saved continuously, so updating is always safe.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Check for updates hourly while the app is open.
      if (registration) setInterval(() => void registration.update().catch(() => undefined), 60 * 60 * 1000);
    },
  });

  if (!needRefresh && !offlineReady) return null;
  return (
    <div className="rest-timer" role="status" style={{ bottom: 'calc(var(--safe-bottom) + 84px)' }}>
      <div style={{ flex: 1 }} className="small">
        {needRefresh ? 'A new version is available. Your data is saved.' : 'Ready to work offline.'}
      </div>
      {needRefresh ? (
        <button type="button" className="btn sm primary" onClick={() => void updateServiceWorker(true)}>Update</button>
      ) : null}
      <button
        type="button"
        className="btn sm ghost"
        onClick={() => {
          setNeedRefresh(false);
          setOfflineReady(false);
        }}
      >
        {needRefresh ? 'Later' : 'OK'}
      </button>
    </div>
  );
}
