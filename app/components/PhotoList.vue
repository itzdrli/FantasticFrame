<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { NButton, NIcon, NTag, NTooltip } from "naive-ui";
import { Plus, X } from "@lucide/vue";
import { usePhotoStore } from "~/composables/usePhotoStore";
import type { usePhotoImport } from "~/composables/usePhotoImport";
import { PHOTO_ACCEPT } from "~/utils/photoImport";
import { prefersReducedMotion, springSnappy } from "~/utils/motion";

const photoStore = usePhotoStore();
const props = defineProps<{ importer: ReturnType<typeof usePhotoImport> }>();
const {
  isImporting,
  showImportProgress,
  importProgress,
  importPercent,
  skippedFiles,
  importFiles,
} = props.importer;

const fileInput = ref<HTMLInputElement | null>(null);
const stripRef = ref<HTMLElement | null>(null);
const itemEls = new Map<string, HTMLElement>();

const indicator = ref({ left: 0, top: 0, width: 0, height: 0, visible: false });
const indicatorAnimate = ref(false);

function setItemRef(id: string, el: HTMLElement | null) {
  if (el) itemEls.set(id, el);
  else itemEls.delete(id);
}

function measureIndicator(scrollIntoView = false) {
  const id = photoStore.selectedId;
  const el = id ? itemEls.get(id) : undefined;
  if (!el || !el.offsetWidth) {
    indicator.value.visible = false;
    indicatorAnimate.value = false;
    return;
  }
  const wasVisible = indicator.value.visible;
  indicator.value = {
    left: el.offsetLeft,
    top: el.offsetTop,
    width: el.offsetWidth,
    height: el.offsetHeight,
    visible: true,
  };
  if (scrollIntoView) {
    el.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "nearest",
      inline: "nearest",
    });
  }
  if (!wasVisible) {
    indicatorAnimate.value = false;
    requestAnimationFrame(() => {
      if (indicator.value.visible) indicatorAnimate.value = true;
    });
  }
}

const indicatorStyle = computed(() => {
  const spring = springSnappy();
  return {
    width: `${indicator.value.width}px`,
    height: `${indicator.value.height}px`,
    transform: `translate3d(${indicator.value.left}px, ${indicator.value.top}px, 0)`,
    transition: indicatorAnimate.value
      ? `transform 280ms ${spring}, width 280ms ${spring}, height 280ms ${spring}`
      : "none",
  };
});

let resizeObs: ResizeObserver | null = null;
onMounted(() => {
  void nextTick(() => measureIndicator(false));
  if (stripRef.value) {
    resizeObs = new ResizeObserver(() => measureIndicator(false));
    resizeObs.observe(stripRef.value);
  }
});
onBeforeUnmount(() => {
  resizeObs?.disconnect();
  resizeObs = null;
});

watch(
  [() => photoStore.selectedId, () => photoStore.photos.length],
  async ([id], [oldId]) => {
    await nextTick();
    measureIndicator(id !== oldId);
  },
  { flush: "post" },
);

function onFileChange(e: Event) {
  const target = e.target as HTMLInputElement;
  if (target.files) {
    void importFiles(target.files);
    target.value = "";
  }
}
</script>

<template>
  <div class="flex h-full w-full items-center gap-2">
    <NTooltip :delay="500">
      <template #trigger>
        <button
          type="button"
          class="flex size-14 shrink-0 flex-col items-center justify-center gap-0.5 border border-dashed border-nord-3 text-nord-4 outline-none transition-colors hover:border-nord-8 hover:text-nord-6 focus-visible:border-nord-8 disabled:cursor-wait md:size-[4.5rem]"
          :disabled="isImporting"
          :aria-label="
            isImporting ? $t('uploader.importing', importProgress) : $t('photoList.addPhoto')
          "
          @click="fileInput?.click()"
        >
          <template v-if="showImportProgress">
            <span class="text-[12px] tabular-nums"
              >{{ importProgress.current }}/{{ importProgress.total }}</span
            >
            <span class="w-3/4"
              ><DitherProgress
                :percent="importPercent"
                :label="$t('uploader.importing', importProgress)"
            /></span>
          </template>
          <template v-else>
            <NIcon :size="20"><Plus /></NIcon>
            <span class="text-[12px]">{{ $t("photoList.add") }}</span>
          </template>
        </button>
      </template>
      {{ $t("photoList.addPhoto") }}
    </NTooltip>

    <NTag
      v-if="photoStore.hasPhotos && skippedFiles.length"
      type="error"
      size="small"
      :bordered="false"
      class="shrink-0"
      :title="skippedFiles.map((f) => f.name).join('\n')"
    >
      {{ $t("photoList.skipped", { n: skippedFiles.length }) }}
    </NTag>

    <div ref="stripRef" class="relative flex min-w-0 flex-1 items-center overflow-x-auto py-1.5">
      <TransitionGroup name="film-item" tag="div" class="flex shrink-0 gap-1.5">
        <div
          v-for="(photo, index) in photoStore.photos"
          :key="photo.id"
          :ref="(el) => setItemRef(photo.id, el as HTMLElement | null)"
          class="group relative size-14 shrink-0 cursor-pointer overflow-hidden border bg-nord-0 transition-[transform,border-color] duration-150 hover:-translate-y-0.5 hover:scale-[1.03] motion-reduce:transition-none motion-reduce:transform-none md:size-[4.5rem]"
          :class="
            photoStore.selectedId === photo.id
              ? 'border-nord-8'
              : 'border-nord-3 hover:border-nord-4'
          "
          :style="{ '--stagger': `${Math.min(index, 8) * 35}ms` }"
          role="button"
          tabindex="0"
          :aria-label="photo.fileName"
          :aria-pressed="photoStore.selectedId === photo.id"
          @click="photoStore.selectPhoto(photo.id)"
          @keydown.enter.prevent="photoStore.selectPhoto(photo.id)"
          @keydown.space.prevent="photoStore.selectPhoto(photo.id)"
        >
          <img :src="photo.thumbUrl" alt="" class="size-full object-cover" />

          <span
            class="touch-visible absolute top-0.5 right-0.5 flex opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"
          >
            <NButton
              size="tiny"
              circle
              secondary
              :aria-label="$t('border.remove')"
              @click.stop="photoStore.removePhoto(photo.id)"
            >
              <template #icon>
                <NIcon><X /></NIcon>
              </template>
            </NButton>
          </span>

          <div
            class="absolute inset-x-0 bottom-0 truncate bg-black/65 px-1 py-px text-center text-[9px] text-white"
          >
            {{ photo.fileName }}
          </div>
        </div>
      </TransitionGroup>

      <!-- Sliding spring highlight frame that glides across filmstrip thumbnails -->
      <div
        v-if="indicator.visible"
        aria-hidden="true"
        class="film-indicator pointer-events-none absolute top-0 left-0 z-10 border-2 border-nord-8"
        :style="indicatorStyle"
      />

      <div
        v-if="photoStore.photos.length === 0"
        class="flex min-w-40 items-center justify-center text-nord-4"
      >
        {{ $t("photoList.empty") }}
      </div>
    </div>

    <input
      ref="fileInput"
      type="file"
      class="hidden"
      multiple
      :accept="PHOTO_ACCEPT"
      @change="onFileChange"
    />
  </div>
</template>

<style scoped>
.film-indicator {
  box-shadow: 0 0 12px color-mix(in srgb, var(--color-nord-8) 45%, transparent);
}
@media (prefers-reduced-motion: no-preference) {
  .film-item-enter-active {
    transition:
      opacity 240ms cubic-bezier(0.16, 1, 0.3, 1) var(--stagger, 0ms),
      transform 300ms cubic-bezier(0.22, 1.25, 0.36, 1) var(--stagger, 0ms);
  }
  .film-item-leave-active {
    transition:
      opacity 160ms ease-in,
      transform 160ms ease-in;
  }
  .film-item-move {
    transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .film-item-enter-from {
    opacity: 0;
    transform: translateY(10px) scale(0.92);
  }
  .film-item-leave-to {
    opacity: 0;
    transform: scale(0.9);
  }
}
@media (prefers-reduced-motion: reduce) {
  .film-indicator {
    transition: none !important;
  }
}
</style>
