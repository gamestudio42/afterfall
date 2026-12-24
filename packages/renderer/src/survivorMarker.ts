/** Ordinary membership stays quiet; selection and infection keep larger cues. */
export function survivorMarkerScale(
  distance: number,
  verticalFov: number,
  viewportHeight: number,
  selected = false,
  infected = false,
): number {
  const radius = selected ? 8 : infected ? 6 : 5;
  return Math.min(4, Math.max(0.25, (2 * radius * distance * Math.tan((verticalFov * Math.PI) / 360)) / Math.max(1, viewportHeight)));
}

export const SURVIVOR_MARKER_HEIGHT = 2.8;
