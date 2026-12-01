import { onScopeDispose, type Ref } from "vue";
import { prefersReducedMotion } from "~/utils/motion";
import { clamp } from "~/utils/math";

const GLYPHS = "0123456789ABCDEF/·";
const DURATION_MS = 220;
const ALNUM_RE = /[A-Za-z0-9]/;

interface CapturedTextNode {
  node: Text;
  original: string;
}

/**
 * Briefly scrambles EXIF readout characters inside `[data-caption]` like an
 * electronic camera shoulder screen locking values in, restoring exact strings
 * on completion or interruption.
 */
export function useCaptionDecode(paperRef: Ref<HTMLElement | undefined>) {
  let rafId = 0;
  let captured: CapturedTextNode[] = [];

  function stopDecode() {
    cancelAnimationFrame(rafId);
    rafId = 0;
    for (const entry of captured) {
      if (entry.node.nodeValue !== entry.original) {
        entry.node.nodeValue = entry.original;
      }
    }
    captured = [];
  }

  function triggerDecode() {
    stopDecode();
    if (!import.meta.client || prefersReducedMotion()) return;
    const captionEl = paperRef.value?.querySelector<HTMLElement>("[data-caption]");
    if (!captionEl) return;

    const walker = document.createTreeWalker(captionEl, NodeFilter.SHOW_TEXT);
    const nodes: CapturedTextNode[] = [];
    let current = walker.nextNode();
    while (current) {
      const textNode = current as Text;
      const original = textNode.nodeValue ?? "";
      if (original.trim().length > 0 && ALNUM_RE.test(original)) {
        nodes.push({ node: textNode, original });
      }
      current = walker.nextNode();
    }
    if (nodes.length === 0) return;

    captured = nodes;
    const start = performance.now();

    const tick = (now: number) => {
      const progress = clamp((now - start) / DURATION_MS, 0, 1);
      const tickBucket = Math.floor((now - start) / 30);

      for (let nIdx = 0; nIdx < captured.length; nIdx++) {
        const entry = captured[nIdx]!;
        const { original } = entry;
        const len = original.length;
        let nextText = "";
        for (let i = 0; i < len; i++) {
          const ch = original[i]!;
          if (i / len <= progress || !ALNUM_RE.test(ch)) {
            nextText += ch;
          } else {
            nextText += GLYPHS[(tickBucket + i * 5 + nIdx * 3) % GLYPHS.length]!;
          }
        }
        entry.node.nodeValue = nextText;
      }

      if (progress >= 1) {
        stopDecode();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  }

  onScopeDispose(stopDecode);
  return { triggerDecode, stopDecode };
}
