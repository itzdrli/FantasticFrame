<script setup lang="ts">
import { computed, ref } from "vue";
import { NButton, NIcon } from "naive-ui";
import { Check, TriangleAlert, X } from "@lucide/vue";
import { buildRenderTree } from "~~/shared/render";
import type { RenderPayload } from "~/types";

const props = defineProps<{
  filename: string;
  summary: string;
  partial: boolean;
  samples: RenderPayload[];
}>();

const emit = defineEmits<{
  pause: [];
  resume: [];
  dismiss: [];
}>();

const hovered = ref(false);

// Small DOM prints using the existing filmstrip JPEGs, never another WASM render.
const prints = computed(() =>
  props.samples.map((input) => {
    const scale = Math.min(1, 160 / Math.max(1, input.photoWidth ?? 1, input.photoHeight ?? 1));
    const tree = buildRenderTree(input, { scale });
    const fit = Math.min(56 / tree.width, 54 / tree.height);
    return { node: tree.nodeTree, width: tree.width * fit, height: tree.height * fit, fit };
  }),
);

function printTransform(index: number): string {
  const count = prints.value.length;
  if (hovered.value && count > 1) {
    const mid = (count - 1) / 2;
    const offset = index - mid;
    return `translate(${offset * 18}px, ${Math.abs(offset) * 2 - 4}px) rotate(${offset * 12}deg) scale(1.06)`;
  }
  return `translate(${index * 3 - 2}px, 0px) rotate(${(index - count + 1) * 7 - 2}deg)`;
}

function onEnter() {
  hovered.value = true;
  emit("pause");
}

function onLeave() {
  hovered.value = false;
  emit("resume");
}
</script>

<template>
  <div
    class="receipt pointer-events-auto relative mt-2 mr-2 ml-auto flex w-fit max-w-[calc(100vw-1rem)] items-center gap-3 overflow-visible rounded-sm border border-nord-3 bg-nord-1/95 px-3 py-2 shadow-xl backdrop-blur-sm"
    @mouseenter="onEnter"
    @mouseleave="onLeave"
  >
    <span
      aria-hidden="true"
      class="receipt-glint pointer-events-none absolute inset-0 overflow-hidden rounded-sm"
    />

    <div
      class="relative grid h-14 shrink-0 place-items-center transition-[width] duration-300"
      :class="hovered && prints.length > 1 ? 'w-24' : 'w-16'"
      aria-hidden="true"
    >
      <div
        v-for="(print, i) in prints"
        :key="i"
        class="print col-start-1 row-start-1 shadow-sm outline outline-nord-3"
        :style="{
          width: `${print.width}px`,
          height: `${print.height}px`,
          transform: printTransform(i),
          zIndex: i + 1,
          transitionDelay: hovered ? '0ms' : `${i * 55}ms`,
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
        />
        {{ summary }}
      </p>
      <p class="max-w-56 truncate text-xs text-nord-4">{{ filename }}</p>
    </div>

    <NButton
      text
      size="tiny"
      class="shrink-0 self-start text-nord-4 hover:text-nord-6"
      :aria-label="$t('app.dismiss')"
      @click="emit('dismiss')"
    >
      <template #icon>
        <NIcon><X /></NIcon>
      </template>
    </NButton>
  </div>
</template>

<style scoped>
.print {
  transition:
    transform 320ms cubic-bezier(0.22, 1.28, 0.36, 1),
    box-shadow 220ms ease;
}
.receipt:hover .print {
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.38);
}
@media (prefers-reduced-motion: no-preference) {
  .receipt-glint::after {
    content: "";
    position: absolute;
    inset: -20% auto -20% -60%;
    width: 45%;
    transform: rotate(22deg);
    background: linear-gradient(to right, transparent, rgba(255, 255, 255, 0.16), transparent);
    animation: glint-sweep 560ms 120ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  @keyframes glint-sweep {
    from {
      transform: translateX(0) rotate(22deg);
    }
    to {
      transform: translateX(460%) rotate(22deg);
    }
  }

  .receipt-enter-active {
    transition:
      opacity 180ms ease-out,
      transform 420ms cubic-bezier(0.34, 1.48, 0.64, 1);
  }
  @supports (transition-timing-function: linear(0, 1)) {
    .receipt-enter-active {
      transition-timing-function:
        ease-out,
        linear(
          0,
          0.1278,
          0.3842,
          0.6417,
          0.8415,
          0.9694,
          1.0353,
          1.0576,
          1.0549,
          1.0412,
          1.0256,
          1.0126,
          1.0037,
          0.9988,
          0.9968,
          0.9966,
          1
        );
    }
  }
  .receipt-leave-active {
    transition:
      opacity 160ms ease-in,
      transform 190ms ease-in;
  }
  .receipt-enter-from {
    opacity: 0;
    transform: translateY(-26px) scale(0.92) rotate(-1.5deg);
  }
  .receipt-leave-to {
    opacity: 0;
    transform: translateY(-10px) scale(0.96);
  }
}
@media (prefers-reduced-motion: reduce) {
  .print {
    transition: none;
  }
}
</style>
