import { describe, it, expect } from "vitest";
import {
  DEFAULT_TEMPLATE_CONFIG,
  DEFAULT_TEMPLATE_ID,
  PRESET_LIST,
  PRESET_TEMPLATES,
  getResolvedConfig,
} from "../app/composables/useTemplate";
import { knownFamiliesIn } from "../shared/fonts";
import { validateTemplateConfig } from "../shared/validate";

describe("getResolvedConfig", () => {
  it("returns the default config for an unknown template id", () => {
    expect(getResolvedConfig("nope")).toEqual(DEFAULT_TEMPLATE_CONFIG);
  });

  it("layers per-photo overrides over the preset and its defaults", () => {
    const overrides = { backgroundColor: "#FF0000", fontSize: 30 };
    const expected = { ...DEFAULT_TEMPLATE_CONFIG, ...PRESET_TEMPLATES.cinema, ...overrides };
    expect(getResolvedConfig("cinema", overrides)).toEqual(expected);
  });

  it("undefined override keys do not wipe preset visibleFields", () => {
    const cfg = getResolvedConfig(DEFAULT_TEMPLATE_ID, {
      fontSize: 20,
      visibleFields: undefined,
    } as Partial<typeof DEFAULT_TEMPLATE_CONFIG>);
    expect(cfg.visibleFields.length).toBeGreaterThan(0);
    expect(cfg.fontSize).toBe(20);
  });

  it("overrides never leak into the preset or the default", () => {
    const presetColor = PRESET_TEMPLATES.leica?.backgroundColor;
    const defaultColor = DEFAULT_TEMPLATE_CONFIG.backgroundColor;
    getResolvedConfig("leica", { backgroundColor: "#FF0000" });
    expect(PRESET_TEMPLATES.leica?.backgroundColor).toBe(presetColor);
    expect(DEFAULT_TEMPLATE_CONFIG.backgroundColor).toBe(defaultColor);
  });

  it("every preset is listed, valid for the render API, and uses shipped fonts", () => {
    expect(PRESET_LIST.map((p) => p.id).sort()).toEqual(Object.keys(PRESET_TEMPLATES).sort());
    expect(PRESET_TEMPLATES[DEFAULT_TEMPLATE_ID]).toBeDefined();
    for (const id of Object.keys(PRESET_TEMPLATES)) {
      const cfg = getResolvedConfig(id);
      expect(validateTemplateConfig(cfg), id).toEqual({ valid: true });
      expect(Array.isArray(cfg.visibleFields)).toBe(true);
      expect(cfg.backgroundColor).toMatch(/^#/);
      // takumi renders an unregistered family in its default font
      expect(knownFamiliesIn(cfg.fontFamily).length, id).toBeGreaterThan(0);
    }
  });
});
