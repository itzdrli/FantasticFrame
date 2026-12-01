import { describe, expect, it } from "vitest";
import { BAYER_4X4, snapCenter, stepSpring } from "../app/utils/motion";
import { extractAmbientPalette } from "../app/utils/colorPalette";

function solidRgba(
  width: number,
  height: number,
  fill: (x: number, y: number) => [number, number, number, number],
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = fill(x, y);
      const i = (y * width + x) * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = a;
    }
  }
  return buf;
}

describe("motion & palette utilities", () => {
  it("defines 16 unique Bayer 4x4 thresholds strictly inside (0, 1)", () => {
    expect(BAYER_4X4).toHaveLength(16);
    expect(new Set(BAYER_4X4).size).toBe(16);
    for (const v of BAYER_4X4) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("stepSpring converges smoothly toward target even under clamped large dt", () => {
    let value = 0;
    let velocity = 0;
    for (let i = 0; i < 60; i++) {
      const next = stepSpring(value, 1, velocity, 180, 20, 0.5);
      value = next.value;
      velocity = next.velocity;
      expect(Number.isFinite(value)).toBe(true);
      expect(Number.isFinite(velocity)).toBe(true);
    }
    expect(value).toBeCloseTo(1, 2);
    expect(Math.abs(velocity)).toBeLessThan(0.05);
  });

  it("snapCenter snaps near-zero values and leaves outer values intact", () => {
    expect(snapCenter(0.02)).toEqual({ value: 0, snapped: true });
    expect(snapCenter(-0.035)).toEqual({ value: 0, snapped: true });
    expect(snapCenter(0.12)).toEqual({ value: 0.12, snapped: false });
    expect(snapCenter(-0.5)).toEqual({ value: -0.5, snapped: false });
  });

  it("extractAmbientPalette picks 3 separated dominant colours from multi-hue buffers", () => {
    const data = solidRgba(30, 30, (x) => {
      if (x < 10) return [220, 70, 60, 255]; // warm red
      if (x < 20) return [40, 175, 110, 255]; // emerald green
      return [60, 130, 225, 255]; // cobalt blue
    });
    const palette = extractAmbientPalette(data, 30, 30);
    expect(palette).toHaveLength(3);
    expect(new Set(palette).size).toBe(3);
    for (const hex of palette) {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("extractAmbientPalette falls back cleanly on monochrome buffers", () => {
    const gray = solidRgba(20, 20, () => [120, 120, 120, 255]);
    const palette = extractAmbientPalette(gray, 20, 20, "#787878");
    expect(palette).toHaveLength(3);
    expect(palette[0]).toBe("#787878");
    for (const hex of palette) {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});
