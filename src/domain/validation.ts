import { LIMITS, type LimitKey } from './limits';

export type ParseResult =
  | { ok: true; value: number | null }
  | { ok: false; error: string };

/**
 * Parse a numeric text field.
 *
 *  - Empty / whitespace → `null` ("not recorded"), never 0.
 *  - Accepts a comma decimal separator (some iPhone locales show "," on the
 *    decimal keypad).
 *  - Rejects anything outside the field's limits or off its step, with a
 *    message that says what is allowed.
 */
export function parseNumberInput(raw: string, limit: LimitKey): ParseResult {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed === '') return { ok: true, value: null };
  if (!/^-?\d*\.?\d*$/.test(trimmed) || trimmed === '.' || trimmed === '-') {
    return { ok: false, error: 'Enter a number' };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { ok: false, error: 'Enter a number' };
  const { min, max, step } = LIMITS[limit];
  if (value < min || value > max) return { ok: false, error: `Must be ${min}–${max}` };
  if (!isOnStep(value, step)) {
    return { ok: false, error: step === 1 ? 'Whole numbers only' : `Use steps of ${step}` };
  }
  return { ok: true, value };
}

export function isOnStep(value: number, step: number): boolean {
  const ratio = value / step;
  return Math.abs(ratio - Math.round(ratio)) < 1e-9;
}

export function formatNumber(value: number | null | undefined, empty = ''): string {
  if (value === null || value === undefined) return empty;
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

/** Validate an RPE range — min must not exceed max when both are set. */
export function validateRpeRange(min: number | null, max: number | null): string | null {
  if (min !== null && max !== null && min > max) return 'Minimum RPE is above maximum';
  return null;
}
