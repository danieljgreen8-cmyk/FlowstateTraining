import type { WeekSpec } from '../programme/defaultProgramme';

/**
 * A training track: a self-contained programme the user can choose at
 * first launch (and later in Settings). Adding a track means adding one
 * definition to the registry.
 */
export interface TrackDefinition {
  /** Stable id stored on programme records — never change once shipped. */
  id: string;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  /** Key facts shown on the track card, e.g. "12 weeks". */
  facts: string[];
  /** How load is prescribed — drives the RPE explainer in onboarding. */
  loading: 'rpe';
  /** "How it works" bullets shown before starting the track. */
  howItWorks: string[];
  /** Intro paragraph at the top of the Programme tab. */
  programmeIntro: string;
  /** Week templates the programme is built from (and reset to). */
  weeks: WeekSpec[];
}
