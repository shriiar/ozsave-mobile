// One calm motion for the dashboard: a plain ease-in-out, a little under a third of a second.
// Used when you switch Spent / Income and when you change Week / 2 weeks / Month, so cards grow or
// shrink to their new size, bars ease to their new heights and new numbers fade in, instead of jumping.
import { Easing, FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

export const MOVE_MS = 300;
export const EASE = Easing.inOut(Easing.ease);

/** A card or section easing to its new size and place when what's in it (or above it) changes */
export const smoothLayout = LinearTransition.duration(MOVE_MS).easing(EASE);
/** New content (a number, a list) fading in */
export const fadeIn = FadeIn.duration(MOVE_MS).easing(EASE);
/** A whole section that comes and goes ("Needs your attention") */
export const sectionIn = FadeIn.duration(MOVE_MS).easing(EASE);
export const sectionOut = FadeOut.duration(200).easing(EASE);
