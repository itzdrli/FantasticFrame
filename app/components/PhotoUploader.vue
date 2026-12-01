<script setup lang="ts">
import { computed, ref } from "vue";
import { NAlert, NButton, NIcon } from "naive-ui";
import { Aperture } from "@lucide/vue";
import type { usePhotoImport } from "~/composables/usePhotoImport";
import { PHOTO_ACCEPT } from "~/utils/photoImport";

const props = defineProps<{
  importer: ReturnType<typeof usePhotoImport>;
  stageDragging?: boolean;
}>();

const emit = defineEmits<{
  draggingChange: [dragging: boolean];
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

const activeDrag = computed(() => dragging.value || !!props.stageDragging);

function setDragging(next: boolean) {
  if (dragging.value === next) return;
  dragging.value = next;
  emit("draggingChange", next);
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
      class="viewfinder relative overflow-hidden rounded-xs border border-nord-3/90 bg-nord-1/78 backdrop-blur-[4px] transition-colors duration-200"
      :class="{ 'is-dragging': activeDrag }"
      @dragover.prevent="onDrag"
      @dragleave="onLeave"
      @drop.prevent.stop="onDrop"
    >
      <!-- Four minimal corner framing brackets that snap inward on file drag -->
      <span aria-hidden="true" class="reticle reticle-tl" />
      <span aria-hidden="true" class="reticle reticle-tr" />
      <span aria-hidden="true" class="reticle reticle-bl" />
      <span aria-hidden="true" class="reticle reticle-br" />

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
        style="height: 100%; justify-content: flex-start"
        :aria-label="$t('uploader.dragHint')"
        @click="picker?.click()"
      >
        <span class="relative flex flex-col items-start px-6 py-5 text-left whitespace-normal">
          <NIcon
            :size="24"
            class="mb-3 text-nord-8 transition-transform duration-200"
            :class="{ 'scale-110': activeDrag }"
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
  display: grid;
  min-height: 10rem;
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
@media (hover: hover) {
  .viewfinder:hover:not(.is-dragging) {
    border-color: color-mix(in srgb, var(--color-nord-8) 55%, var(--color-nord-3));
  }
  .viewfinder:hover:not(.is-dragging) .reticle {
    border-color: color-mix(in srgb, var(--color-nord-8) 70%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .reticle {
    transition: none;
  }
}
</style>
