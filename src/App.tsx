import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { describeStorageError } from './db/errors';
import { initialise } from './db/repository';
import { IconCalendar, IconChart, IconHistory, IconHome, IconSettings } from './components/icons';
import { Banner } from './components/ui';
import { href, useRoute, type Route } from './state/router';
import { useAppData } from './state/data';
import { Dashboard } from './screens/Dashboard';
import { ProgrammeScreen } from './screens/Programme';
import { WeekScreen } from './screens/Week';
import { WorkoutScreen } from './screens/Workout';
import { HistoryScreen } from './screens/History';
import { ProgressScreen } from './screens/Progress';
import { SettingsScreen } from './screens/Settings';
import { TracksScreen } from './screens/Tracks';
import { Onboarding } from './screens/Onboarding';

const TABS: { route: Route; label: string; icon: ReactNode; match: Route['name'][] }[] = [
  { route: { name: 'dashboard' }, label: 'Home', icon: <IconHome />, match: ['dashboard'] },
  { route: { name: 'programme' }, label: 'Programme', icon: <IconCalendar />, match: ['programme', 'week'] },
  { route: { name: 'progress' }, label: 'Progress', icon: <IconChart />, match: ['progress'] },
  { route: { name: 'history' }, label: 'History', icon: <IconHistory />, match: ['history'] },
  { route: { name: 'settings' }, label: 'Settings', icon: <IconSettings />, match: ['settings', 'tracks'] },
];

/** Floating Liquid Glass capsule; a glass "lens" slides to the active tab. */
function TabBar({ current }: { current: Route['name'] }) {
  const active = TABS.findIndex((t) => t.match.includes(current));
  return (
    <nav className="tabbar glass" aria-label="Main" style={{ '--i': Math.max(0, active) } as CSSProperties}>
      {active >= 0 && <span className="tab-lens" aria-hidden="true" />}
      {TABS.map((t) => (
        <a key={t.label} className="tab" href={href(t.route)} aria-current={t.match.includes(current) ? 'page' : undefined}>
          {t.icon}
          {t.label}
        </a>
      ))}
    </nav>
  );
}

const COMPACT_TITLE: Partial<Record<Route['name'], string>> = {
  dashboard: 'Flowstate',
  programme: 'Programme',
  progress: 'Progress',
  history: 'History',
  settings: 'Settings',
  tracks: 'Training tracks',
};

/**
 * iOS-style large title behaviour: once the page's large title scrolls away,
 * a compact glass bar with the title fades in at the top.
 */
function CompactBar({ title }: { title: string }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 56);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <div className={`compact-bar ${scrolled ? 'shown' : ''}`} aria-hidden={!scrolled}>
      <span>{title}</span>
    </div>
  );
}

export function App() {
  const [initError, setInitError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const route = useRoute();
  const data = useAppData();

  useEffect(() => {
    initialise()
      .then(() => setReady(true))
      .catch((e) => setInitError(describeStorageError(e)));
  }, []);

  if (initError) {
    return (
      <main className="screen no-tabs">
        <h1>Flowstate Training</h1>
        <Banner tone="error">
          <strong>Storage could not be opened</strong>
          <span>{initError}</span>
          <button type="button" className="btn sm" onClick={() => location.reload()}>Reload</button>
        </Banner>
      </main>
    );
  }
  if (!ready || !data) {
    return <div className="boot"><div><b>Flowstate Training</b>Loading…</div></div>;
  }
  // First launch, or no active track (e.g. after deleting all data).
  if (!data.settings.onboardingCompletedAt || !data.programme) {
    return (
      <div className="app">
        <Onboarding onboarded={!!data.settings.onboardingCompletedAt} />
      </div>
    );
  }

  let screen: ReactNode;
  switch (route.name) {
    case 'dashboard':
      screen = <Dashboard data={data} />;
      break;
    case 'programme':
      screen = <ProgrammeScreen data={data} />;
      break;
    case 'week':
      screen = <WeekScreen data={data} weekId={route.weekId} />;
      break;
    case 'workout':
      screen = <WorkoutScreen key={route.sessionId} data={data} sessionId={route.sessionId} />;
      break;
    case 'history':
      screen = <HistoryScreen data={data} />;
      break;
    case 'progress':
      screen = <ProgressScreen data={data} />;
      break;
    case 'settings':
      screen = <SettingsScreen data={data} />;
      break;
    case 'tracks':
      screen = <TracksScreen data={data} from={route.from} />;
      break;
  }

  return (
    <div className="app">
      {COMPACT_TITLE[route.name] && <CompactBar key={route.name} title={COMPACT_TITLE[route.name]!} />}
      {screen}
      {route.name !== 'workout' && <TabBar current={route.name === 'tracks' && route.from ? route.from : route.name} />}
    </div>
  );
}
