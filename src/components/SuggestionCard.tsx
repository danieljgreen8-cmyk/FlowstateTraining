import { useState } from 'react';
import { decideSuggestion } from '../db/repository';
import { describeStorageError } from '../db/errors';
import type { ProgressionSuggestion } from '../domain/schema';
import { VARIATION_LABEL } from '../programme/defaultProgramme';
import { IconAlert, IconCheck, IconCircle, IconInfo } from './icons';
import { Banner } from './ui';

const TONE: Record<ProgressionSuggestion['action'], 'good' | 'info' | 'warn' | 'error'> = {
  progress: 'good',
  repeat: 'info',
  reduce: 'warn',
  review_symptoms: 'error',
};

const STATUS_ICON = { pass: IconCheck, warn: IconAlert, fail: IconAlert, unknown: IconCircle } as const;
const STATUS_TEXT = { pass: 'OK', warn: 'Caution', fail: 'Problem', unknown: 'No data' } as const;

export function SuggestionCard({ suggestion, compact = false }: { suggestion: ProgressionSuggestion; compact?: boolean }) {
  const [note, setNote] = useState(suggestion.userNote);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tone = TONE[suggestion.action];
  const decided = suggestion.status !== 'pending';

  const decide = async (status: 'accepted' | 'modified' | 'dismissed') => {
    try {
      setError(null);
      await decideSuggestion(suggestion.id, status, status === 'modified' ? note : suggestion.userNote);
      setEditing(false);
    } catch (e) {
      setError(describeStorageError(e));
    }
  };

  return (
    <div className="card">
      <div className="row between wrap">
        <span className="eyebrow">
          Suggestion · {VARIATION_LABEL[suggestion.variation]}
          {suggestion.targetWeekNumber ? ` · Week ${suggestion.targetWeekNumber}` : ''}
        </span>
        {decided ? <span className={`badge ${suggestion.status === 'dismissed' ? '' : 'done'}`}>{suggestion.status}</span> : <span className="badge live">awaiting decision</span>}
      </div>
      <Banner tone={tone}>
        <strong>{suggestion.headline}</strong>
        <span className="small">{suggestion.guidance}</span>
      </Banner>
      {!compact && (
        <details>
          <summary className="row small muted" style={{ minHeight: 36 }}>
            <IconInfo width={16} height={16} /> Why? ({suggestion.checks.length} checks)
          </summary>
          <div className="checks" style={{ marginTop: 8 }}>
            {suggestion.checks.map((c) => {
              const Icon = STATUS_ICON[c.status];
              return (
                <div key={c.key} className={`check-line ${c.status}`}>
                  <Icon />
                  <div>
                    <strong>{c.label}</strong> <span className="faint xsmall">· {STATUS_TEXT[c.status]}</span>
                    <div className="muted">{c.detail}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      )}
      {suggestion.userNote && !editing ? <p className="small muted">Your note: {suggestion.userNote}</p> : null}
      {editing ? (
        <div className="stack">
          <label className="field-label" htmlFor={`note-${suggestion.id}`}>What will you do instead?</label>
          <textarea id={`note-${suggestion.id}`} className="textarea" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Repeat 85 kg but add a 5th set" />
          <div className="grid-2">
            <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
            <button type="button" className="btn primary" onClick={() => decide('modified')} disabled={!note.trim()}>Save</button>
          </div>
        </div>
      ) : (
        !compact && (
          <div className="grid-3">
            <button type="button" className="btn sm" onClick={() => decide('accepted')} aria-pressed={suggestion.status === 'accepted'}>Accept</button>
            <button type="button" className="btn sm" onClick={() => setEditing(true)}>Modify</button>
            <button type="button" className="btn sm ghost" onClick={() => decide('dismissed')}>Dismiss</button>
          </div>
        )
      )}
      {error ? <Banner tone="error">{error}</Banner> : null}
    </div>
  );
}

export function MedicalNote() {
  return (
    <p className="xsmall faint">
      Training log and general programming aid — not a medical tool. If hip/groin or other symptoms worsen, persist or affect normal movement, stop or modify the aggravating exercise and see a sports physiotherapist or other qualified professional.
    </p>
  );
}
