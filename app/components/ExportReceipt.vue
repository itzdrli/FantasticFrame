<script setup lang="ts">
import { Check, TriangleAlert } from "@lucide/vue";
import { buildRenderTree } from "~~/shared/render";
import type { RenderPayload } from "~/types";

const props = defineProps<{
  filename: string;
  summary: string;
  partial: boolean;
  samples: RenderPayload[];
}>();
// Small DOM prints using the existing filmstrip JPEGs, never another WASM render.
const prints = computed(() =>
  props.samples.map((input) => {
    const scale = Math.min(1, 160 / Math.max(1, input.photoWidth ?? 1, input.photoHeight ?? 1));
    const tree = buildRenderTree(input, { scale });
    const fit = Math.min(56 / tree.width, 54 / tree.height);
    return { node: tree.nodeTree, width: tree.width * fit, height: tree.height * fit, fit };
  }),
);
</script>
<template>
  <div
    class="receipt pointer-events-none absolute top-full right-2 mt-2 flex max-w-[calc(100vw-1rem)] items-center gap-3 rounded-sm border border-nord-3 bg-nord-1 px-3 py-2 shadow-lg"
  >
    <div class="relative grid h-14 w-16 shrink-0 place-items-center" aria-hidden="true">
      <div
        v-for="(print, i) in prints"
        :key="i"
        class="print col-start-1 row-start-1 shadow-sm outline outline-nord-3"
        :style="{
          width: `${print.width}px`,
          height: `${print.height}px`,
          transform: `translate(${i * 3 - 2}px) rotate(${(i - prints.length + 1) * 7 - 2}deg)`,
        }"
      >
        <div class="origin-top-left" :style="{ transform: `scale(${print.fit})` }">
          <RenderNodeView :node="print.node" />
        </div>
      </div>
    </div>
    <div class="min-w-0">
      <p class="flex items-center gap-1.5 text-sm font-bold text-nord-6">
        <component
          :is="partial ? TriangleAlert : Check"
          aria-hidden="true"
          class="size-4 shrink-0"
          :class="partial ? 'text-nord-13' : 'text-nord-14'"
        />{{ summary }}
      </p>
      <p class="max-w-64 truncate text-xs text-nord-4">{{ filename }}</p>
    </div>
  </div>
</template>
<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .receipt-enter-active,
  .receipt-leave-active {
    transition:
      opacity 160ms ease-out,
      transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .receipt-enter-from,
  .receipt-leave-to {
    opacity: 0;
    transform: translateY(-8px);
  }
}
</style>
