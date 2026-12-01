import { afterEach, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { useDelayedFlag } from "~/composables/useDelayedFlag";

afterEach(() => vi.useRealTimers());

it("skips quick operations and times each new operation independently", () => {
  vi.useFakeTimers();
  const busy = ref(false);
  const scope = effectScope();
  const visible = scope.run(() => useDelayedFlag(busy))!;
  busy.value = true;
  vi.advanceTimersByTime(150);
  busy.value = false;
  expect(visible.value).toBe(false);
  busy.value = true;
  vi.advanceTimersByTime(199);
  expect(visible.value).toBe(false);
  vi.advanceTimersByTime(1);
  expect(visible.value).toBe(true);
  busy.value = false;
  expect(visible.value).toBe(false);
  busy.value = true;
  scope.stop();
  vi.runAllTimers();
  expect(visible.value).toBe(false);
});
