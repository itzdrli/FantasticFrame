import { clamp } from "~/utils/math";

const HEX_RE = /^#[0-9a-f]{6}$/i;
const BUCKET_COUNT = 12;

function toHexByte(n: number): string {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

function parseHex(hex: string): [number, number, number] {
  const safe = HEX_RE.test(hex) ? hex : "#4c566a";
  return [
    parseInt(safe.slice(1, 3), 16),
    parseInt(safe.slice(3, 5), 16),
    parseInt(safe.slice(5, 7), 16),
  ];
}

function shiftTone(hex: string, delta: number): string {
  const [r, g, b] = parseHex(hex);
  return rgbToHex(r + delta, g + delta, b + delta);
}

interface HueBucket {
  index: number;
  count: number;
  sumSat: number;
  sumR: number;
  sumG: number;
  sumB: number;
}

/**
 * Extracts up to 3 well-separated dominant accent colours from an RGBA buffer
 * for the ambient darkroom stage, padding cleanly for monochrome photos.
 */
export function extractAmbientPalette(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  fallbackTone = "#4c566a",
): string[] {
  const baseTone = HEX_RE.test(fallbackTone) ? fallbackTone.toLowerCase() : "#4c566a";
  const totalPixels = Math.floor(Math.min(width * height, data.length / 4));

  const buckets: HueBucket[] = Array.from({ length: BUCKET_COUNT }, (_, index) => ({
    index,
    count: 0,
    sumSat: 0,
    sumR: 0,
    sumG: 0,
    sumB: 0,
  }));

  if (width > 0 && height > 0 && totalPixels > 0) {
    const stride = Math.max(1, Math.floor(totalPixels / 2500));
    for (let p = 0; p < totalPixels; p += stride) {
      const idx = p * 4;
      const a = data[idx + 3] ?? 255;
      if (a < 128) continue;

      const rByte = data[idx]!;
      const gByte = data[idx + 1]!;
      const bByte = data[idx + 2]!;
      const r = rByte / 255;
      const g = gByte / 255;
      const b = bByte / 255;

      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const delta = max - min;
      const luma = (max + min) / 2;
      if (luma < 0.08 || luma > 0.92 || delta === 0) continue;

      const sat = delta / (1 - Math.abs(2 * luma - 1));
      if (sat < 0.14) continue;

      let hue6: number;
      if (max === r) {
        hue6 = (g - b) / delta + (g < b ? 6 : 0);
      } else if (max === g) {
        hue6 = (b - r) / delta + 2;
      } else {
        hue6 = (r - g) / delta + 4;
      }

      const bucketIdx = Math.floor((hue6 / 6) * BUCKET_COUNT) % BUCKET_COUNT;
      const bucket = buckets[bucketIdx]!;
      bucket.count++;
      bucket.sumSat += sat;
      bucket.sumR += rByte;
      bucket.sumG += gByte;
      bucket.sumB += bByte;
    }
  }

  const ranked = buckets
    .filter((b) => b.count > 0)
    .map((b) => {
      const avgSat = b.sumSat / b.count;
      return { ...b, score: b.count * (0.35 + avgSat ** 1.35) };
    })
    .sort((a, b) => b.score - a.score);

  const picked: typeof ranked = [];
  for (const candidate of ranked) {
    const farEnough = picked.every((sel) => {
      const diff = Math.abs(sel.index - candidate.index);
      return Math.min(diff, BUCKET_COUNT - diff) >= 2;
    });
    if (farEnough) {
      picked.push(candidate);
      if (picked.length === 3) break;
    }
  }

  const out = picked.map((b) => rgbToHex(b.sumR / b.count, b.sumG / b.count, b.sumB / b.count));

  const seed = out[0] ?? baseTone;
  const fallbacks = [baseTone, shiftTone(seed, 28), shiftTone(seed, -28), "#5aa2ee", "#4c566a"];
  for (const fb of fallbacks) {
    if (out.length >= 3) break;
    if (!out.includes(fb)) out.push(fb);
  }
  while (out.length < 3) {
    out.push(baseTone);
  }

  return out.slice(0, 3);
}
