<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import { EASE_OPTICAL, prefersReducedMotion } from "~/utils/motion";

const props = defineProps<{ tick: number }>();

const bloomRef = ref<HTMLElement>();
const vignetteRef = ref<HTMLElement>();
const bracketsRef = ref<HTMLElement>();

const running: Animation[] = [];

function stopAll() {
  for (const a of running) a.cancel();
  running.length = 0;
}

onBeforeUnmount(stopAll);

watch(
  () => props.tick,
  (val) => {
    if (!val || !import.meta.client || prefersReducedMotion()) return;
    stopAll();

    if (bloomRef.value) {
      running.push(
        bloomRef.value.animate([{ opacity: 0 }, { opacity: 0.34, offset: 0.2 }, { opacity: 0 }], {
          duration: 185,
          easing: EASE_OPTICAL,
        }),
      );
    }
    if (vignetteRef.value) {
      running.push(
        vignetteRef.value.animate(
          [
            { opacity: 0, boxShadow: "inset 0 0 0 0 rgba(0,0,0,0)" },
            { opacity: 1, boxShadow: "inset 0 0 38px 10px rgba(0,0,0,0.45)", offset: 0.25 },
            { opacity: 0, boxShadow: "inset 0 0 0 0 rgba(0,0,0,0)" },
          ],
          { duration: 195, easing: EASE_OPTICAL },
        ),
      );
    }
    if (bracketsRef.value) {
      running.push(
        bracketsRef.value.animate(
          [
            { opacity: 0, transform: "scale(1.04)" },
            { opacity: 0.92, transform: "scale(0.985)", offset: 0.22 },
            { opacity: 0, transform: "scale(1)" },
          ],
          { duration: 210, easing: EASE_OPTICAL },
        ),
      );
    }
  },
);
</script>

<template>
  <div aria-hidden="true" class="pointer-events-none absolute inset-0 z-10 overflow-hidden">
    <div ref="bloomRef" class="absolute inset-0 bg-white opacity-0" />
    <div ref="vignetteRef" class="absolute inset-0 opacity-0" />
    <div ref="bracketsRef" class="absolute inset-2 opacity-0">
      <span class="bracket top-0 left-0 border-t-2 border-l-2" />
      <span class="bracket top-0 right-0 border-t-2 border-r-2" />
      <span class="bracket bottom-0 left-0 border-b-2 border-l-2" />
      <span class="bracket bottom-0 right-0 border-b-2 border-r-2" />
    </div>
  </div>
</template>

<style scoped>
.bracket {
  position: absolute;
  width: 16px;
  height: 16px;
  border-color: var(--color-nord-8);
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--color-nord-8) 75%, transparent));
}
</style>
