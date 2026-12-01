<script setup lang="ts">
import { NAlert, NButton, NIcon } from "naive-ui";
import { Aperture } from "@lucide/vue";
import type { usePhotoImport } from "~/composables/usePhotoImport";
import { PHOTO_ACCEPT } from "~/utils/photoImport";

const props = defineProps<{ importer: ReturnType<typeof usePhotoImport> }>();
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

function lightAt(event: MouseEvent) {
  const el = zone.value;
  if (!el || isImporting.value) return;
  const rect = el.getBoundingClientRect();
  el.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
  el.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
}

function onDrag(event: DragEvent) {
  if (!event.dataTransfer?.types.includes("Files")) return;
  event.dataTransfer.dropEffect = isImporting.value ? "none" : "copy";
  dragging.value = !isImporting.value;
}

function onLeave(event: DragEvent) {
  if (!(event.relatedTarget instanceof Node && zone.value?.contains(event.relatedTarget))) {
    dragging.value = false;
  }
}

function onDrop(event: DragEvent) {
  dragging.value = false;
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
      class="dither-zone relative overflow-hidden rounded-xs border border-nord-3 bg-nord-1"
      :class="{ 'is-dragging': dragging }"
      @pointermove="lightAt"
      @dragover.prevent="onDrag"
      @dragleave="onLeave"
      @drop.prevent="onDrop"
    >
      <span class="dither-field" aria-hidden="true" />
      <div
        v-if="showImportProgress"
        class="relative flex min-h-40 flex-col justify-center gap-3 p-5"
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
        <span class="flex flex-col items-start px-6 py-5 text-left whitespace-normal">
          <NIcon :size="24" class="mb-3 text-nord-8"><Aperture /></NIcon>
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
.dither-zone {
  display: grid;
  min-height: 10rem;
}
.dither-field,
.dither-field::after {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(circle, currentColor 0.9px, transparent 1.2px) 0 0 / 7px 7px;
}
.dither-field {
  color: color-mix(in srgb, var(--color-nord-4) 30%, transparent);
  mask-image: radial-gradient(ellipse 44% 115% at 100% 85%, black, transparent);
}
.dither-field::after {
  content: "";
  color: var(--color-nord-8);
  mask-image: radial-gradient(
    circle 95px at var(--spot-x, 50%) var(--spot-y, 50%),
    black,
    transparent
  );
  opacity: 0;
}
.dither-zone:is(:focus-within, .is-dragging) {
  border-color: var(--color-nord-8);
}
.dither-zone.is-dragging {
  border-style: solid;
  box-shadow: inset 0 0 0 1px var(--color-nord-8);
}
@media (hover: hover) {
  .dither-zone:hover:not(.is-dragging) {
    border-color: color-mix(in srgb, var(--color-nord-8) 55%, var(--color-nord-3));
  }
  .dither-zone:hover:not(.is-dragging) .dither-field::after {
    opacity: 0.45;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dither-field::after {
    display: none;
  }
}
</style>
