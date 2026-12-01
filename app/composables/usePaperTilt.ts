import { computed, onScopeDispose, ref, watch, type CSSProperties, type ComputedRef } from "vue";
import { prefersReducedMotion, stepSpring } from "~/utils/motion";
import { clamp } from "~/utils/math";

const MAX_TILT_DEG = 3.5;
const STIFFNESS = 180;
const DAMPING = 20;

/**
 * Spring-damped 3D physical print tilt and specular paper sheen for desktop hover.
 * Sleeps completely (zero RAF, zero transform) when settled or disabled so
 * subpixel caption text remains crisp at rest.
 */
export function usePaperTilt(enabled: ComputedRef<boolean>) {
  const state = ref({
    rx: 0,
    ry: 0,
    gx: 50,
    gy: 50,
    sheen: 0,
    active: false,
  });

  let rx = 0;
  let ry = 0;
  let vx = 0;
  let vy = 0;
  let gx = 50;
  let gy = 50;
  let sheen = 0;

  let targetRx = 0;
  let targetRy = 0;
  let targetGx = 50;
  let targetGy = 50;
  let hovering = false;

  let rafId = 0;
  let lastTs = 0;

  function step(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;

    const sx = stepSpring(rx, targetRx, vx, STIFFNESS, DAMPING, dt);
    rx = sx.value;
    vx = sx.velocity;

    const sy = stepSpring(ry, targetRy, vy, STIFFNESS, DAMPING, dt);
    ry = sy.value;
    vy = sy.velocity;

    const rate = clamp(dt * 12, 0, 1);
    gx += (targetGx - gx) * rate;
    gy += (targetGy - gy) * rate;
    const targetSheen = hovering && enabled.value ? 0.13 : 0;
    sheen += (targetSheen - sheen) * rate;

    const settled =
      !hovering &&
      Math.abs(rx) < 0.01 &&
      Math.abs(ry) < 0.01 &&
      Math.abs(vx) < 0.01 &&
      Math.abs(vy) < 0.01 &&
      sheen < 0.002;

    if (settled) {
      rx = 0;
      ry = 0;
      vx = 0;
      vy = 0;
      sheen = 0;
      state.value = { rx: 0, ry: 0, gx: 50, gy: 50, sheen: 0, active: false };
      rafId = 0;
      return;
    }

    state.value = { rx, ry, gx, gy, sheen, active: true };
    rafId = requestAnimationFrame(step);
  }

  function wake() {
    if (rafId || !import.meta.client) return;
    lastTs = performance.now();
    rafId = requestAnimationFrame(step);
  }

  function onMove(event: PointerEvent, el: HTMLElement | undefined) {
    if (event.pointerType === "touch" || !enabled.value || !el || prefersReducedMotion()) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    const ny = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    targetRx = -ny * MAX_TILT_DEG;
    targetRy = nx * MAX_TILT_DEG;
    targetGx = (nx * 0.5 + 0.5) * 100;
    targetGy = (ny * 0.5 + 0.5) * 100;
    hovering = true;
    wake();
  }

  function onLeave() {
    targetRx = 0;
    targetRy = 0;
    hovering = false;
    if (state.value.active) wake();
  }

  watch(enabled, (ok) => {
    if (!ok) {
      targetRx = 0;
      targetRy = 0;
      hovering = false;
      if (state.value.active) wake();
    }
  });

  onScopeDispose(() => {
    cancelAnimationFrame(rafId);
    rafId = 0;
  });

  const tiltStyle = computed<CSSProperties>(() => {
    if (!state.value.active) return {};
    return {
      transform: `perspective(1200px) rotateX(${state.value.rx.toFixed(3)}deg) rotateY(${state.value.ry.toFixed(3)}deg)`,
      willChange: "transform",
    };
  });

  const shadowStyle = computed<CSSProperties>(() => {
    if (!state.value.active) return {};
    const sx = (-state.value.ry * 3.2).toFixed(1);
    const sy = (state.value.rx * 3.2 + 12).toFixed(1);
    return {
      boxShadow: `${sx}px ${sy}px 38px rgba(0, 0, 0, 0.48)`,
    };
  });

  const sheenStyle = computed<CSSProperties>(() => ({
    background: `radial-gradient(circle at ${state.value.gx.toFixed(1)}% ${state.value.gy.toFixed(1)}%, rgba(255, 255, 255, 0.9) 0%, rgba(255, 255, 255, 0.18) 38%, transparent 72%)`,
    opacity: state.value.sheen.toFixed(3),
  }));

  return {
    tiltActive: computed(() => state.value.active),
    tiltStyle,
    shadowStyle,
    sheenStyle,
    onMove,
    onLeave,
  };
}
