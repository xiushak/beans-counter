export const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
export function motionPreference() {
  return window.matchMedia(reducedMotionQuery);
}
export function canAnimateDelights() {
  return !document.hidden && !motionPreference().matches;
}
