import { uuid } from "~/utils/uuid";
import { clonePhotoStyle, type PhotoStyle } from "~/utils/photoStyle";
import { extractAmbientPalette } from "~/utils/colorPalette";
import { mapLimit } from "~~/shared/mapLimit";
import { DEFAULT_TEMPLATE_ID } from "~/composables/useTemplate";
import type { ExifData, Photo } from "~/types";

/**
 * Shared photo-import helpers — the single place that turns a File into a
 * Photo. Previously duplicated in PhotoUploader and PhotoList.
 *
 * Only formats the whole pipeline can handle end-to-end are accepted:
 * the browser must decode them for the preview AND takumi must decode them
 * for the export (client WASM + server native share the same Rust core,
 * which supports JPEG/PNG/WebP/GIF — no HEIC/HEIF/AVIF/BMP/TIFF).
 * "Supports HEIC" was previously claimed in the UI, but a HEIC file hangs
 * the browser preview (no <img> decoder) and would fail the export.
 */
export const SUPPORTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

const SUPPORTED_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif"];
export const PHOTO_ACCEPT = [
  ...SUPPORTED_IMAGE_EXTENSIONS.map((ext) => `.${ext}`),
  ...SUPPORTED_IMAGE_TYPES,
].join(",");

/** MIME-type check with an extension fallback for browsers that report "" */
export function isSupportedImage(file: File): boolean {
  if (SUPPORTED_IMAGE_TYPES.includes(file.type as (typeof SUPPORTED_IMAGE_TYPES)[number])) {
    return true;
  }
  const ext = file.name.toLowerCase().split(".").pop() || "";
  return SUPPORTED_IMAGE_EXTENSIONS.includes(ext);
}

const THUMB_MAX_EDGE = 256;

/** Filmstrip thumbnail plus the photo's average colour and ambient palette, from one small draw */
function makeThumb(
  img: HTMLImageElement,
  fallback: string,
): { thumbUrl: string; tone?: string; palette?: string[] } {
  const scale = Math.min(1, THUMB_MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { thumbUrl: fallback };
  ctx.drawImage(img, 0, 0, w, h);
  try {
    const { data } = ctx.getImageData(0, 0, w, h);
    const tone = averageColor(data);
    return {
      thumbUrl: canvas.toDataURL("image/jpeg", 0.7),
      tone,
      palette: extractAmbientPalette(data, w, h, tone),
    };
  } catch {
    return { thumbUrl: fallback };
  }
}

function averageColor(data: Uint8ClampedArray): string {
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i]!;
    g += data[i + 1]!;
    b += data[i + 2]!;
  }
  const n = Math.max(1, data.length / 4);
  const hex = (v: number) =>
    Math.round(v / n)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

/**
 * Loads an image to read its intrinsic dimensions and a small JPEG thumb.
 *
 * Rejects on decode failure or after a timeout: an undecodable file (HEIC in
 * Chrome/Firefox, TIFF, corrupt data) never fires `onload`, and without this
 * the import would hang forever.
 */
function inspectImage(
  url: string,
  timeoutMs = 10_000,
): Promise<{ width: number; height: number; thumbUrl: string; tone?: string; palette?: string[] }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = setTimeout(() => {
      img.src = "";
      reject(new Error("Image decode timed out"));
    }, timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve({ width: img.naturalWidth, height: img.naturalHeight, ...makeThumb(img, url) });
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Image decode failed"));
    };
    img.src = url;
  });
}

/**
 * Builds a Photo from a file: the EXIF parse runs while the image is decoded
 * for its dimensions and thumbnail. The file itself is only referenced (object
 * URL), never copied into a string.
 */
export async function createPhotoFromFile(
  file: File,
  readExif: (file: File) => Promise<ExifData>,
  style?: PhotoStyle,
): Promise<Photo> {
  const url = URL.createObjectURL(file);
  let exif: ExifData;
  let probed: Awaited<ReturnType<typeof inspectImage>>;
  try {
    [exif, probed] = await Promise.all([readExif(file), inspectImage(url)]);
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
  const { width, height, thumbUrl, tone, palette } = probed;
  // Drop the raw exifr result before storing: it's never rendered (ExifPanel
  // uses formatExifForDisplay) and can be several KB per photo.
  const { raw: _raw, ...storedExif } = exif;
  const inherited = clonePhotoStyle(style);
  return {
    id: uuid(),
    fileName: file.name,
    fileSize: file.size,
    mimeType: file.type,
    file,
    url,
    thumbUrl,
    tone,
    palette,
    width,
    height,
    exif: storedExif,
    templateId: inherited?.templateId ?? DEFAULT_TEMPLATE_ID,
    templateOverrides: inherited?.templateOverrides,
    crop: { fitMode: "cover", scale: 1, offsetX: 0, offsetY: 0 },
    addedAt: new Date(),
  };
}

export interface ImportResult {
  imported: number;
  /** Files that looked like images but aren't supported end-to-end */
  skipped: { name: string; reason: string }[];
}

/**
 * Imports image files with bounded concurrency. EXIF parsing is CPU-heavy,
 * so processing files one-by-one makes large batches feel frozen; a small
 * concurrency limit keeps the tab responsive. Each completed photo is handed
 * to `onPhoto` immediately so the UI can render progressively.
 *
 * Only `isSupportedImage` files are processed; anything else (HEIC/HEIF,
 * AVIF, BMP, TIFF, SVG photos, …) is reported as skipped so the UI can tell
 * the user instead of silently accepting a file that can't be rendered.
 */
export async function importImageFiles(
  files: FileList | File[],
  readExif: (file: File) => Promise<ExifData>,
  onPhoto: (photo: Photo) => void,
  onProgress?: (done: number, total: number) => void,
  concurrency = 3,
  style?: PhotoStyle,
): Promise<ImportResult> {
  const skipped: ImportResult["skipped"] = [];
  const imageFiles = Array.from(files).filter((f) => {
    if (
      f.type.startsWith("image/") ||
      /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp|tiff?|svg)$/i.test(f.name)
    ) {
      if (isSupportedImage(f)) return true;
      skipped.push({
        name: f.name,
        reason: `Unsupported format (${f.type || "unknown"}); use JPEG, PNG, WebP or GIF`,
      });
      return false;
    }
    return false; // non-image files are ignored silently
  });

  let done = 0;
  await mapLimit(imageFiles, concurrency, async (file) => {
    try {
      onPhoto(await createPhotoFromFile(file, readExif, style));
    } catch (err) {
      console.error("[FantasticFrame] import failed:", file.name, err);
    }
    done++;
    onProgress?.(done, imageFiles.length);
  });
  return { imported: done, skipped };
}
