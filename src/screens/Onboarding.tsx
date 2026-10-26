import { useState } from 'react';
import { startTrack, updateAppSettings } from '../db/repository';
import { describeStorageError } from '../db/errors';
import { nowIso } from '../domain/ids';
import { TRACKS, getTrack } from '../tracks/registry';
import { Banner } from '../components/ui';
import { IconBack } from '../components/icons';
import { TrackCard } from '../components/TrackCard';
import { ImportBackup } from './Settings';
import { isStandalone, requestPersistentStorage } from '../state/storage';

const RPE_TABLE: [string, string][] = [
  ['6', '~4 reps in reserve'],
  ['7', '~3 reps in reserve'],
  ['8', '~2 reps in reserve'],
  ['9', '~1 rep in reserve'],
  ['10', 'Maximum effort'],
];

type Step = 'welcome' | 'track' | 'intro' | 'restore';

function Disclaimer({ accepted, onChange }: { accepted: boolean; onChange: (v: boolean) => void }) {
  return (
    <section className="card">
      <h2>Important</h2>
      <p className="small muted">
        Flowstate is a training log and general programming aid. It is not medical advice and cannot diagnose anything. If pain or other symptoms worsen, persist, or begin affecting normal movement, stop or modify the aggravating exercise and see an appropriately qualified physiotherapist or healthcare professional.
      </p>
      <label className="row between" style={{ minHeight: 48 }}>
        <span className="small">I understand</span>
        <input type="checkbox" checked={accepted} onChange={(e) => onChange(e.target.checked)} className="switch" />
      </label>
    </section>
  );
}

/**
 * First launch: Welcome → Choose a track → Track introduction → Start.
 * Also shown (from the track step) when no programme is active.
 */
export function Onboarding({ onboarded = false }: { onboarded?: boolean }) {
  const [step, setStep] = useState<Step>(onboarded ? 'track' : 'welcome');
  const [trackId, setTrackId] = useState<string | null>(TRACKS.length === 1 ? TRACKS[0]!.id : null);
  const [accepted, setAccepted] = useState(onboarded);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const track = trackId ? getTrack(trackId) : undefined;

  const completeOnboarding = async () => {
    await requestPersistentStorage();
    const now = nowIso();
    await updateAppSettings({ onboardingCompletedAt: now, disclaimerAcceptedAt: now });
  };

  const begin = async () => {
    if (!track) return;
    setBusy(true);
    setError(null);
    try {
      await startTrack(track.id);
      await completeOnboarding();
      window.scrollTo(0, 0);
    } catch (e) {
      setError(describeStorageError(e));
      setBusy(false);
    }
  };

  const go = (s: Step) => {
    setStep(s);
    window.scrollTo(0, 0);
  };

  const back = (to: Step) => (
    <button type="button" className="icon-btn plain" aria-label="Back" onClick={() => go(to)} style={{ alignSelf: 'flex-start' }}>
      <IconBack />
    </button>
  );

  if (step === 'welcome') {
    return (
      <main className="screen no-tabs onboarding">
        <div className="welcome-hero">
          <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" className="welcome-icon" width={88} height={88} />
          <span className="eyebrow">Welcome to</span>
          <h1 className="wordmark">Flowstate<br />Training</h1>
          <p className="muted">Structured training tracks with a log that saves every rep as you go — on your device, online or off.</p>
        </div>
        <div className="stack" style={{ marginTop: 'auto' }}>
          <button type="button" className="btn primary lg block" onClick={() => go('track')}>Get started</button>
          <button type="button" className="btn ghost block" onClick={() => go('restore')}>Restore from a backup</button>
        </div>
      </main>
    );
  }

  if (step === 'restore') {
    return (
      <main className="screen no-tabs onboarding">
        {back('welcome')}
        <h1>Restore</h1>
        <p className="muted small">Pick a Flowstate backup (.json) from Files. Your track, programme edits and training history come back exactly as they were.</p>
        <Disclaimer accepted={accepted} onChange={setAccepted} />
        {accepted ? (
          <section className="card"><ImportBackup onDone={() => void completeOnboarding()} /></section>
        ) : (
          <p className="hint">Tick “I understand” above to continue.</p>
        )}
      </main>
    );
  }

  if (step === 'track') {
    return (
      <main className="screen no-tabs onboarding">
        {!onboarded && back('welcome')}
        <div className="stack">
          <span className="eyebrow">Step 1 of 2</span>
          <h1>Choose your track</h1>
          <p className="muted small">A track is a complete programme with its own sessions, targets and progress tracking.</p>
        </div>
        <div className="stack lg" role="radiogroup" aria-label="Training tracks">
          {TRACKS.map((t) => (
            <TrackCard key={t.id} track={t} selected={trackId === t.id} onSelect={() => setTrackId(t.id)} />
          ))}
        </div>
        <p className="hint" style={{ textAlign: 'center' }}>More tracks will appear here in future updates.</p>
        <button type="button" className="btn primary lg block" disabled={!track} onClick={() => go('intro')}>Continue</button>
      </main>
    );
  }

  // intro
  if (!track) return null;
  return (
    <main className="screen no-tabs onboarding">
      {back('track')}
      <div className="stack">
        <span className="eyebrow">Step 2 of 2 · {track.shortName}</span>
        <h1>{track.name}</h1>
        <p className="muted">{track.description}</p>
      </div>

      <section className="card">
        <h2>How it works</h2>
        <ul className="bullets">{track.howItWorks.map((b) => <li key={b}>{b}</li>)}</ul>
      </section>

      {track.loading === 'rpe' && (
        <section className="card">
          <h2>Loads are set by RPE</h2>
          <p className="small muted">No percentages and no 1RM maths. Pick weights that match the target RPE on the day.</p>
          <table className="data-table">
            <thead><tr><th>RPE</th><th>Meaning</th></tr></thead>
            <tbody>{RPE_TABLE.map(([r, m]) => <tr key={r}><td>{r}</td><td>{m}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      <section className="card">
        <h2>Your data</h2>
        <p className="small muted">
          Everything is stored only on this device — no account, no server, no tracking. iOS can delete website data for apps that are not used for a while or when storage is low, so <strong>export a backup regularly</strong> (Settings → Backup) and keep it in iCloud Drive or Files.
        </p>
        {!isStandalone() && (
          <Banner tone="info">
            <strong>Install on your iPhone</strong>
            <span className="small">In Safari, tap Share, then <em>Add to Home Screen</em>. Open Flowstate from the Home Screen icon — that copy works offline and keeps its data separate from Safari.</span>
          </Banner>
        )}
      </section>

      {!onboarded && <Disclaimer accepted={accepted} onChange={setAccepted} />}

      {error && <Banner tone="error">{error}</Banner>}
      <button type="button" className="btn primary lg block" disabled={!accepted || busy} onClick={begin}>
        {busy ? 'Setting up…' : `Start ${track.shortName}`}
      </button>
    </main>
  );
}
