<script setup lang="ts">
import { NButton, NCard, NIcon, NModal, NTooltip, useMessage } from "naive-ui";
import { Download, ExternalLink, ShieldCheck } from "@lucide/vue";
import { usePhotoStore } from "~/composables/usePhotoStore";
import { useImageRender } from "~/composables/useImageRender";
import { prefetchAutoLogos, renderConfigFor } from "~/composables/useLogoLibrary";
import { useIsMobile, useSheetLayout } from "~/composables/useIsMobile";
import { useAutoLocation } from "~/composables/useAutoLocation";
import { clamp } from "~/utils/math";
import type { Photo, RenderPayload } from "~/types";

useHead({
  title: "FantasticFrame",
  meta: [{ name: "description", content: "FantasticFrame - elegant photo borders and layouts." }],
});

const photoStore = usePhotoStore();
// The welcome zone unmounts after the first decoded photo; the filmstrip keeps
// reporting the same import (including skips) until the entire batch finishes.
const importer = usePhotoImport();
const { t } = useI18n();
const { renderImage, saveImage, batchExport, error, batchProgress } = useImageRender();

const emptyStageRef = ref<HTMLElement>();
const welcomeBoxRef = ref<HTMLElement>();
const stagePointer = ref({ x: 0.5, y: 0.5, active: false });
const stageDragging = ref(false);
const uploaderDragging = ref(false);
const welcomeSafeRect = ref<{ x: number; y: number; w: number; h: number } | null>(null);

function updateStagePointer(clientX: number, clientY: number, active: boolean) {
  const el = emptyStageRef.value;
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return;
  stagePointer.value = {
    x: Math.min(1, Math.max(0, (clientX - r.left) / r.width)),
    y: Math.min(1, Math.max(0, (clientY - r.top) / r.height)),
    active,
  };
}

function onStagePointerMove(e: PointerEvent) {
  updateStagePointer(e.clientX, e.clientY, true);
}

function onStagePointerLeave() {
  stagePointer.value = { ...stagePointer.value, active: false };
}

function onStageDrag(e: DragEvent) {
  if (!e.dataTransfer?.types.includes("Files")) return;
  e.dataTransfer.dropEffect = importer.isImporting.value ? "none" : "copy";
  stageDragging.value = !importer.isImporting.value;
  updateStagePointer(e.clientX, e.clientY, true);
}

function onStageDragLeave(e: DragEvent) {
  if (!(e.relatedTarget instanceof Node && emptyStageRef.value?.contains(e.relatedTarget))) {
    stageDragging.value = false;
  }
}

function onStageDrop(e: DragEvent) {
  stageDragging.value = false;
  uploaderDragging.value = false;
  if (e.dataTransfer?.files.length) void importer.importFiles(e.dataTransfer.files);
}

function onUploaderDraggingChange(next: boolean) {
  uploaderDragging.value = next;
  if (!next) stageDragging.value = false;
}

function measureWelcomeSafeRect() {
  const stage = emptyStageRef.value;
  const box = welcomeBoxRef.value;
  if (!stage || !box) {
    welcomeSafeRect.value = null;
    return;
  }
  const sr = stage.getBoundingClientRect();
  const br = box.getBoundingClientRect();
  if (!sr.width || !sr.height) return;
  welcomeSafeRect.value = {
    x: (br.left - sr.left) / sr.width,
    y: (br.top - sr.top) / sr.height,
    w: br.width / sr.width,
    h: br.height / sr.height,
  };
}

let welcomeResizeObs: ResizeObserver | null = null;
watch(
  [emptyStageRef, welcomeBoxRef],
  ([stage, box]) => {
    welcomeResizeObs?.disconnect();
    welcomeResizeObs = null;
    if (!import.meta.client || !stage || !box) {
      welcomeSafeRect.value = null;
      return;
    }
    measureWelcomeSafeRect();
    welcomeResizeObs = new ResizeObserver(measureWelcomeSafeRect);
    welcomeResizeObs.observe(stage);
    welcomeResizeObs.observe(box);
  },
  { flush: "post" },
);
onScopeDispose(() => {
  welcomeResizeObs?.disconnect();
  welcomeResizeObs = null;
});

function onWindowKeydown(e: KeyboardEvent) {
  if (
    showPrivacyModal.value ||
    photoStore.count < 2 ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    (e.key !== "ArrowLeft" && e.key !== "ArrowRight")
  ) {
    return;
  }
  const target = e.target;
  if (
    target instanceof HTMLElement &&
    (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
      target.isContentEditable ||
      target.closest("[role='slider']"))
  ) {
    return;
  }
  const idx = photoStore.photos.findIndex((p) => p.id === photoStore.selectedId);
  if (idx === -1) return;
  const nextIdx = clamp(idx + (e.key === "ArrowRight" ? 1 : -1), 0, photoStore.photos.length - 1);
  if (nextIdx === idx) return;
  e.preventDefault();
  photoStore.selectPhoto(photoStore.photos[nextIdx]!.id);
}

onMounted(() => {
  window.addEventListener("keydown", onWindowKeydown);
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onWindowKeydown);
});

const isMobile = useIsMobile();
const isSheet = useSheetLayout();
/** Bottom sheet: starts collapsed so a freshly opened photo is fully visible */
const panelCollapsed = ref(true);

const message = useMessage();
useAutoLocation();
const showPrivacyModal = ref(false);

const isBatchExporting = ref(false);
const isSingleExporting = ref(false);
const exportFlashTick = ref(0);
const showExportWait = useDelayedFlag(isSingleExporting);
function exportPayload(photo: Photo): RenderPayload {
  return {
    photoBase64: photo.thumbUrl,
    templateConfig: renderConfigFor(photo),
    exifData: photo.exif,
    photoWidth: photo.width,
    photoHeight: photo.height,
    crop: photo.crop,
    photoTone: photo.tone,
  };
}
function renderInput({ photoBase64: _thumb, ...payload }: RenderPayload, photo: Blob) {
  return { ...payload, photo };
}
type Receipt = { filename: string; summary: string; samples: RenderPayload[]; partial: boolean };
const receipt = shallowRef<Receipt>();
function confirmDownload(value: Receipt) {
  clearConfirmation();
  receipt.value = value;
  confirmationTimer = setTimeout(clearConfirmation, value.partial ? 6000 : 3600);
}
function pauseConfirmation() {
  clearTimeout(confirmationTimer);
}
function resumeConfirmation() {
  if (!receipt.value) return;
  clearTimeout(confirmationTimer);
  confirmationTimer = setTimeout(clearConfirmation, 2200);
}
let confirmationTimer: ReturnType<typeof setTimeout>;
function clearConfirmation() {
  clearTimeout(confirmationTimer);
  receipt.value = undefined;
}
onScopeDispose(clearConfirmation);

// Export failures (single or batch) share the composable's error ref
watch(error, (msg) => {
  if (!msg) return;
  message.error(msg, { duration: 6000, closable: true });
  error.value = null;
});

// ── Single export ───────────────────────────────────────────────────────────
async function handleExport() {
  const photo = photoStore.selectedPhoto;
  if (!photo || exportButtonDisabled.value) return;
  clearConfirmation();
  isSingleExporting.value = true;
  try {
    await prefetchAutoLogos([photo]);
    const payload = exportPayload(photo);
    const res = await renderImage(renderInput(payload, photo.file));
    if (!res) return;
    const filename = saveImage(res.bytes, res.mimeType, photo.fileName);
    exportFlashTick.value++;
    confirmDownload({
      filename,
      summary: t("app.downloadStarted"),
      samples: [payload],
      partial: false,
    });
  } catch (err) {
    message.error(String(err));
  } finally {
    isSingleExporting.value = false;
  }
}

// ── Batch export ────────────────────────────────────────────────────────────
async function handleBatchExport() {
  if (batchExportDisabled.value) return;

  clearConfirmation();
  batchProgress.value = null;
  isBatchExporting.value = true;
  try {
    const photos = [...photoStore.photos];
    await prefetchAutoLogos(photos);
    const payloads = photos.map(exportPayload);
    const items = photos.map((photo, i) => ({
      input: renderInput(payloads[i]!, photo.file),
      originalFilename: photo.fileName,
    }));

    const result = await batchExport(items);
    if (result.success > 0) {
      exportFlashTick.value++;
      const partial = result.failed > 0;
      confirmDownload({
        filename: result.filename,
        summary: partial
          ? t("app.exportPartial", { ok: result.success, fail: result.failed })
          : t("app.exportOk", { n: result.success }),
        samples: result.sampleIndices.map((i) => payloads[i]!),
        partial,
      });
    }
  } catch (err) {
    message.error(String(err));
  } finally {
    isBatchExporting.value = false;
  }
}

// Batch progress percentage
const batchPercent = computed(() => {
  const p = batchProgress.value;
  if (!p || p.total === 0) return 0;
  return Math.round((p.current / p.total) * 100);
});

const exportButtonDisabled = computed(
  () => isSingleExporting.value || !photoStore.selectedPhoto || isBatchExporting.value,
);

const batchExportDisabled = computed(
  () => isSingleExporting.value || photoStore.photos.length === 0 || isBatchExporting.value,
);
</script>

<template>
  <div class="flex h-dvh w-full flex-col overflow-hidden bg-nord-0 text-nord-5">
    <header
      class="relative z-10 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-nord-3 bg-nord-1 px-3"
    >
      <AppLogo class="aspect-[414/80] h-8 w-auto shrink-0 text-nord-6" />

      <div class="flex shrink-0 items-center gap-1.5">
        <AppearanceMenu />
        <span class="hidden sm:flex">
          <NTooltip :delay="500">
            <template #trigger>
              <NButton
                tag="a"
                href="https://github.com/itzdrli/FantasticFrame"
                target="_blank"
                rel="noopener noreferrer"
                quaternary
                size="tiny"
                aria-label="GitHub"
              >
                <template #icon>
                  <NIcon>
                    <!-- Lucide dropped brand marks; this is GitHub's own -->
                    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path
                        d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 0-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.2 0-.3-.5-1.5.2-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.5.4.9 1.1.9 2.2v3.3c0 .3.1.7.8.6A12 12 0 0 0 12 .3"
                      />
                    </svg>
                  </NIcon>
                </template>
              </NButton>
            </template>
            GitHub
          </NTooltip>
        </span>

        <!-- Batch export: icon-only on phones, progress shown as a percentage -->
        <NButton
          size="tiny"
          :aria-busy="isBatchExporting"
          :disabled="batchExportDisabled"
          :aria-label="$t('app.exportAll', { n: photoStore.photos.length })"
          @click="handleBatchExport"
        >
          <template v-if="!isBatchExporting" #icon>
            <NIcon><Download /></NIcon>
          </template>
          <span v-if="isMobile && isBatchExporting" class="tabular-nums">{{ batchPercent }}%</span>
          <template v-else-if="!isMobile">
            {{
              isBatchExporting
                ? $t("app.exporting", { pct: batchPercent })
                : $t("app.exportAll", { n: photoStore.photos.length })
            }}
          </template>
        </NButton>

        <NButton
          type="primary"
          size="tiny"
          :aria-busy="isSingleExporting"
          :disabled="exportButtonDisabled"
          @click="handleExport"
        >
          {{ showExportWait ? $t("app.exportingSingle") : $t("app.export") }}
        </NButton>
      </div>
      <div class="pointer-events-none absolute inset-x-0 bottom-0 h-1">
        <DitherSweep v-if="showExportWait" loop class="bg-nord-8/15 text-nord-8" />
        <DitherProgress
          v-else-if="isBatchExporting && batchProgress"
          :percent="batchPercent"
          :label="$t('app.exporting', { pct: batchPercent })"
        />
      </div>
      <div
        class="pointer-events-none absolute inset-x-0 top-full"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <Transition name="receipt">
          <ExportReceipt
            v-if="receipt"
            v-bind="receipt"
            @pause="pauseConfirmation"
            @resume="resumeConfirmation"
            @dismiss="clearConfirmation"
          />
        </Transition>
      </div>
    </header>

    <div class="flex min-h-0 flex-1 flex-col docked:flex-row">
      <main class="flex min-h-0 min-w-0 flex-1 flex-col">
        <div class="relative min-h-0 flex-1 overflow-hidden">
          <!-- PreviewPanel is its own pan/zoom viewport: it fits the canvas to the
               measured size, so large photos never overflow -->
          <PreviewPanel
            v-if="photoStore.selectedPhoto"
            :export-flash-tick="exportFlashTick"
            class="absolute inset-0"
          />
          <div
            v-else
            ref="emptyStageRef"
            class="absolute inset-0 flex items-center justify-center overflow-hidden p-4"
            @pointermove="onStagePointerMove"
            @pointerleave="onStagePointerLeave"
            @dragover.prevent="onStageDrag"
            @dragleave="onStageDragLeave"
            @drop.prevent="onStageDrop"
          >
            <DitherStageCanvas
              :dragging="stageDragging || uploaderDragging"
              :pointer-x="stagePointer.x"
              :pointer-y="stagePointer.y"
              :pointer-active="stagePointer.active"
              :safe-rect="welcomeSafeRect"
            />
            <div ref="welcomeBoxRef" class="relative z-10 flex w-full max-w-md flex-col gap-3">
              <div class="flex flex-col gap-1">
                <h2 class="text-sm font-bold text-nord-6">{{ $t("app.emptyTitle") }}</h2>
                <p class="text-nord-4">{{ $t("app.emptyDesc") }}</p>
              </div>
              <PhotoUploader
                :importer="importer"
                :stage-dragging="stageDragging"
                @dragging-change="onUploaderDraggingChange"
              />
              <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <NButton text size="tiny" @click="showPrivacyModal = true">
                  <template #icon>
                    <NIcon><ShieldCheck /></NIcon>
                  </template>
                  {{ $t("app.privacyNotice") }}
                </NButton>
                <PoweredBy class="aspect-[544/43] h-3.5 w-auto text-nord-4" />
              </div>
            </div>
          </div>
        </div>

        <div
          v-if="photoStore.hasPhotos"
          class="flex h-20 shrink-0 items-center overflow-x-auto border-t border-nord-3 bg-nord-1 px-3 md:h-24"
        >
          <PhotoList :importer="importer" />
        </div>
      </main>

      <aside
        v-if="photoStore.hasPhotos"
        class="shrink-0 border-t border-nord-3 bg-nord-1 sheet:pb-[env(safe-area-inset-bottom)] docked:w-[360px] docked:border-t-0 docked:border-l docked:xl:w-[400px] docked:2xl:w-[440px]"
        :class="isSheet && !panelCollapsed ? 'h-[42dvh]' : ''"
      >
        <SettingsPanel v-model:collapsed="panelCollapsed" :mobile="isSheet" />
      </aside>
    </div>

    <NModal v-model:show="showPrivacyModal">
      <NCard
        :title="$t('app.privacyModal.title')"
        closable
        role="dialog"
        aria-modal="true"
        class="mx-4 max-w-lg"
        @close="showPrivacyModal = false"
      >
        <div class="flex flex-col gap-3 text-[14px] leading-relaxed text-nord-5">
          <p class="text-nord-4">{{ $t("app.privacyModal.p1") }}</p>
          <p>{{ $t("app.privacyModal.p2") }}</p>
          <p>{{ $t("app.privacyModal.p3") }}</p>
          <p>{{ $t("app.privacyModal.p4") }}</p>
        </div>
        <template #action>
          <div class="flex justify-end">
            <NButton
              tag="a"
              href="https://legal.itzdrli.cc"
              target="_blank"
              rel="noopener noreferrer"
              type="primary"
              size="small"
              icon-placement="right"
            >
              <template #icon>
                <NIcon><ExternalLink /></NIcon>
              </template>
              {{ $t("app.privacyModal.fullPolicy") }}
            </NButton>
          </div>
        </template>
      </NCard>
    </NModal>
  </div>
</template>
