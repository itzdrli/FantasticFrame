<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref, watch } from "vue";
import { usePhotoStore } from "~/composables/usePhotoStore";
import { usePreferences } from "~/composables/usePreferences";
import { useCaptionDecode } from "~/composables/useCaptionDecode";
import { usePaperTilt } from "~/composables/usePaperTilt";
import { EASE_OPTICAL, prefersReducedMotion } from "~/utils/motion";
import { buildRenderTree } from "~~/shared/render";

defineProps<{ exportFlashTick?: number }>();

const photoStore = usePhotoStore();
const { ambientStage, paperTilt, setPaperTilt } = usePreferences();

const photo = computed(() => photoStore.selectedPhoto);

const { templateConfig, canvasDims, photoLayout } = usePreviewLayout(photo);

const {
  viewportRef,
  viewZoom,
  viewDragging,
  previewScale,
  previewDims,
  viewPercent,
  canvasPositionStyle,
  resetView,
  zoomViewBy,
  onViewWheel,
  onViewPointerCapture,
  onViewPanStart,
  onViewPanMove,
  onViewPanEnd,
} = usePreviewViewport(
  computed(() => !!photo.value),
  canvasDims,
);

watch(() => photo.value?.id, resetView);

// The tree is built at on-screen size (never above full resolution); zooming
// the view past 100% scales the finished tree with CSS instead.
const treeScale = computed(() => Math.min(previewScale.value, 1));
const treeZoomRatio = computed(() => previewScale.value / Math.max(1e-6, treeScale.value));

const paperBox = ref<HTMLElement>();
const { morphing, stopMorph } = usePresetMorph(paperBox, viewportRef, photo, treeZoomRatio);
const { triggerDecode, stopDecode } = useCaptionDecode(paperBox);

const {
  isCover,
  cropScale,
  dragging,
  snappedX,
  snappedY,
  canPan,
  setFitMode,
  setZoom,
  resetCrop,
  onPanStart,
  onPanMove,
  onPanEnd,
  onWheel,
} = usePhotoCrop(photo, photoLayout, previewScale);

const tiltEnabled = computed(
  () =>
    paperTilt.value &&
    !dragging.value &&
    !viewDragging.value &&
    viewZoom.value <= 1.08 &&
    !morphing.value,
);
const {
  tiltActive,
  tiltStyle,
  shadowStyle,
  sheenStyle,
  onMove: onTiltMove,
  onLeave: onTiltLeave,
} = usePaperTilt(tiltEnabled);

const revealActive = ref(false);
let lastPhotoIndex = -1;
let lastSwitchAt = 0;
let advanceAnim: Animation | undefined;

function stopAdvance() {
  advanceAnim?.cancel();
  advanceAnim = undefined;
}
onScopeDispose(stopAdvance);

watch(
  () => photo.value?.templateId,
  () => {
    revealActive.value = false;
    stopDecode();
    stopAdvance();
  },
);

watch(
  () => photo.value?.id,
  async (id, oldId) => {
    stopAdvance();
    if (!id) {
      revealActive.value = false;
      stopDecode();
      lastPhotoIndex = -1;
      return;
    }

    const nextIdx = photoStore.photos.findIndex((p) => p.id === id);
    const prevIdx = lastPhotoIndex;
    lastPhotoIndex = nextIdx;

    const now = import.meta.client ? performance.now() : 0;
    const deltaMs = now - lastSwitchAt;
    lastSwitchAt = now;

    if (photoStore.consumePendingReveal(id)) {
      revealActive.value = !prefersReducedMotion();
      await nextTick();
      triggerDecode();
      return;
    }

    revealActive.value = false;
    stopDecode();

    if (oldId && id !== oldId && deltaMs >= 100 && import.meta.client && !prefersReducedMotion()) {
      const dir = prevIdx >= 0 && nextIdx >= 0 && nextIdx < prevIdx ? -1 : 1;
      await nextTick();
      if (photo.value?.id === id && paperBox.value) {
        advanceAnim = paperBox.value.animate(
          [
            { opacity: 0.72, transform: `translateX(${dir * 20}px) scale(0.985)` },
            { opacity: 1, transform: "translateX(0px) scale(1)" },
          ],
          { duration: 220, easing: EASE_OPTICAL },
        );
      }
    }
  },
  { immediate: true, flush: "post" },
);

const preview = computed(() => {
  const p = photo.value;
  const cfg = templateConfig.value;
  if (!p || !cfg || treeScale.value <= 0) return null;
  return buildRenderTree(
    {
      photoBase64: p.url,
      exifData: p.exif,
      templateConfig: cfg,
      photoWidth: p.width,
      photoHeight: p.height,
      crop: p.crop,
      photoTone: p.tone,
    },
    { scale: treeScale.value },
  );
});

const canvasStyle = computed(() => ({
  width: `${previewDims.value.w}px`,
  height: `${previewDims.value.h}px`,
}));

const treeStyle = computed(() => {
  const k = treeZoomRatio.value;
  return k > 1.0001 ? { transform: `scale(${k})`, transformOrigin: "0 0" } : {};
});

// Cover crop: the photo frame takes the drag/wheel/double-click gestures
const frameAttrs = computed(() =>
  isCover.value
    ? {
        class: dragging.value ? "cursor-grabbing" : canPan.value ? "cursor-grab" : "cursor-default",
        onPointerdown: onPanStart,
        onPointermove: onPanMove,
        onPointerup: onPanEnd,
        onPointercancel: onPanEnd,
        onWheel,
        onDblclick: (e: MouseEvent) => {
          e.stopPropagation();
          resetCrop();
        },
      }
    : undefined,
);
</script>

<template>
  <div
    ref="viewportRef"
    class="relative h-full w-full overflow-hidden select-none touch-none"
    :class="photo && templateConfig ? (viewDragging ? 'cursor-grabbing' : 'cursor-grab') : ''"
    @wheel="onViewWheel"
    @pointerdown.capture="onViewPointerCapture"
    @pointermove.capture="onViewPointerCapture"
    @pointerup.capture="onViewPointerCapture"
    @pointercancel.capture="onViewPointerCapture"
    @pointerdown="onViewPanStart"
    @pointermove="onViewPanMove"
    @pointerup="onViewPanEnd"
    @pointercancel="onViewPanEnd"
    @dblclick.self="resetView"
  >
    <!-- Ambient darkroom stage behind the print -->
    <AmbientStage
      v-if="photo"
      :palette="photo.palette"
      :tone="photo.tone"
      :enabled="ambientStage"
    />

    <!-- Empty State -->
    <div
      v-if="!photo || !templateConfig"
      class="relative flex h-full w-full items-center justify-center text-nord-4"
    >
      <div class="flex flex-col items-center justify-center gap-4 p-8 text-center">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="32"
          height="32"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="size-16 text-nord-4/60"
        >
          <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
          <circle cx="9" cy="9" r="2" />
          <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
        </svg>
        <p class="text-xl font-bold">{{ $t("preview.emptyTitle") }}</p>
      </div>
    </div>

    <template v-else>
      <!-- Canvas Wrapper (positioned by workspace pan/zoom) -->
      <div
        :style="canvasPositionStyle"
        @pointerdown.capture="
          stopMorph();
          stopAdvance();
        "
        @wheel.capture.passive="
          stopMorph();
          stopAdvance();
        "
        @pointermove="onTiltMove($event, paperBox)"
        @pointerleave="onTiltLeave"
      >
        <div
          ref="paperBox"
          :style="[canvasStyle, morphing ? {} : tiltStyle, shadowStyle]"
          class="relative"
          :class="{ 'shadow-[0_4px_28px_rgba(0,0,0,0.5)]': !tiltActive }"
        >
          <div v-if="preview" :style="treeStyle">
            <RenderNodeView
              :node="preview.nodeTree"
              :frame="preview.photoFrame"
              :caption="preview.caption"
              :date-stamp="preview.dateStamp"
              :frame-attrs="frameAttrs"
            >
              <template #frame-overlay>
                <DitherRevealCanvas
                  :src="photo.thumbUrl"
                  :active="revealActive"
                  @done="revealActive = false"
                />
                <CropGuidesOverlay :active="dragging" :snapped-x="snappedX" :snapped-y="snappedY" />
              </template>
            </RenderNodeView>
          </div>
          <!-- Specular matte-paper sheen + mechanical shutter flash, never exported -->
          <div
            aria-hidden="true"
            class="pointer-events-none absolute inset-0 mix-blend-soft-light"
            :style="sheenStyle"
          />
          <ShutterFlash :tick="exportFlashTick ?? 0" />
        </div>
      </div>

      <PreviewToolbar
        :is-cover="isCover"
        :crop-scale="cropScale"
        :view-percent="viewPercent"
        :paper-tilt="paperTilt"
        @set-fit-mode="setFitMode"
        @set-zoom="setZoom"
        @reset-crop="resetCrop"
        @zoom-view="zoomViewBy"
        @reset-view="resetView"
        @toggle-tilt="setPaperTilt(!paperTilt)"
      />
    </template>
  </div>
</template>
