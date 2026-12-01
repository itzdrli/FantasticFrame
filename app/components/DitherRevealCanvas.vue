<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import { BAYER_4X4, prefersReducedMotion } from "~/utils/motion";
import { clamp } from "~/utils/math";

const props = defineProps<{
  src: string;
  active: boolean;
}>();

const emit = defineEmits<{ done: [] }>();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const visible = ref(false);

let rafId = 0;
let runToken = 0;

function parseCssHexOrRgb(
  raw: string,
  fallback: [number, number, number],
): [number, number, number] {
  const s = raw.trim();
  if (s.startsWith("#") && s.length === 7) {
    return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
  }
  const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (m) {
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  return fallback;
}

function stopReveal(notify = false) {
  runToken++;
  cancelAnimationFrame(rafId);
  rafId = 0;
  if (visible.value) {
    visible.value = false;
    if (notify) emit("done");
  }
}

onBeforeUnmount(() => stopReveal(false));

async function startReveal(src: string) {
  const myToken = ++runToken;
  cancelAnimationFrame(rafId);
  rafId = 0;

  if (!src || prefersReducedMotion()) {
    visible.value = false;
    emit("done");
    return;
  }

  visible.value = true;
  await nextTick();
  if (myToken !== runToken) return;

  const canvas = canvasRef.value;
  if (!canvas) {
    visible.value = false;
    emit("done");
    return;
  }

  const img = new Image();
  const loaded = await new Promise<boolean>((resolve) => {
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = src;
  });

  if (myToken !== runToken || !loaded || img.naturalWidth === 0 || img.naturalHeight === 0) {
    if (myToken === runToken) {
      visible.value = false;
      emit("done");
    }
    return;
  }

  const w = clamp(Math.round(img.naturalWidth), 48, 144);
  const h = Math.max(32, Math.round((w * img.naturalHeight) / img.naturalWidth));
  canvas.width = w;
  canvas.height = h;

  const offscreen = document.createElement("canvas");
  offscreen.width = w;
  offscreen.height = h;
  const offCtx = offscreen.getContext("2d");
  const ctx = canvas.getContext("2d");
  if (!offCtx || !ctx) {
    visible.value = false;
    emit("done");
    return;
  }

  offCtx.drawImage(img, 0, 0, w, h);
  let srcPixels: Uint8ClampedArray;
  try {
    srcPixels = offCtx.getImageData(0, 0, w, h).data;
  } catch {
    visible.value = false;
    emit("done");
    return;
  }

  const outImage = ctx.createImageData(w, h);
  const out = outImage.data;

  const style = getComputedStyle(document.documentElement);
  const bgRgb = parseCssHexOrRgb(style.getPropertyValue("--color-nord-0"), [27, 27, 27]);
  const accentRgb = parseCssHexOrRgb(style.getPropertyValue("--color-nord-8"), [90, 162, 238]);
  const dotHighlight: [number, number, number] = [
    Math.min(255, Math.round(accentRgb[0] * 0.65 + 255 * 0.35)),
    Math.min(255, Math.round(accentRgb[1] * 0.65 + 255 * 0.35)),
    Math.min(255, Math.round(accentRgb[2] * 0.65 + 255 * 0.35)),
  ];

  const DURATION = 560;
  const startTime = performance.now();

  const renderFrame = (now: number) => {
    if (myToken !== runToken) return;
    const t = clamp((now - startTime) / DURATION, 0, 1);
    const eased = 1 - (1 - t) ** 3;
    const waveY = -0.16 + eased * 1.32;

    for (let y = 0; y < h; y++) {
      const ny = y / h;
      const rowOffset = (y & 3) * 4;
      const isScanEdge = Math.abs(ny - (waveY + 0.12)) < 0.024;
      const isAbove = ny < waveY - 0.14;
      const isBelow = ny > waveY + 0.14;

      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        if (isAbove) {
          out[idx + 3] = 0;
          continue;
        }

        const r = srcPixels[idx]!;
        const g = srcPixels[idx + 1]!;
        const b = srcPixels[idx + 2]!;
        const bayer = BAYER_4X4[rowOffset + (x & 3)]!;

        if (isScanEdge) {
          out[idx] = Math.min(255, Math.round(accentRgb[0] * 0.45 + 255 * 0.55));
          out[idx + 1] = Math.min(255, Math.round(accentRgb[1] * 0.45 + 255 * 0.55));
          out[idx + 2] = Math.min(255, Math.round(accentRgb[2] * 0.45 + 255 * 0.55));
          out[idx + 3] = 235;
          continue;
        }

        if (isBelow) {
          const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          const lit = luma > bayer;
          const col = lit ? dotHighlight : bgRgb;
          out[idx] = col[0];
          out[idx + 1] = col[1];
          out[idx + 2] = col[2];
          out[idx + 3] = 244;
          continue;
        }

        // Active transition band: multi-level RGB ordered Bayer quantization
        const bandProgress = clamp((waveY + 0.14 - ny) / 0.28, 0, 1);
        const levels = 2 + Math.floor(bandProgress * 5);
        const denom = levels - 1;
        const ditherOffset = bayer - 0.5;
        out[idx] = clamp(Math.round((r / 255) * denom + ditherOffset) / denom, 0, 1) * 255;
        out[idx + 1] = clamp(Math.round((g / 255) * denom + ditherOffset) / denom, 0, 1) * 255;
        out[idx + 2] = clamp(Math.round((b / 255) * denom + ditherOffset) / denom, 0, 1) * 255;
        out[idx + 3] = Math.round(244 * (1 - bandProgress * bandProgress));
      }
    }

    ctx.putImageData(outImage, 0, 0);

    if (t >= 1) {
      visible.value = false;
      emit("done");
      return;
    }
    rafId = requestAnimationFrame(renderFrame);
  };

  rafId = requestAnimationFrame(renderFrame);
}

watch(
  [() => props.active, () => props.src],
  ([active, src]) => {
    if (active) {
      void startReveal(src);
    } else {
      stopReveal(false);
    }
  },
  { immediate: true },
);
</script>

<template>
  <canvas
    v-if="visible"
    ref="canvasRef"
    aria-hidden="true"
    class="pointer-events-none absolute inset-0 size-full"
    style="image-rendering: pixelated"
  />
</template>
