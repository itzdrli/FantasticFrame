<script setup lang="ts">
import { NAlert, NButton, NIcon } from "naive-ui";
import { Aperture } from "@lucide/vue";
import type { usePhotoImport } from "~/composables/usePhotoImport";
import { PHOTO_ACCEPT } from "~/utils/photoImport";

const props = defineProps<{ importer: ReturnType<typeof usePhotoImport> }>();
const { isImporting, importProgress, importPercent, skippedFiles, importFiles } = props.importer;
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
  lightAt(event);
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
      class="dither-zone relative overflow-hidden border border-dashed border-nord-3 bg-nord-1"
      :class="{ 'is-dragging': dragging }"
      @pointermove="lightAt"
      @dragover.prevent="onDrag"
      @dragleave="onLeave"
      @drop.prevent="onDrop"
    >
      <span class="dither-field" aria-hidden="true" />
      <div v-if="isImporting" class="relative flex min-h-40 flex-col justify-center gap-3 p-5">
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
        style="height: auto"
        :aria-label="$t('uploader.dragHint')"
        @click="picker?.click()"
      >
        <span
          class="flex min-h-40 flex-col items-center justify-center gap-2 px-3 text-center whitespace-normal"
        >
          <NIcon :size="28" class="text-nord-8"><Aperture /></NIcon>
          <span class="font-normal text-nord-6">{{ $t("uploader.dragHint") }}</span>
          <span class="text-[13px] text-nord-4">{{ $t("uploader.supports") }}</span>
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
.dither-field,
.dither-field::after {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(circle, currentColor 1px, transparent 1.3px) 0 0 / 5px 5px;
}
.dither-field {
  color: color-mix(in srgb, var(--color-nord-4) 18%, transparent);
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
.dither-zone:is(:focus-within, .is-dragging) .dither-field::after {
  opacity: 1;
}
@media (hover: hover) {
  .dither-zone:hover .dither-field::after {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dither-field::after {
    mask-image: radial-gradient(ellipse at center, black, transparent 75%);
  }
}
</style>
