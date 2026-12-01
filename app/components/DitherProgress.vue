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
/* Keep a faint continuous fill under the dots so short progress steps read. */
.dither-progress :deep(.n-progress-graph-line-fill) {
  mask-image: radial-gradient(circle, black 1px, rgb(0 0 0 / 25%) 1.4px);
  mask-size: 4px 4px;
}
@media (prefers-reduced-motion: reduce) {
  .dither-progress :deep(.n-progress-graph-line-fill) {
    transition: none;
  }
}
</style>
