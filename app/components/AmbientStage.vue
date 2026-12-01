<script setup lang="ts">
import { computed } from "vue";
import { usePreferences } from "~/composables/usePreferences";
import { PALETTES } from "~/utils/themes";

const props = defineProps<{
  palette?: string[];
  tone?: string;
  enabled: boolean;
}>();

const { themeId } = usePreferences();
const isDarkTheme = computed(() => PALETTES[themeId.value].dark);

const colors = computed<[string, string, string]>(() => {
  const base = props.tone || "#4c566a";
  const p = props.palette;
  if (p && p.length >= 3) return [p[0]!, p[1]!, p[2]!];
  if (p && p.length === 2) return [p[0]!, p[1]!, base];
  if (p && p.length === 1) return [p[0]!, base, p[0]!];
  return [base, base, base];
});

const stageOpacity = computed(() => {
  if (!props.enabled) return 0;
  return isDarkTheme.value ? 0.24 : 0.14;
});

const washStyleA = computed(() => ({
  background: `radial-gradient(circle at 28% 24%, ${colors.value[0]} 0%, transparent 62%)`,
  opacity: stageOpacity.value,
}));

const washStyleB = computed(() => ({
  background: `radial-gradient(circle at 74% 34%, ${colors.value[1]} 0%, transparent 60%)`,
  opacity: stageOpacity.value * 0.9,
}));

const washStyleC = computed(() => ({
  background: `radial-gradient(circle at 48% 78%, ${colors.value[2]} 0%, transparent 64%)`,
  opacity: stageOpacity.value * 0.85,
}));
</script>

<template>
  <div aria-hidden="true" class="pointer-events-none absolute inset-0 overflow-hidden">
    <div class="wash wash-a absolute -inset-[12%]" :style="washStyleA" />
    <div class="wash wash-b absolute -inset-[12%]" :style="washStyleB" />
    <div class="wash wash-c absolute -inset-[12%]" :style="washStyleC" />
    <div
      class="film-grain absolute inset-0 transition-opacity duration-500"
      :style="{ opacity: enabled ? 0.035 : 0 }"
    />
  </div>
</template>

<style scoped>
.wash {
  transition:
    background 650ms ease,
    opacity 500ms ease;
  will-change: transform;
}
.film-grain {
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E");
  mix-blend-mode: overlay;
}
@media (prefers-reduced-motion: no-preference) {
  .wash-a {
    animation: drift-a 19s ease-in-out infinite alternate;
  }
  .wash-b {
    animation: drift-b 23s ease-in-out infinite alternate;
  }
  .wash-c {
    animation: drift-c 21s ease-in-out infinite alternate;
  }
  @keyframes drift-a {
    from {
      transform: translate3d(-2%, -1%, 0) scale(1);
    }
    to {
      transform: translate3d(3%, 2%, 0) scale(1.06);
    }
  }
  @keyframes drift-b {
    from {
      transform: translate3d(2%, -2%, 0) scale(1.04);
    }
    to {
      transform: translate3d(-3%, 2%, 0) scale(0.98);
    }
  }
  @keyframes drift-c {
    from {
      transform: translate3d(-1%, 2%, 0) scale(0.98);
    }
    to {
      transform: translate3d(2%, -2%, 0) scale(1.05);
    }
  }
}
</style>
