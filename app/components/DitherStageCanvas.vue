<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { usePreferences } from "~/composables/usePreferences";
import { BAYER_4X4, prefersReducedMotion, stepSpring } from "~/utils/motion";
import { PALETTES } from "~/utils/themes";
import { clamp } from "~/utils/math";

const props = defineProps<{
  dragging: boolean;
  pointerX: number;
  pointerY: number;
  pointerActive: boolean;
  safeRect?: { x: number; y: number; w: number; h: number } | null;
}>();

const { themeId } = usePreferences();
const canvasRef = ref<HTMLCanvasElement | null>(null);

const CELL_PX = 4;

const VERT_SRC = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_ptr;
uniform float u_ptrActive;
uniform float u_drag;
uniform vec4 u_safe;
uniform vec3 u_muted;
uniform vec3 u_accent;
uniform float u_isDark;

float b2(float x, float y) {
  return 2.0 * mod(x + y, 2.0) + y;
}

float bayer4(vec2 cell) {
  float x = mod(cell.x, 4.0);
  float y = mod(cell.y, 4.0);
  float cx = floor(x * 0.5);
  float cy = floor(y * 0.5);
  float fx = mod(x, 2.0);
  float fy = mod(y, 2.0);
  return (4.0 * b2(fx, fy) + b2(cx, cy) + 0.5) / 16.0;
}

float safeBoxMask(vec2 uv, vec4 rect) {
  if (rect.z <= 0.0 || rect.w <= 0.0) return 1.0;
  vec2 center = rect.xy + rect.zw * 0.5;
  vec2 halfSize = rect.zw * 0.5 + vec2(0.03, 0.04);
  vec2 d = abs(uv - center) - halfSize;
  float dist = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
  return smoothstep(0.0, 0.13, dist);
}

void main() {
  vec2 cell = floor(gl_FragCoord.xy);
  vec2 uv = vec2(gl_FragCoord.x / u_res.x, 1.0 - gl_FragCoord.y / u_res.y);
  float aspect = u_res.x / max(1.0, u_res.y);

  vec2 toPtr = (uv - u_ptr) * vec2(aspect, 1.0);
  float dist = length(toPtr);

  // Subtle gravitational pinch toward pointer while dragging files
  vec2 warpedUv = uv - normalize(toPtr + vec2(0.0001)) * (u_drag * 0.04 * exp(-dist * 3.5));

  float w1 = sin(warpedUv.x * 5.4 + u_time * 0.42 + cos(warpedUv.y * 3.8 - u_time * 0.29));
  float w2 = cos((warpedUv.x * 3.1 - warpedUv.y * 4.5) - u_time * 0.34);
  float wave = 0.5 + 0.5 * (0.6 * w1 + 0.4 * w2);
  float shapedWave = smoothstep(0.22, 0.92, wave);

  float quiet = safeBoxMask(uv, u_safe);
  float spot = exp(-dist * dist * 13.0) * u_ptrActive * 0.42 * quiet;
  float ripple = (0.5 + 0.5 * sin(dist * 24.0 - u_time * 3.2)) * exp(-dist * 4.2) * u_ptrActive * quiet;
  float ring = smoothstep(0.04, 0.0, abs(fract(dist * 6.0 - u_time * 1.5) - 0.5)) * exp(-dist * 3.0) * u_drag * quiet;

  float baseField = (0.015 + 0.14 * shapedWave) * quiet;
  float energy = baseField + spot * (0.9 + 0.2 * ripple) + u_drag * (0.22 * exp(-dist * 2.8) + 0.28 * ring) * quiet;

  float threshold = bayer4(cell);
  float on = step(threshold, clamp(energy, 0.0, 0.96));

  float accentMix = clamp(spot * 1.6 + u_drag * (0.45 * exp(-dist * 3.0) + 0.75 * ring), 0.0, 1.0);
  vec3 col = mix(u_muted, u_accent, accentMix);
  float baseAlpha = mix(0.08, 0.095, u_isDark);
  float hotAlpha = mix(0.26, 0.32, u_isDark);
  float alpha = on * mix(baseAlpha, hotAlpha, accentMix) * quiet;

  gl_FragColor = vec4(col * alpha, alpha);
}
`;

function parseRgbCss(raw: string, fallback: [number, number, number]): [number, number, number] {
  const s = raw.trim();
  if (s.startsWith("#") && s.length === 7) {
    return [
      parseInt(s.slice(1, 3), 16) / 255,
      parseInt(s.slice(3, 5), 16) / 255,
      parseInt(s.slice(5, 7), 16) / 255,
    ];
  }
  const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (m) {
    return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
  }
  return fallback;
}

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

let rafId = 0;
let resizeObs: ResizeObserver | null = null;
let redrawStatic: (() => void) | null = null;
let refreshColors: (() => void) | null = null;
let cleanupGl: (() => void) | null = null;

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId);
  resizeObs?.disconnect();
  resizeObs = null;
  redrawStatic = null;
  refreshColors = null;
  cleanupGl?.();
  cleanupGl = null;
});

onMounted(() => {
  const canvas = canvasRef.value;
  if (!canvas) return;

  let cw = 1;
  let ch = 1;
  let mutedRgb: [number, number, number] = [0.63, 0.63, 0.63];
  let accentRgb: [number, number, number] = [0.35, 0.63, 0.93];
  let isDark = 1;

  const updateThemeColors = () => {
    const style = getComputedStyle(document.documentElement);
    const palette = PALETTES[themeId.value];
    isDark = palette.dark ? 1 : 0;
    mutedRgb = parseRgbCss(style.getPropertyValue("--color-nord-4"), [0.63, 0.63, 0.63]);
    accentRgb = parseRgbCss(style.getPropertyValue("--color-nord-8"), [0.35, 0.63, 0.93]);
  };
  updateThemeColors();
  refreshColors = updateThemeColors;

  const syncSize = () => {
    const rect = canvas.getBoundingClientRect();
    cw = Math.max(1, Math.round(rect.width / CELL_PX));
    ch = Math.max(1, Math.round(rect.height / CELL_PX));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
  };
  syncSize();

  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });

  let glState: {
    gl: WebGLRenderingContext;
    program: WebGLProgram;
    buffer: WebGLBuffer;
    uRes: WebGLUniformLocation | null;
    uTime: WebGLUniformLocation | null;
    uPtr: WebGLUniformLocation | null;
    uPtrActive: WebGLUniformLocation | null;
    uDrag: WebGLUniformLocation | null;
    uSafe: WebGLUniformLocation | null;
    uMuted: WebGLUniformLocation | null;
    uAccent: WebGLUniformLocation | null;
    uIsDark: WebGLUniformLocation | null;
  } | null = null;

  if (gl) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const program = vs && fs ? gl.createProgram() : null;
    if (vs && fs && program) {
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const buffer = gl.createBuffer();
        if (buffer) {
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
            gl.STATIC_DRAW,
          );
          const posLoc = gl.getAttribLocation(program, "a_pos");
          gl.enableVertexAttribArray(posLoc);
          gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
          glState = {
            gl,
            program,
            buffer,
            uRes: gl.getUniformLocation(program, "u_res"),
            uTime: gl.getUniformLocation(program, "u_time"),
            uPtr: gl.getUniformLocation(program, "u_ptr"),
            uPtrActive: gl.getUniformLocation(program, "u_ptrActive"),
            uDrag: gl.getUniformLocation(program, "u_drag"),
            uSafe: gl.getUniformLocation(program, "u_safe"),
            uMuted: gl.getUniformLocation(program, "u_muted"),
            uAccent: gl.getUniformLocation(program, "u_accent"),
            uIsDark: gl.getUniformLocation(program, "u_isDark"),
          };
        }
      } else {
        gl.deleteProgram(program);
      }
    }
  }

  const ctx2d = !glState ? canvas.getContext("2d") : null;
  let img2d: ImageData | null = null;

  // Spring-smoothed interaction state
  let px = props.pointerX;
  let py = props.pointerY;
  let vx = 0;
  let vy = 0;
  let ptrPresence = props.pointerActive ? 1 : 0;
  let dragMix = props.dragging ? 1 : 0;
  let lastTs = performance.now();
  let last2dTs = 0;
  let elapsed = 0;

  const drawFrame = (timeSec: number) => {
    const safe = props.safeRect;
    const sx = safe?.x ?? 0;
    const sy = safe?.y ?? 0;
    const sw = safe?.w ?? 0;
    const sh = safe?.h ?? 0;

    if (glState) {
      const g = glState.gl;
      g.viewport(0, 0, cw, ch);
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
      g.useProgram(glState.program);
      g.uniform2f(glState.uRes, cw, ch);
      g.uniform1f(glState.uTime, timeSec);
      g.uniform2f(glState.uPtr, px, py);
      g.uniform1f(glState.uPtrActive, ptrPresence);
      g.uniform1f(glState.uDrag, dragMix);
      g.uniform4f(glState.uSafe, sx, sy, sw, sh);
      g.uniform3f(glState.uMuted, mutedRgb[0], mutedRgb[1], mutedRgb[2]);
      g.uniform3f(glState.uAccent, accentRgb[0], accentRgb[1], accentRgb[2]);
      g.uniform1f(glState.uIsDark, isDark);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      return;
    }

    if (!ctx2d) return;
    if (!img2d || img2d.width !== cw || img2d.height !== ch) {
      img2d = ctx2d.createImageData(cw, ch);
    }
    const buf = img2d.data;
    const aspect = cw / Math.max(1, ch);
    const baseAlpha = isDark ? 0.095 : 0.08;
    const hotAlpha = isDark ? 0.32 : 0.26;

    for (let y = 0; y < ch; y++) {
      const v = y / ch;
      const rowOffset = (y & 3) * 4;
      for (let x = 0; x < cw; x++) {
        const u = x / cw;
        const dx = (u - px) * aspect;
        const dy = v - py;
        const dist = Math.hypot(dx, dy);

        const w1 = Math.sin(u * 5.4 + timeSec * 0.42 + Math.cos(v * 3.8 - timeSec * 0.29));
        const w2 = Math.cos(u * 3.1 - v * 4.5 - timeSec * 0.34);
        const wave = 0.5 + 0.5 * (0.6 * w1 + 0.4 * w2);
        const tw = clamp((wave - 0.22) / 0.7, 0, 1);
        const shapedWave = tw * tw * (3 - 2 * tw);

        let quiet = 1;
        if (sw > 0 && sh > 0) {
          const cx = sx + sw * 0.5;
          const cy = sy + sh * 0.5;
          const qx = Math.abs(u - cx) - (sw * 0.5 + 0.03);
          const qy = Math.abs(v - cy) - (sh * 0.5 + 0.04);
          const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
          const t = clamp(sd / 0.13, 0, 1);
          quiet = t * t * (3 - 2 * t);
        }

        const spot = Math.exp(-dist * dist * 13) * ptrPresence * 0.42 * quiet;
        const energy =
          (0.015 + 0.14 * shapedWave) * quiet +
          spot * 0.9 +
          dragMix * 0.22 * Math.exp(-dist * 2.8) * quiet;
        const threshold = BAYER_4X4[rowOffset + (x & 3)]!;
        const idx = (y * cw + x) * 4;
        if (clamp(energy, 0, 0.96) > threshold) {
          const amix = clamp(spot * 1.6 + dragMix * 0.45 * Math.exp(-dist * 3), 0, 1);
          const r = (mutedRgb[0] * (1 - amix) + accentRgb[0] * amix) * 255;
          const g = (mutedRgb[1] * (1 - amix) + accentRgb[1] * amix) * 255;
          const b = (mutedRgb[2] * (1 - amix) + accentRgb[2] * amix) * 255;
          const a = (baseAlpha * (1 - amix) + hotAlpha * amix) * quiet * 255;
          buf[idx] = r;
          buf[idx + 1] = g;
          buf[idx + 2] = b;
          buf[idx + 3] = a;
        } else {
          buf[idx + 3] = 0;
        }
      }
    }
    ctx2d.putImageData(img2d, 0, 0);
  };

  redrawStatic = () => drawFrame(0);

  if (prefersReducedMotion()) {
    drawFrame(0);
  } else {
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (document.hidden) {
        lastTs = now;
        return;
      }
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      elapsed += dt;

      const sx = stepSpring(px, props.pointerX, vx, 140, 19, dt);
      px = sx.value;
      vx = sx.velocity;
      const sy = stepSpring(py, props.pointerY, vy, 140, 19, dt);
      py = sy.value;
      vy = sy.velocity;

      const rate = clamp(dt * 9, 0, 1);
      ptrPresence += ((props.pointerActive ? 1 : 0) - ptrPresence) * rate;
      dragMix += ((props.dragging ? 1 : 0) - dragMix) * rate;

      if (!glState && now - last2dTs < 32) return;
      last2dTs = now;
      drawFrame(elapsed);
    };
    rafId = requestAnimationFrame(tick);
  }

  resizeObs = new ResizeObserver(() => {
    syncSize();
    if (prefersReducedMotion()) drawFrame(0);
  });
  resizeObs.observe(canvas);

  cleanupGl = () => {
    if (glState) {
      glState.gl.deleteBuffer(glState.buffer);
      glState.gl.deleteProgram(glState.program);
      glState = null;
    }
  };
});

watch(
  themeId,
  () => {
    refreshColors?.();
    if (prefersReducedMotion()) redrawStatic?.();
  },
  { flush: "post" },
);
</script>

<template>
  <canvas
    ref="canvasRef"
    aria-hidden="true"
    class="pointer-events-none absolute inset-0 size-full"
    style="image-rendering: pixelated"
  />
</template>
