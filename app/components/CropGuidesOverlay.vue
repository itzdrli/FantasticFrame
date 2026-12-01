<script setup lang="ts">
defineProps<{
  active: boolean;
  snappedX: boolean;
  snappedY: boolean;
}>();
</script>

<template>
  <div
    aria-hidden="true"
    class="pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-150"
    :class="active ? 'opacity-100' : 'opacity-0'"
  >
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="size-full">
      <!-- Dark hairline backing for contrast on bright skies -->
      <g stroke="rgba(0, 0, 0, 0.32)" stroke-width="2" vector-effect="non-scaling-stroke">
        <line x1="33.333" y1="0" x2="33.333" y2="100" />
        <line x1="66.667" y1="0" x2="66.667" y2="100" />
        <line x1="0" y1="33.333" x2="100" y2="33.333" />
        <line x1="0" y1="66.667" x2="100" y2="66.667" />
      </g>
      <!-- Rule-of-thirds optical grid -->
      <g stroke="rgba(255, 255, 255, 0.48)" stroke-width="1" vector-effect="non-scaling-stroke">
        <line x1="33.333" y1="0" x2="33.333" y2="100" />
        <line x1="66.667" y1="0" x2="66.667" y2="100" />
        <line x1="0" y1="33.333" x2="100" y2="33.333" />
        <line x1="0" y1="66.667" x2="100" y2="66.667" />
      </g>
      <!-- Magnetic center snap axes -->
      <line
        v-if="snappedX"
        x1="50"
        y1="0"
        x2="50"
        y2="100"
        class="snap-axis"
        vector-effect="non-scaling-stroke"
      />
      <line
        v-if="snappedY"
        x1="0"
        y1="50"
        x2="100"
        y2="50"
        class="snap-axis"
        vector-effect="non-scaling-stroke"
      />
    </svg>
  </div>
</template>

<style scoped>
.snap-axis {
  stroke: var(--color-nord-8);
  stroke-width: 1.5;
  filter: drop-shadow(0 0 4px var(--color-nord-8));
  animation: snap-pulse 260ms ease-out;
}
@keyframes snap-pulse {
  from {
    opacity: 0.4;
    stroke-width: 3;
  }
  to {
    opacity: 1;
    stroke-width: 1.5;
  }
}
@media (prefers-reduced-motion: reduce) {
  .snap-axis {
    animation: none;
  }
}
</style>
