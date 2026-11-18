/**
 * Home's own colour, for the 3D drawing (the selection outline, the snap grid). It lives in /brand.css,
 * written from the fleet's one list of app colours, and index.html loads that before anything renders,
 * so the scene reads it from there instead of keeping a copy.
 */
let cached = '';
export function brandColour(): string {
  if (!cached && typeof document !== 'undefined') {
    cached = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim();
  }
  return cached || '#ffffff';
}
