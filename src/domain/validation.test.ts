import { describe, expect, it } from 'vitest';
import { formatNumber, parseNumberInput, validateRpeRange } from './validation';
import { SetRecord, WorkoutSession } from './schema';
import { buildProgramme, instantiateSession } from '../programme/build';

describe('parseNumberInput', () => {
  it('treats empty input as "not recorded", never zero', () => {
    expect(parseNumberInput('', 'weightKg')).toEqual({ ok: true, value: null });
    expect(parseNumberInput('   ', 'reps')).toEqual({ ok: true, value: null });
  });

  it('accepts zero as a real value where allowed', () => {
    expect(parseNumberInput('0', 'rating0to10')).toEqual({ ok: true, value: 0 });
  });

  it('parses weights including quarter-kilo plates and comma decimals', () => {
    expect(parseNumberInput('82.5', 'weightKg')).toEqual({ ok: true, value: 82.5 });
    expect(parseNumberInput('101,25', 'weightKg')).toEqual({ ok: true, value: 101.25 });
  });

  it('rejects weights off the 0.25 kg step or out of range', () => {
    expect(parseNumberInput('82.3', 'weightKg').ok).toBe(false);
    expect(parseNumberInput('501', 'weightKg')).toEqual({ ok: false, error: 'Must be 0–500' });
    expect(parseNumberInput('-5', 'weightKg').ok).toBe(false);
  });

  it('requires whole reps within 0–50', () => {
    expect(parseNumberInput('5', 'reps')).toEqual({ ok: true, value: 5 });
    expect(parseNumberInput('5.5', 'reps')).toEqual({ ok: false, error: 'Whole numbers only' });
    expect(parseNumberInput('51', 'reps').ok).toBe(false);
  });

  it('accepts RPE 1–10 in half steps only', () => {
    expect(parseNumberInput('7.5', 'rpe')).toEqual({ ok: true, value: 7.5 });
    expect(parseNumberInput('7.3', 'rpe').ok).toBe(false);
    expect(parseNumberInput('11', 'rpe').ok).toBe(false);
    expect(parseNumberInput('0', 'rpe').ok).toBe(false);
  });

  it('bounds symptom ratings', () => {
    expect(parseNumberInput('10', 'rating0to10').ok).toBe(true);
    expect(parseNumberInput('11', 'rating0to10').ok).toBe(false);
    expect(parseNumberInput('0', 'rating1to5').ok).toBe(false);
  });

  it('rejects text and malformed numbers', () => {
    for (const bad of ['abc', '1e3', '.', '-', '8..5', '80kg']) {
      expect(parseNumberInput(bad, 'weightKg').ok).toBe(false);
    }
  });
});

describe('helpers', () => {
  it('formats numbers without float noise', () => {
    expect(formatNumber(null)).toBe('');
    expect(formatNumber(82.5)).toBe('82.5');
    expect(formatNumber(100)).toBe('100');
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
  });

  it('detects inverted RPE ranges', () => {
    expect(validateRpeRange(8, 7)).toMatch(/above/);
    expect(validateRpeRange(6, 7)).toBeNull();
    expect(validateRpeRange(null, 7)).toBeNull();
  });
});

describe('schema validation', () => {
  const session = () => instantiateSession(buildProgramme().weeks[0]!);

  it('accepts a freshly created session', () => {
    expect(WorkoutSession.safeParse(session()).success).toBe(true);
  });

  it('rejects out-of-range values in a set', () => {
    const s = session().exercises[0]!.sets[0]!;
    expect(SetRecord.safeParse({ ...s, weightKg: 600 }).success).toBe(false);
    expect(SetRecord.safeParse({ ...s, rpe: 10.5 }).success).toBe(false);
    expect(SetRecord.safeParse({ ...s, actualReps: 2.5 }).success).toBe(false);
    expect(SetRecord.safeParse({ ...s, weightKg: 0 }).success).toBe(true);
  });

  it('rejects malformed timestamps and out-of-range ratings', () => {
    const s = session();
    expect(WorkoutSession.safeParse({ ...s, createdAt: '26/10/2026' }).success).toBe(false);
    expect(WorkoutSession.safeParse({ ...s, readiness: { ...s.readiness, hipGroin: 11 } }).success).toBe(false);
    expect(WorkoutSession.safeParse({ ...s, readiness: { ...s.readiness, confidence: 0 } }).success).toBe(false);
  });
});
