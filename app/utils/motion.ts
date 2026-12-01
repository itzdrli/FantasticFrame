import { clamp } from "~/utils/math";

/** Canonical 4×4 Bayer ordered dithering thresholds normalized to (0, 1). */
export const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5,
].map((v) => (v + 0.5) / 16);

export const EASE_OPTICAL = "cubic-bezier(0.16, 1, 0.3, 1)";

const SPRING_SNAPPY_LINEAR =
  "linear(0, 0.0950, 0.2910, 0.5007, 0.6813, 0.8181, 0.9117, 0.9697, 1.0016, 1.0159, 1.0199, 1.0184, 1.0146, 1.0104, 1.0067, 1.0039, 1)";
const SPRING_BOUNCY_LINEAR =
  "linear(0, 0.1278, 0.3842, 0.6417, 0.8415, 0.9694, 1.0353, 1.0576, 1.0549, 1.0412, 1.0256, 1.0126, 1.0037, 0.9988, 0.9968, 0.9966, 1)";

let supportsLinearEasingCache: boolean | null = null;

function supportsLinearEasing(): boolean {
  if (supportsLinearEasingCache !== null) return supportsLinearEasingCache;
  if (typeof CSS === "undefined" || typeof CSS.supports !== "function") {
    return false;
  }
  supportsLinearEasingCache = CSS.supports("animation-timing-function", "linear(0, 1)");
  return supportsLinearEasingCache;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Crisp ~2% overshoot spring for frame FLIP morphing and sliding indicators. */
export function springSnappy(): string {
  return supportsLinearEasing() ? SPRING_SNAPPY_LINEAR : "cubic-bezier(0.22, 1, 0.36, 1)";
}

/** Tactile ~6% overshoot spring for ejected print receipts and contact sheets. */
export function springBouncy(): string {
  return supportsLinearEasing() ? SPRING_BOUNCY_LINEAR : "cubic-bezier(0.34, 1.56, 0.64, 1)";
}

/** Semi-implicit Euler 1D spring step, clamped for tab-switch frame gaps. */
export function stepSpring(
  value: number,
  target: number,
  velocity: number,
  stiffness: number,
  damping: number,
  dt: number,
): { value: number; velocity: number } {
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
  if (safeDt === 0) return { value, velocity };
  const accel = (target - value) * stiffness - velocity * damping;
  const nextVelocity = velocity + accel * safeDt;
  const nextValue = value + nextVelocity * safeDt;
  return { value: nextValue, velocity: nextVelocity };
}

/** Magnetically snaps values close to center (0) while preserving outer precision. */
export function snapCenter(value: number, threshold = 0.035): { value: number; snapped: boolean } {
  if (Math.abs(value) <= threshold) {
    return { value: 0, snapped: true };
  }
  return { value, snapped: false };
}
