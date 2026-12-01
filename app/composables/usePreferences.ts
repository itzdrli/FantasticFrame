import { computed, getCurrentInstance, nextTick, onMounted, ref } from "vue";
import { DEFAULT_THEME_ID, PALETTES, type ThemeId } from "~/utils/themes";
import { prefersReducedMotion } from "~/utils/motion";

/**
 * App-wide appearance preferences (theme + locale).
 *
 * Persisted under `ff:theme` / `ff:locale` in localStorage. The theme is
 * applied by setting `<html data-theme>` — main.css maps every nord-* role to
 * a palette per theme, and app.vue feeds the same palette to Naive UI. A tiny
 * inline script in nuxt.config applies the saved theme before first paint;
 * this composable owns it from then on.
 */

export interface ThemeMeta {
  id: ThemeId;
  /** i18n message key, e.g. appearance.themes.nord */
  labelKey: string;
  /** Small hex strips for the picker swatch: page, panel, accent, text */
  swatches: string[];
}

export const THEME_LIST: ThemeMeta[] = (Object.keys(PALETTES) as ThemeId[]).map((id) => {
  const c = PALETTES[id].colors;
  return { id, labelKey: `appearance.themes.${id}`, swatches: [c[0]!, c[1]!, c[8]!, c[6]!] };
});

const THEME_KEY = "ff:theme";
const LOCALE_KEY = "ff:locale";
const AMBIENT_KEY = "ff:ambient";
const TILT_KEY = "ff:tilt";

export const SUPPORTED_LOCALES = ["en", "zh-CN"] as const;
export type LocaleCode = (typeof SUPPORTED_LOCALES)[number];

type ViewTransitionLike = { ready: Promise<void>; finished: Promise<void> };
type DocumentWithVT = Document & {
  startViewTransition?: (cb: () => void | Promise<void>) => ViewTransitionLike;
};

/**
 * The active theme — module-level so every usePreferences() consumer shares
 * one source of truth. Seeded from `<html data-theme>` on the client: the
 * pre-paint inline script (nuxt.config) already applied the saved theme there
 * before this module runs, so the UI indicator matches what is rendered
 * without re-reading localStorage. Server markup always starts at the dusk
 * default (the theme menu is client-only, so no hydration concern).
 */
const themeId = ref<ThemeId>(
  import.meta.client ? (readAppliedTheme() ?? DEFAULT_THEME_ID) : DEFAULT_THEME_ID,
);
const ambientStage = ref(true);
const paperTilt = ref(true);
let stagePrefsSynced = false;

function readBoolPref(key: string): boolean | null {
  try {
    const val = localStorage.getItem(key);
    if (val === "0") return false;
    if (val === "1") return true;
  } catch {
    /* storage unavailable */
  }
  return null;
}

function syncStagePrefs() {
  if (!import.meta.client || stagePrefsSynced) return;
  stagePrefsSynced = true;
  const ambient = readBoolPref(AMBIENT_KEY);
  if (ambient !== null) ambientStage.value = ambient;
  const tilt = readBoolPref(TILT_KEY);
  if (tilt !== null) paperTilt.value = tilt;
}

function readAppliedTheme(): ThemeId | null {
  const applied = document.documentElement.dataset.theme;
  if (!applied) return null;
  return THEME_LIST.some((t) => t.id === applied) ? (applied as ThemeId) : null;
}

function safeWrite(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage may be unavailable (private mode) — theme still works per-tab */
  }
}

export function usePreferences() {
  const { locale, setLocale } = useI18n();

  if (import.meta.client && getCurrentInstance()) {
    onMounted(syncStagePrefs);
  }

  const localeCode = computed<LocaleCode>({
    get: () => (locale.value === "zh-CN" ? "zh-CN" : "en"),
    set: (code: LocaleCode) => {
      if (code === localeCode.value) return;
      safeWrite(LOCALE_KEY, code);
      // Must go through the composer's setLocale (async): file-based locales
      // load their messages on demand. A direct `locale.value =` switch would
      // render every $t() as its raw key (messages never arrive).
      void setLocale(code);
    },
  });

  function applyTheme(id: ThemeId) {
    themeId.value = id;
    document.documentElement.dataset.theme = id;
    safeWrite(THEME_KEY, id);
  }

  function setTheme(id: ThemeId, origin?: { x: number; y: number }) {
    if (id === themeId.value) return;
    const doc = import.meta.client ? (document as DocumentWithVT) : null;
    if (origin && doc && !prefersReducedMotion() && typeof doc.startViewTransition === "function") {
      const maxRadius = Math.hypot(
        Math.max(origin.x, window.innerWidth - origin.x),
        Math.max(origin.y, window.innerHeight - origin.y),
      );
      const vt = doc.startViewTransition(async () => {
        applyTheme(id);
        await nextTick();
      });
      vt.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${origin.x}px ${origin.y}px)`,
                `circle(${maxRadius}px at ${origin.x}px ${origin.y}px)`,
              ],
            },
            {
              duration: 480,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              pseudoElement: "::view-transition-new(root)",
            },
          );
        })
        .catch(() => {});
      vt.finished.catch(() => {});
      return;
    }
    applyTheme(id);
  }

  function setAmbientStage(value: boolean) {
    ambientStage.value = value;
    safeWrite(AMBIENT_KEY, value ? "1" : "0");
  }

  function setPaperTilt(value: boolean) {
    paperTilt.value = value;
    safeWrite(TILT_KEY, value ? "1" : "0");
  }

  return {
    themeId,
    localeCode,
    ambientStage,
    paperTilt,
    setTheme,
    setAmbientStage,
    setPaperTilt,
    THEME_LIST,
  };
}
