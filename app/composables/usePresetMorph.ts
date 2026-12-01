import { nextTick, onScopeDispose, ref, watch, type ComputedRef, type Ref } from "vue";
import { EASE_OPTICAL, prefersReducedMotion, springSnappy } from "~/utils/motion";
import type { Photo } from "~/types";

const MORPH_DURATION_MS = 360;

/**
 * True nested FLIP spring transition across template presets: keeps the photo
 * frame continuous across structural DOM changes (e.g. solid -> frosted blur),
 * fades the outgoing caption cleanly, and ignites retro date stamps.
 */
export function usePresetMorph(
  paperBox: Ref<HTMLElement | undefined>,
  viewport: Ref<HTMLElement | null>,
  photo: Ref<Photo | undefined | null>,
  treeZoomRatio: ComputedRef<number>,
) {
  const morphing = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let outgoing: HTMLElement | undefined;
  const animations: Animation[] = [];

  function track(anim: Animation | undefined) {
    if (anim) animations.push(anim);
  }

  function stopMorph() {
    clearTimeout(timer);
    timer = undefined;
    morphing.value = false;
    for (const anim of animations) {
      anim.cancel();
    }
    animations.length = 0;
    outgoing?.remove();
    outgoing = undefined;
  }

  onScopeDispose(stopMorph);

  watch(
    [() => photo.value?.id, () => photo.value?.templateId],
    async ([id, preset], [oldId, oldPreset], onCleanup) => {
      stopMorph();
      const view = viewport.value;
      const box = paperBox.value;
      if (!view || !box || !id || id !== oldId || preset === oldPreset || prefersReducedMotion()) {
        return;
      }

      // FIRST: measure paper outer box and photo clipping frame before DOM updates
      const p0 = box.getBoundingClientRect();
      const oldFrame = box.querySelector<HTMLElement>("[data-photo-frame]");
      const f0 = oldFrame?.getBoundingClientRect();
      const rF0 = oldFrame ? getComputedStyle(oldFrame).borderRadius : "0px";

      const oldCaption = box.querySelector<HTMLElement>("[data-caption]");
      if (oldCaption && oldCaption.offsetWidth > 0) {
        const rect = oldCaption.getBoundingClientRect();
        const parent = view.getBoundingClientRect();
        const scale = rect.width / oldCaption.offsetWidth;
        outgoing = oldCaption.cloneNode(true) as HTMLElement;
        outgoing.setAttribute("aria-hidden", "true");
        Object.assign(outgoing.style, {
          position: "absolute",
          pointerEvents: "none",
          left: `${rect.left - parent.left}px`,
          top: `${rect.top - parent.top}px`,
          width: `${oldCaption.offsetWidth}px`,
          height: `${oldCaption.offsetHeight}px`,
          transformOrigin: "top left",
          transform: `scale(${scale})`,
        });
        view.appendChild(outgoing);
        track(
          outgoing.animate(
            [
              { opacity: 1, transform: `scale(${scale}) translateY(0px)` },
              { opacity: 0, transform: `scale(${scale}) translateY(-6px)` },
            ],
            { duration: 135, easing: EASE_OPTICAL, fill: "forwards" },
          ),
        );
      }

      morphing.value = true;
      let active = true;
      onCleanup(() => {
        active = false;
        stopMorph();
      });

      await nextTick();
      if (!active || !morphing.value || !paperBox.value) return;

      // LAST: measure updated paper & photo frame geometry
      const nextBox = paperBox.value;
      const p1 = nextBox.getBoundingClientRect();
      const newFrame = nextBox.querySelector<HTMLElement>("[data-photo-frame]");
      const f1 = newFrame?.getBoundingClientRect();
      const rF1 = newFrame ? getComputedStyle(newFrame).borderRadius : "0px";

      const easing = springSnappy();

      // INVERT + PLAY outer paper frame
      if (p0.width > 0 && p0.height > 0 && p1.width > 0 && p1.height > 0) {
        const sxP = p0.width / p1.width;
        const syP = p0.height / p1.height;
        const dxP = p0.left - p1.left;
        const dyP = p0.top - p1.top;

        const prevOrigin = nextBox.style.transformOrigin;
        nextBox.style.transformOrigin = "0 0";
        const paperAnim = nextBox.animate(
          [
            { transform: `translate(${dxP}px, ${dyP}px) scale(${sxP}, ${syP})` },
            { transform: "translate(0px, 0px) scale(1, 1)" },
          ],
          { duration: MORPH_DURATION_MS, easing },
        );
        paperAnim.finished
          .then(() => {
            if (paperBox.value === nextBox) nextBox.style.transformOrigin = prevOrigin;
          })
          .catch(() => {});
        track(paperAnim);

        // Nested photo frame FLIP compensated for both outer paper transform and tree zoom ratio
        if (
          newFrame &&
          f0 &&
          f1 &&
          f0.width > 0 &&
          f0.height > 0 &&
          f1.width > 0 &&
          f1.height > 0
        ) {
          const fx1 = f1.left - p1.left;
          const fy1 = f1.top - p1.top;
          const predLeft = p0.left + sxP * fx1;
          const predTop = p0.top + syP * fy1;
          const predW = sxP * f1.width;
          const predH = syP * f1.height;
          const k = Math.max(1, treeZoomRatio.value || 1);

          const dxF = (f0.left - predLeft) / (sxP * k);
          const dyF = (f0.top - predTop) / (syP * k);
          const sxF = f0.width / predW;
          const syF = f0.height / predH;

          const prevFrameOrigin = newFrame.style.transformOrigin;
          newFrame.style.transformOrigin = "0 0";
          const frameAnim = newFrame.animate(
            [
              {
                transform: `translate(${dxF}px, ${dyF}px) scale(${sxF}, ${syF})`,
                borderRadius: rF0,
              },
              {
                transform: "translate(0px, 0px) scale(1, 1)",
                borderRadius: rF1,
              },
            ],
            { duration: MORPH_DURATION_MS, easing },
          );
          frameAnim.finished
            .then(() => {
              newFrame.style.transformOrigin = prevFrameOrigin;
            })
            .catch(() => {});
          track(frameAnim);
        }
      }

      // Staggered incoming caption settle
      const newCaption = nextBox.querySelector<HTMLElement>("[data-caption]");
      if (newCaption) {
        const targets =
          newCaption.children.length > 0
            ? (Array.from(newCaption.children) as HTMLElement[])
            : [newCaption];
        targets.forEach((child, index) => {
          track(
            child.animate(
              [
                { opacity: 0, transform: "translateY(8px)" },
                { opacity: 1, transform: "translateY(0px)" },
              ],
              {
                duration: 240,
                delay: 65 + Math.min(index, 4) * 35,
                easing: EASE_OPTICAL,
                fill: "backwards",
              },
            ),
          );
        });
      }

      // Retro seven-segment LCD ignition pulse when entering a date-stamp preset
      const stampEl = nextBox.querySelector<HTMLElement>("[data-date-stamp]");
      if (stampEl) {
        track(
          stampEl.animate(
            [
              { opacity: 0, filter: "brightness(2.4) blur(1.5px)" },
              { opacity: 1, filter: "brightness(1.55) blur(0.4px)", offset: 0.45 },
              { opacity: 0.9, filter: "brightness(1) blur(0px)" },
            ],
            { duration: 340, delay: 75, easing: EASE_OPTICAL, fill: "backwards" },
          ),
        );
      }

      timer = setTimeout(stopMorph, MORPH_DURATION_MS + 30);
    },
  );

  return { morphing, stopMorph };
}
