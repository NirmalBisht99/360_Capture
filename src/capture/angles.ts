export const CAPTURE_COUNT = 12; // 30° apart — see spec §6 for overlap reasoning
export const CAPTURE_TOLERANCE_DEG = 3;
export const CAPTURE_HOLD_MS = 350; // debounce so the shot isn't blurred mid-pan

/** Evenly spaced yaw targets covering a full 360° rotation. */
export function buildTargetAngles(count = CAPTURE_COUNT): number[] {
  const step = 360 / count;
  return Array.from({ length: count }, (_, i) => Math.round(i * step));
}

export function angularDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}
