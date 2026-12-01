<script setup lang="ts">
import { computed, ref } from "vue";
import { NAlert, NButton, NIcon } from "naive-ui";
import { Aperture } from "@lucide/vue";
import type { usePhotoImport } from "~/composables/usePhotoImport";
import { PHOTO_ACCEPT } from "~/utils/photoImport";
import { clamp } from "~/utils/math";

const props = defineProps<{
  importer: ReturnType<typeof usePhotoImport>;
  stageDragging?: boolean;
}>();

const emit = defineEmits<{
  draggingChange: [dragging: boolean];
  pointer: [payload: { x: number; y: number; active: boolean }];
}>();

const {
  isImporting,
  showImportProgress,
  importProgress,
  importPercent,
  skippedFiles,
  importFiles,
} = props.importer;

const picker = ref<HTMLInputElement>();
const zone = ref<HTMLElement>();
const dragging = ref(false);
const hovering = ref(false);
const coord = ref({ x: 50, y: 50 });

const activeDrag = computed(() => dragging.value || !!props.stageDragging);

const coordLabel = computed(() => {
  if (!hovering.value && !activeDrag.value) return "000 · 000";
  const pad = (n: number) => String(clamp(Math.round(n), 0, 100)).padStart(3, "0");
  return `X ${pad(coord.value.x)} · Y ${pad(coord.value.y)}`;
});

function setDragging(next: boolean) {
  if (dragging.value === next) return;
  dragging.value = next;
  emit("draggingChange", next);
}

function onPointerMove(event: PointerEvent) {
  const el = zone.value;
  if (!el || isImporting.value) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const nx = clamp((event.clientX - rect.left) / rect.width, 0, 1);
  const ny = clamp((event.clientY - rect.top) / rect.height, 0, 1);
  hovering.value = true;
  coord.value = { x: nx * 100, y: ny * 100 };
  emit("pointer", { x: nx, y: ny, active: true });
}

function onPointerLeave() {
  hovering.value = false;
  emit("pointer", { x: 0.5, y: 0.5, active: false });
}

function onDrag(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.dataTransfer.dropEffect = isImporting.value ? "none" : "copy";
  setDragging(!isImporting.value);
}

function onLeave(event: DragEvent) {
  if (!(event.relatedTarget instanceof Node && zone.value?.contains(event.relatedTarget))) {
    setDragging(false);
  }
}

function onDrop(event: DragEvent) {
  setDragging(false);
  if (event.dataTransfer) void importFiles(event.dataTransfer.files);
}

function onPick(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.files) void importFiles(input.files);
  input.value = "";
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <div
      ref="zone"
      class="viewfinder relative overflow-hidden rounded-xs border border-nord-3/90 bg-nord-1/80 backdrop-blur-[3px] transition-colors duration-200"
      :class="{ 'is-dragging': activeDrag, 'is-hovering': hovering }"
      @pointermove="onPointerMove"
      @pointerleave="onPointerLeave"
      @dragover.prevent="onDrag"
      @dragleave="onLeave"
      @drop.prevent.stop="onDrop"
    >
      <!-- Four optical viewfinder corner reticles that snap inward on file drag -->
      <span aria-hidden="true" class="reticle reticle-tl" />
      <span aria-hidden="true" class="reticle reticle-tr" />
      <span aria-hidden="true" class="reticle reticle-bl" />
      <span aria-hidden="true" class="reticle reticle-br" />

      <!-- Center optical focus crosshair -->
      <span aria-hidden="true" class="crosshair" />

      <!-- Viewfinder telemetry strip -->
      <div
        aria-hidden="true"
        class="pointer-events-none flex items-center justify-between border-b border-nord-3/50 px-5 pt-2.5 pb-1.5 font-mono text-[10px] tracking-[0.14em]"
      >
        <span class="flex items-center gap-1.5" :class="activeDrag ? 'text-nord-8' : 'text-nord-4'">
          <span
            class="size-1.5 rounded-full transition-colors"
            :class="activeDrag ? 'bg-nord-8 shadow-[0_0_8px_var(--color-nord-8)]' : 'bg-nord-14'"
          />
          {{ activeDrag ? $t("uploader.viewfinderLock") : $t("uploader.viewfinderReady") }}
        </span>
        <span class="tabular-nums text-nord-4/70">{{ coordLabel }}</span>
      </div>

      <div
        v-if="showImportProgress"
        class="relative flex min-h-36 flex-col justify-center gap-3 p-5"
      >
        <p role="status" class="font-normal text-nord-6">
          {{
            $t("uploader.importing", {
              current: importProgress.current,
              total: importProgress.total,
            })
          }}
        </p>
        <DitherProgress
          :percent="importPercent"
          :label="$t('uploader.importing', importProgress)"
        />
      </div>
      <NButton
        v-else
        text
        block
        :disabled="isImporting"
        style="height: auto; justify-content: flex-start"
        :aria-label="$t('uploader.dragHint')"
        @click="picker?.click()"
      >
        <span class="relative flex flex-col items-start px-6 py-5 text-left whitespace-normal">
          <NIcon
            :size="24"
            class="mb-3 transition-transform duration-200"
            :class="activeDrag ? 'scale-110 text-nord-8' : 'text-nord-8'"
          >
            <Aperture />
          </NIcon>
          <span class="font-normal text-nord-6">{{ $t("uploader.dragHint") }}</span>
          <span class="mt-1 text-xs text-nord-4">{{ $t("uploader.supports") }}</span>
        </span>
      </NButton>
      <input
        ref="picker"
        type="file"
        class="hidden"
        multiple
        :accept="PHOTO_ACCEPT"
        @change="onPick"
      />
    </div>

    <NAlert v-if="skippedFiles.length" type="error" :bordered="false">
      {{
        skippedFiles.length > 1
          ? $t("uploader.skippedPlural", {
              n: skippedFiles.length,
              reason: skippedFiles[0]?.reason,
            })
          : $t("uploader.skipped", { n: skippedFiles.length, reason: skippedFiles[0]?.reason })
      }}
    </NAlert>
  </div>
</template>

<style scoped>
.viewfinder {
  min-height: 10.5rem;
}
.reticle {
  position: absolute;
  width: 9px;
  height: 9px;
  pointer-events: none;
  border-color: color-mix(in srgb, var(--color-nord-4) 45%, transparent);
  transition:
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
    border-color 180ms ease,
    filter 180ms ease;
}
.reticle-tl {
  top: 5px;
  left: 5px;
  border-top: 1.5px solid;
  border-left: 1.5px solid;
}
.reticle-tr {
  top: 5px;
  right: 5px;
  border-top: 1.5px solid;
  border-right: 1.5px solid;
}
.reticle-bl {
  bottom: 5px;
  left: 5px;
  border-bottom: 1.5px solid;
  border-left: 1.5px solid;
}
.reticle-br {
  bottom: 5px;
  right: 5px;
  border-bottom: 1.5px solid;
  border-right: 1.5px solid;
}
.crosshair {
  position: absolute;
  right: 14px;
  bottom: 14px;
  width: 11px;
  height: 11px;
  pointer-events: none;
  opacity: 0.28;
  transition:
    opacity 180ms ease,
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}
.crosshair::before,
.crosshair::after {
  content: "";
  position: absolute;
  background: var(--color-nord-4);
}
.crosshair::before {
  top: 5px;
  left: 0;
  width: 11px;
  height: 1px;
}
.crosshair::after {
  top: 0;
  left: 5px;
  width: 1px;
  height: 11px;
}
.viewfinder:is(:focus-within, .is-dragging) {
  border-color: var(--color-nord-8);
}
.viewfinder.is-dragging {
  box-shadow:
    inset 0 0 0 1px var(--color-nord-8),
    0 0 24px color-mix(in srgb, var(--color-nord-8) 18%, transparent);
}
.viewfinder.is-dragging .reticle {
  border-color: var(--color-nord-8);
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--color-nord-8) 70%, transparent));
}
.viewfinder.is-dragging .reticle-tl {
  transform: translate(5px, 5px);
}
.viewfinder.is-dragging .reticle-tr {
  transform: translate(-5px, 5px);
}
.viewfinder.is-dragging .reticle-bl {
  transform: translate(5px, -5px);
}
.viewfinder.is-dragging .reticle-br {
  transform: translate(-5px, -5px);
}
.viewfinder.is-dragging .crosshair {
  opacity: 0.9;
  transform: scale(1.25) rotate(90deg);
}
.viewfinder.is-dragging .crosshair::before,
.viewfinder.is-dragging .crosshair::after {
  background: var(--color-nord-8);
}
@media (hover: hover) {
  .viewfinder:hover:not(.is-dragging) {
    border-color: color-mix(in srgb, var(--color-nord-8) 55%, var(--color-nord-3));
  }
  .viewfinder:hover:not(.is-dragging) .reticle {
    border-color: color-mix(in srgb, var(--color-nord-8) 70%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .reticle,
  .crosshair {
    transition: none;
  }
}
</style>
