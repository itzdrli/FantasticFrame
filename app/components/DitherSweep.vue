<script setup lang="ts">
defineProps<{ vertical?: boolean; loop?: boolean }>();
</script>

<template>
  <span aria-hidden="true" class="sweep" :class="{ vertical, loop }" />
</template>

<style scoped>
.sweep {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  border-radius: inherit;
}
@media (prefers-reduced-motion: no-preference) {
  .sweep::after {
    content: "";
    position: absolute;
    inset: 0 auto 0 0;
    width: 25%;
    background: radial-gradient(circle, currentColor 1px, transparent 1.3px) 0 0 / 4px 4px;
    mask-image: linear-gradient(to right, transparent, black 70%, transparent);
    opacity: 0.55;
    animation: across 400ms ease-out both;
  }
  .vertical::after {
    inset: 0 0 auto;
    width: auto;
    height: 16%;
    mask-image: linear-gradient(to bottom, transparent, black 70%, transparent);
    animation-name: down;
  }
  .loop::after {
    animation-duration: 900ms;
    animation-iteration-count: infinite;
  }
  @keyframes across {
    from {
      transform: translateX(-100%);
    }
    to {
      transform: translateX(400%);
    }
  }
  @keyframes down {
    from {
      transform: translateY(-100%);
    }
    to {
      transform: translateY(625%);
    }
  }
}
</style>
