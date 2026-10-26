/** Validation limits shared by input fields, the data model and backup import. */
export const LIMITS = {
  weightKg: { min: 0, max: 500, step: 0.25 },
  reps: { min: 0, max: 50, step: 1 },
  rpe: { min: 1, max: 10, step: 0.5 },
  rating1to5: { min: 1, max: 5, step: 1 },
  rating0to10: { min: 0, max: 10, step: 1 },
  durationMin: { min: 1, max: 300, step: 1 },
  kneeToWallCm: { min: 0, max: 30, step: 0.5 },
  restSec: { min: 0, max: 900, step: 1 },
} as const;

export type LimitKey = keyof typeof LIMITS;
