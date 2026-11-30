<script setup lang="ts">
import { NProgress } from "naive-ui";

defineProps<{ percent: number; label: string }>();
</script>

<template>
  <NProgress
    class="dither-progress"
    type="line"
    role="progressbar"
    :aria-label="label"
    :aria-valuenow="percent"
    aria-valuemin="0"
    aria-valuemax="100"
    :percentage="percent"
    :show-indicator="false"
    :height="4"
    :border-radius="0"
  />
</template>

<style scoped>
/* A solid fill with the last few pixels dissolving into the track. */
.dither-progress :deep(.n-progress-graph-line-fill) {
  mask-image:
    linear-gradient(to right, black calc(100% - 8px), transparent calc(100% - 8px)),
    repeating-conic-gradient(black 0 25%, transparent 0 50%);
  mask-size:
    100% 100%,
    4px 4px;
}
@media (prefers-reduced-motion: reduce) {
  .dither-progress :deep(.n-progress-graph-line-fill) {
    transition: none;
  }
}
</style>
