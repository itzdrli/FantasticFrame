import { ref, watch, type Ref } from "vue";

/** Delay the busy indicator, never the operation or its completion. */
export function useDelayedFlag(active: Ref<boolean>, delay = 200) {
  const visible = ref(false);
  watch(
    active,
    (busy, _, onCleanup) => {
      visible.value = false;
      if (!busy) return;
      const timer = setTimeout(() => (visible.value = true), delay);
      onCleanup(() => clearTimeout(timer));
    },
    { immediate: true, flush: "sync" },
  );
  return visible;
}
