import { HYROX_PREP } from './hyroxPrep';
import { SQUAT_REBUILD } from './squatRebuild';
import type { TrackDefinition } from './types';

/** All tracks offered in the app, in display order. */
export const TRACKS: TrackDefinition[] = [SQUAT_REBUILD, HYROX_PREP];

export function getTrack(id: string): TrackDefinition | undefined {
  return TRACKS.find((t) => t.id === id);
}
