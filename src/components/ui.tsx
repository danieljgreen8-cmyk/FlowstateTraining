import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { LimitKey } from '../domain/limits';
import { formatNumber, parseNumberInput } from '../domain/validation';
import { haptic } from '../state/haptics';
import { IconAlert, IconCheck, IconInfo, IconX } from './icons';

/* ───────────── NumberField ───────────── */

interface NumberFieldProps {
  value: number | null;
  onChange: (value: number | null) => void;
  limit: LimitKey;
  label?: string;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
  /** Show the error message inline below the field (default true). */
  showError?: boolean;
  onValidity?: (error: string | null) => void;
}

/**
 * Numeric input tuned for the iPhone keypad.
 *  - inputMode "decimal" or "numeric" opens the number pad.
 *  - The raw text is kept locally, so partial input ("82.") is not rewritten.
 *  - Only valid values propagate; empty propagates null (never 0).
 *  - While the text is invalid, the error stays visible and the stored value
 *    is the one from before this edit began.
 */
export function NumberField({ value, onChange, limit, label, ariaLabel, placeholder, className, showError = true, onValidity }: NumberFieldProps) {
  const id = useId();
  const [raw, setRaw] = useState(formatNumber(value));
  const [error, setError] = useState<string | null>(null);
  const lastEmitted = useRef<number | null>(value);
  /** Value when editing began — restored to storage while the input is invalid. */
  const atFocus = useRef<number | null>(value);

  // Accept external changes (e.g. undo, data restored) without clobbering typing.
  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value;
      setRaw(formatNumber(value));
      setError(null);
    }
  }, [value]);

  const integer = limit === 'reps' || limit === 'rating0to10' || limit === 'rating1to5' || limit === 'durationMin' || limit === 'restSec';

  const handle = (text: string) => {
    setRaw(text);
    const result = parseNumberInput(text, limit);
    if (result.ok) {
      setError(null);
      onValidity?.(null);
      if (result.value !== lastEmitted.current) {
        lastEmitted.current = result.value;
        onChange(result.value);
      }
    } else {
      // Never store a partial entry (e.g. "1" on the way to an invalid "12").
      setError(result.error);
      onValidity?.(result.error);
      if (lastEmitted.current !== atFocus.current) {
        lastEmitted.current = atFocus.current;
        onChange(atFocus.current);
      }
    }
  };

  const input = (
    <input
      id={id}
      className={`input ${error ? 'invalid' : ''} ${className ?? ''}`}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      pattern={integer ? '[0-9]*' : undefined}
      autoComplete="off"
      enterKeyHint="done"
      value={raw}
      placeholder={placeholder}
      aria-label={ariaLabel ?? label}
      aria-invalid={error ? true : undefined}
      onChange={(e) => handle(e.target.value)}
      onFocus={() => {
        if (!error) atFocus.current = lastEmitted.current;
      }}
      onBlur={() => {
        if (!error) setRaw(formatNumber(lastEmitted.current));
      }}
    />
  );
  if (!label) {
    return (
      <>
        {input}
        {showError && error ? <span className="field-error" role="alert">{error}</span> : null}
      </>
    );
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {input}
      {showError && error ? <span className="field-error" role="alert">{error}</span> : null}
    </div>
  );
}

/* ───────────── Rating ───────────── */

interface RatingProps {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min: number;
  max: number;
  lowLabel?: string;
  highLabel?: string;
  hint?: string;
}

/** Segmented 1–5 / 0–10 scale. Tapping the selected value clears it. */
export function Rating({ label, value, onChange, min, max, lowLabel, highLabel, hint }: RatingProps) {
  const values = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <div className="field" role="group" aria-label={label}>
      <div className="row between">
        <span className="field-label">{label}</span>
        <span className="small num" style={{ color: value === null ? 'var(--text-3)' : 'var(--text)' }}>
          {value === null ? 'not set' : `${value}/${max}`}
        </span>
      </div>
      <div className="rating" style={{ gridTemplateColumns: `repeat(${values.length}, 1fr)` }}>
        {values.map((v) => (
          <button key={v} type="button" aria-pressed={value === v} aria-label={`${label} ${v}`} onClick={() => { haptic(); onChange(value === v ? null : v); }}>
            {v}
          </button>
        ))}
      </div>
      {(lowLabel || highLabel) && (
        <div className="rating-ends"><span>{lowLabel}</span><span>{highLabel}</span></div>
      )}
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

/* ───────────── Check ───────────── */

export function CheckButton({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} className="check" onClick={() => { haptic(); onChange(!checked); }}>
      <IconCheck />
    </button>
  );
}

/* ───────────── Banner ───────────── */

export function Banner({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error' | 'good'; children: ReactNode }) {
  const Icon = tone === 'info' ? IconInfo : tone === 'good' ? IconCheck : IconAlert;
  const color = tone === 'info' ? 'var(--info)' : tone === 'good' ? 'var(--good)' : tone === 'warn' ? 'var(--warn)' : 'var(--bad)';
  return (
    <div className={`banner ${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      <Icon style={{ color }} />
      <div className="grow">{children}</div>
    </div>
  );
}

/* ───────────── Modal & confirm ───────────── */

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between">
          <h2>{title}</h2>
          <button type="button" className="icon-btn plain" aria-label="Close" onClick={onClose}><IconX /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

interface ConfirmProps {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** When set, the user must type this word to enable the confirm button. */
  typeToConfirm?: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({ title, message, confirmLabel, danger, typeToConfirm, onConfirm, onCancel }: ConfirmProps) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = !typeToConfirm || typed.trim().toUpperCase() === typeToConfirm.toUpperCase();
  return (
    <Modal title={title} onClose={onCancel}>
      <div className="stack muted">{message}</div>
      {typeToConfirm ? (
        <div className="field">
          <label htmlFor="confirm-type">Type {typeToConfirm} to confirm</label>
          <input id="confirm-type" className="input" autoCapitalize="characters" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </div>
      ) : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <div className="grid-2">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
        <button
          type="button"
          className={`btn ${danger ? 'danger' : 'primary'}`}
          disabled={!ok || busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await onConfirm();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Something went wrong.');
              setBusy(false);
            }
          }}
        >
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
