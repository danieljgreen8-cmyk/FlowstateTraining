import { DEFAULT_WEEKS } from '../programme/defaultProgramme';
import { SQUAT_REBUILD_TRACK_ID } from './ids';
import type { TrackDefinition } from './types';

export const SQUAT_REBUILD: TrackDefinition = {
  id: SQUAT_REBUILD_TRACK_ID,
  name: '12-Week Squat Rebuild',
  shortName: 'Squat Rebuild',
  tagline: 'Rebuild squat strength and confidence for Olympic weightlifting.',
  description:
    'One dedicated squat session a week alongside your other training. Back and front squats alternate weekly through three phases — Rebuild, Develop and Transition — with RPE-based loading, mobility work and symptom tracking.',
  facts: ['12 weeks', '1 session / week', '60–75 min', 'RPE-based'],
  loading: 'rpe',
  programmeIntro: 'One dedicated squat session per week. Odd weeks back squat, even weeks front squat. Tap a week to see the full plan, start the session or edit the template.',
  howItWorks: [
    'Odd weeks: back squat. Even weeks: front squat. Six of each.',
    'Three phases: Rebuild (RPE 5–6), Develop (6–7), Transition (6–8). No max testing.',
    'Each session: readiness check → warm-up → squat → accessories → review.',
    'Every set you log is saved immediately. Close the app at any time and resume later.',
    'After each session the app suggests whether to progress, repeat or reduce next time — and explains why. You decide.',
  ],
  weeks: DEFAULT_WEEKS,
};
