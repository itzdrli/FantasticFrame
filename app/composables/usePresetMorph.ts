import type { Photo } from "~/types";

export function usePresetMorph(
  paper: Ref<HTMLElement | undefined>,
  viewport: Ref<HTMLElement | null>,
  photo: Ref<Photo | undefined | null>,
) {
  const morphing = ref(false);
  let timer: ReturnType<typeof setTimeout>;
  let outgoing: HTMLElement | undefined;
  let entry: Animation | undefined;
  function stopMorph() {
    clearTimeout(timer);
    morphing.value = false;
    outgoing?.remove();
    outgoing = undefined;
    entry?.cancel();
    entry = undefined;
  }
  onScopeDispose(stopMorph);
  watch(
    [() => photo.value?.id, () => photo.value?.templateId],
    async ([id, preset], [oldId, oldPreset], onCleanup) => {
      stopMorph();
      const view = viewport.value;
      if (
        !view ||
        !paper.value ||
        id !== oldId ||
        preset === oldPreset ||
        !window.matchMedia("(prefers-reduced-motion: no-preference)").matches
      )
        return;
      // The outgoing caption is the only copied layer: never crossfade two photos.
      const old = paper.value.querySelector<HTMLElement>("[data-caption]");
      if (old && old.offsetWidth) {
        const rect = old.getBoundingClientRect();
        const parent = view.getBoundingClientRect();
        outgoing = old.cloneNode(true) as HTMLElement;
        outgoing.setAttribute("aria-hidden", "true");
        Object.assign(outgoing.style, {
          position: "absolute",
          pointerEvents: "none",
          left: `${rect.left - parent.left}px`,
          top: `${rect.top - parent.top}px`,
          width: `${old.offsetWidth}px`,
          height: `${old.offsetHeight}px`,
          transformOrigin: "top left",
          transform: `scale(${rect.width / old.offsetWidth})`,
        });
        view.appendChild(outgoing);
        outgoing.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 105, fill: "forwards" });
      }
      morphing.value = true;
      let active = true;
      onCleanup(() => {
        active = false;
        stopMorph();
      });
      await nextTick();
      if (!active || !morphing.value) return;
      entry = paper.value
        ?.querySelector("[data-caption]")
        ?.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 155,
          delay: 85,
          fill: "backwards",
        });
      timer = setTimeout(stopMorph, 280);
    },
  );
  return { morphing, stopMorph };
}
