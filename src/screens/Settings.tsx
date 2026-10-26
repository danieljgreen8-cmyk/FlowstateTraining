import { useEffect, useRef, useState } from 'react';
import {
  applyBackup,
  backupFileName,
  createBackup,
  markBackedUp,
  parseBackup,
  serialiseBackup,
  sessionsToCsv,
  APP_VERSION,
  type BackupFile,
  type BackupSummary,
  type ImportMode,
} from '../db/backup';
import { describeStorageError } from '../db/errors';
import { getTrack } from '../tracks/registry';
import { TrackCard } from '../components/TrackCard';
import { deleteAllData, deleteTrainingHistory, resetProgrammeTemplates, startNewCycle, updateAppSettings, updateProfile } from '../db/repository';
import { Banner, ConfirmDialog, NumberField } from '../components/ui';
import { formatDate, formatDateTime, type AppData } from '../state/data';
import { href } from '../state/router';
import { IconChevron } from '../components/icons';
import { readFileAsText, saveTextFile } from '../state/files';
import { formatBytes, isPersisted, isStandalone, requestPersistentStorage, storageEstimate } from '../state/storage';

type Pending =
  | { kind: 'resetTemplates' }
  | { kind: 'newCycle' }
  | { kind: 'deleteHistory' }
  | { kind: 'deleteAll' }
  | null;

export async function exportJson(): Promise<string> {
  const backup = await createBackup();
  const result = await saveTextFile(backupFileName(), serialiseBackup(backup), 'application/json');
  if (result === 'cancelled') return 'Export cancelled.';
  await markBackedUp();
  return result === 'shared' ? 'Backup shared — choose "Save to Files" to keep a copy.' : 'Backup downloaded.';
}

export function SettingsScreen({ data }: { data: AppData }) {
  const [message, setMessage] = useState<{ tone: 'good' | 'error'; text: string } | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null);
  const standalone = isStandalone();

  useEffect(() => {
    void isPersisted().then(setPersisted);
    void storageEstimate().then(setEstimate);
  }, []);

  const run = async (fn: () => Promise<string | void>) => {
    setMessage(null);
    try {
      const text = await fn();
      if (text) setMessage({ tone: 'good', text });
    } catch (e) {
      setMessage({ tone: 'error', text: describeStorageError(e) });
    }
  };

  const completed = data.sessions.filter((s) => s.status === 'completed').length;

  return (
    <main className="screen">
      <header className="screen-header"><h1>Settings</h1></header>
      {message && <Banner tone={message.tone}>{message.text}</Banner>}

      <section className="card">
        <h2>Backup</h2>
        <p className="small muted">
          Last backup: <strong>{data.settings.lastBackupAt ? formatDateTime(data.settings.lastBackupAt) : 'never'}</strong>. Export after every few sessions and keep the file in iCloud Drive or Files.
        </p>
        <button type="button" className="btn primary block" onClick={() => run(exportJson)}>Export backup (JSON)</button>
        <button
          type="button"
          className="btn block"
          onClick={() =>
            run(async () => {
              const r = await saveTextFile(backupFileName().replace('backup', 'sessions').replace('.json', '.csv'), sessionsToCsv(data.sessions), 'text/csv');
              return r === 'cancelled' ? 'Export cancelled.' : 'Session history exported as CSV (one row per set).';
            })
          }
        >
          Export history (CSV)
        </button>
        <hr className="divider" />
        <h3>Restore</h3>
        <ImportBackup onDone={() => setMessage({ tone: 'good', text: 'Backup imported.' })} />
      </section>

      <section className="card">
        <h2>Storage</h2>
        <ul className="bullets">
          <li>{data.sessions.length} sessions ({completed} completed), {data.weeks.length} programme weeks, {data.suggestions.length} suggestions.</li>
          {estimate && <li>Using {formatBytes(estimate.usage)} of {formatBytes(estimate.quota)} available.</li>}
          <li>
            Persistent storage: {persisted === null ? 'not supported by this browser' : persisted ? 'granted' : 'not granted'}
            {persisted === false && (
              <>
                {' '}
                <button type="button" className="btn sm" onClick={() => run(async () => { const ok = await requestPersistentStorage(); setPersisted(ok); return ok ? 'Persistent storage granted.' : 'Request declined by the browser — keep regular backups.'; })}>Request</button>
              </>
            )}
          </li>
          <li>Running {standalone ? 'as an installed Home Screen app' : 'in the browser (not installed)'}.</li>
        </ul>
        <Banner tone="info">
          <span className="small">
            Data lives only in this app on this device. iOS may delete it if the app is unused for several weeks or storage runs low, if you clear Safari website data, or if you delete the Home Screen icon. The Home Screen app and Safari keep separate data. Backups are the safeguard.
          </span>
        </Banner>
      </section>

      {!standalone && (
        <section className="card">
          <h2>Install on iPhone</h2>
          <ol className="bullets">
            <li>Open this page in <strong>Safari</strong>.</li>
            <li>Tap the <strong>Share</strong> button (square with an arrow).</li>
            <li>Scroll and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
            <li>Open Flowstate from the Home Screen icon. It works offline once opened there.</li>
          </ol>
          <p className="xsmall faint">Data entered in Safari does not carry over to the installed app — export a backup here and import it in the installed app if needed.</p>
        </section>
      )}

      <section className="card">
        <h2>Workout</h2>
        <label className="row between" style={{ minHeight: 48 }}>
          <span>Rest timer sound</span>
          <input type="checkbox" checked={data.settings.restTimerSound} onChange={(e) => run(() => updateAppSettings({ restTimerSound: e.target.checked }))} className="switch" />
        </label>
        <p className="xsmall faint">Units: kilograms. The sound plays only if the phone is not in silent mode.</p>
      </section>

      <ProfileCard data={data} onError={(t) => setMessage({ tone: 'error', text: t })} />

      <section className="stack">
        <h2 style={{ padding: '0 4px' }}>Training track</h2>
        {data.programme && getTrack(data.programme.trackId) && <TrackCard track={getTrack(data.programme.trackId)!} current />}
        <a className="btn block" href={href({ name: 'tracks' })}>
          Change track · view all programmes <IconChevron width={18} height={18} />
        </a>
        <section className="card">
          <p className="small muted">{data.programme ? `Cycle ${data.programme.cycle}.` : ''} These actions never delete logged sessions.</p>
          <button type="button" className="btn block" onClick={() => setPending({ kind: 'resetTemplates' })}>Restore default session plans</button>
          <button type="button" className="btn block" onClick={() => setPending({ kind: 'newCycle' })}>Restart this track from Week 1</button>
          <p className="xsmall faint">Your history in each track is kept when you switch or restart.</p>
        </section>
      </section>

      <section className="card">
        <h2>Delete data</h2>
        <button type="button" className="btn danger block" onClick={() => setPending({ kind: 'deleteHistory' })}>Delete training history</button>
        <button type="button" className="btn danger block" onClick={() => setPending({ kind: 'deleteAll' })}>Delete all data</button>
      </section>

      <section className="card">
        <h2>About</h2>
        <p className="small muted">Flowstate Training {APP_VERSION}. No account, no analytics, no network calls — your data never leaves this device unless you export it.</p>
        <p className="small muted">This app is a training log and general programming aid, not a medical or diagnostic tool. If symptoms worsen, persist, or begin affecting normal movement, stop or modify the aggravating exercise and seek an appropriately qualified sports physiotherapist or healthcare professional.</p>
      </section>

      {pending?.kind === 'resetTemplates' && (
        <ConfirmDialog
          title="Restore default plans?"
          confirmLabel="Restore defaults"
          onCancel={() => setPending(null)}
          onConfirm={async () => { await resetProgrammeTemplates(); setPending(null); setMessage({ tone: 'good', text: 'Default session plans restored. Logged sessions are unchanged.' }); }}
          message={<p>All {data.weeks.length} week templates return to the original programme, discarding your template edits. Logged sessions (including in-progress ones) keep their own copy of the plan.</p>}
        />
      )}
      {pending?.kind === 'newCycle' && (
        <ConfirmDialog
          title="Restart this track?"
          confirmLabel="Restart from Week 1"
          onCancel={() => setPending(null)}
          onConfirm={async () => { await startNewCycle(); setPending(null); setMessage({ tone: 'good', text: 'Track restarted at Week 1. Previous sessions remain in History and Progress.' }); }}
          message={<p>The programme restarts at Week 1 with default plans. All previous sessions stay in History and Progress, labelled as a previous cycle. An in-progress session from the current cycle stays in History.</p>}
        />
      )}
      {pending?.kind === 'deleteHistory' && (
        <ConfirmDialog
          title="Delete training history?"
          danger
          typeToConfirm="DELETE"
          confirmLabel="Delete history"
          onCancel={() => setPending(null)}
          onConfirm={async () => { await deleteTrainingHistory(); setPending(null); setMessage({ tone: 'good', text: 'Training history deleted. Programme and settings kept.' }); }}
          message={<><p>Permanently deletes all {data.sessions.length} sessions and progression suggestions. Your programme and settings are kept.</p><p><strong>Export a backup first</strong> if you might want this data.</p></>}
        />
      )}
      {pending?.kind === 'deleteAll' && (
        <ConfirmDialog
          title="Delete all data?"
          danger
          typeToConfirm="DELETE"
          confirmLabel="Delete everything"
          onCancel={() => setPending(null)}
          onConfirm={async () => { await deleteAllData(); setPending(null); }}
          message={<><p>Deletes every session, suggestion, programme edit and setting, and returns the app to first launch, where you choose a track again.</p><p><strong>Export a backup first</strong> if you might want this data.</p></>}
        />
      )}
    </main>
  );
}

function ProfileCard({ data, onError }: { data: AppData; onError: (t: string) => void }) {
  const p = data.profile;
  if (!p) return null;
  const save = (patch: Parameters<typeof updateProfile>[0]) => updateProfile(patch).catch((e) => onError(describeStorageError(e)));
  return (
    <section className="card">
      <h2>Profile & context</h2>
      <p className="xsmall faint">Reference only. The programme never calculates loads from these numbers — RPE sets the load.</p>
      <div className="grid-2">
        <NumberField label="Previous back squat 1RM (kg)" limit="weightKg" value={p.previousBackSquat1RmKg} onChange={(v) => save({ previousBackSquat1RmKg: v })} />
        <NumberField label="Est. current back squat 1RM (kg)" limit="weightKg" value={p.estimatedBackSquat1RmKg} onChange={(v) => save({ estimatedBackSquat1RmKg: v })} />
      </div>
      <NumberField label="Front squat that feels heavy (kg)" limit="weightKg" value={p.heavyFrontSquatKg} onChange={(v) => save({ heavyFrontSquatKg: v })} />
      <div className="field">
        <label htmlFor="profile-notes">Notes</label>
        <DebouncedTextarea id="profile-notes" value={p.notes} onSave={(notes) => save({ notes })} />
      </div>
    </section>
  );
}

function DebouncedTextarea({ id, value, onSave }: { id: string; value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return (
    <textarea
      id={id}
      className="textarea"
      maxLength={2000}
      value={text}
      onChange={(e) => {
        const v = e.target.value;
        setText(v);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => onSave(v), 500);
      }}
      onBlur={() => {
        if (timer.current) clearTimeout(timer.current);
        if (text !== value) onSave(text);
      }}
    />
  );
}

/* ───────────── Import ───────────── */

export function ImportBackup({ onDone }: { onDone: () => void }) {
  const [parsed, setParsed] = useState<{ backup: BackupFile; summary: BackupSummary; warnings: string[]; fileName: string } | null>(null);
  const [errors, setErrors] = useState<string[] | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const onFile = async (file: File | undefined) => {
    setErrors(null);
    setParsed(null);
    setResult(null);
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setErrors(['That file is too large to be a Flowstate Training backup.']);
      return;
    }
    try {
      const outcome = parseBackup(await readFileAsText(file));
      if (outcome.ok) setParsed({ backup: outcome.backup, summary: outcome.summary, warnings: outcome.warnings, fileName: file.name });
      else setErrors(outcome.errors);
    } catch {
      setErrors(['The file could not be read.']);
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const apply = async (mode: ImportMode) => {
    if (!parsed) return;
    setBusy(true);
    try {
      const r = await applyBackup(parsed.backup, mode);
      setResult(mode === 'replace' ? `Restored ${parsed.summary.sessions} sessions from the backup.` : `Merged: ${r.added} added, ${r.updated} updated, ${r.unchanged} already up to date.`);
      setParsed(null);
      setConfirmReplace(false);
      onDone();
    } catch (e) {
      setErrors([describeStorageError(e)]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <label className="btn block">
        Choose backup file…
        <input ref={inputRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      <p className="xsmall faint">The file is fully checked before anything changes. Nothing is overwritten without confirmation.</p>
      {errors && (
        <Banner tone="error">
          {errors.map((e, i) => <span key={i} className="small">{e}</span>)}
        </Banner>
      )}
      {result && <Banner tone="good">{result}</Banner>}
      {parsed && (
        <div className="card tight" style={{ background: 'var(--surface-2)' }}>
          <strong className="small">{parsed.fileName}</strong>
          <ul className="bullets">
            <li>Exported {formatDateTime(parsed.summary.exportedAt)}</li>
            <li>{parsed.summary.sessions} sessions ({parsed.summary.completedSessions} completed){parsed.summary.firstSession ? `, ${formatDate(parsed.summary.firstSession)} – ${formatDate(parsed.summary.lastSession)}` : ''}</li>
            <li>{parsed.summary.programmes} programme(s), {parsed.summary.weeks} weeks, {parsed.summary.suggestions} suggestions</li>
          </ul>
          {parsed.warnings.map((w, i) => <Banner key={i} tone="warn"><span className="small">{w}</span></Banner>)}
          <button type="button" className="btn primary block" disabled={busy} onClick={() => apply('merge')}>Merge into current data</button>
          <p className="xsmall faint">Merge adds sessions you don't have and updates ones that are newer in the backup. Nothing is deleted.</p>
          <button type="button" className="btn danger block" disabled={busy} onClick={() => setConfirmReplace(true)}>Replace all current data…</button>
          <button type="button" className="btn ghost block" onClick={() => setParsed(null)}>Cancel</button>
        </div>
      )}
      {confirmReplace && parsed && (
        <ConfirmDialog
          title="Replace all data?"
          danger
          typeToConfirm="REPLACE"
          confirmLabel="Replace"
          onCancel={() => setConfirmReplace(false)}
          onConfirm={() => apply('replace')}
          message={
            <>
              <p>Everything currently in the app is deleted and replaced by the backup ({parsed.summary.sessions} sessions).</p>
              <button type="button" className="btn sm" onClick={() => void exportJson().catch(() => undefined)}>Export current data first</button>
            </>
          }
        />
      )}
    </div>
  );
}
