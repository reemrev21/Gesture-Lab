import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import { DEFAULT_SETTINGS, SETTINGS_KEY, loadSettings, saveSettings } from "./settings";

const store = (v: string | null) => ({ getItem: (k: string) => (k === SETTINGS_KEY ? v : null) });

describe("gallery settings", () => {
  it("defaults come from config.gallery", () => {
    expect(DEFAULT_SETTINGS.pinch).toEqual(config.gallery.pinch);
    expect(DEFAULT_SETTINGS.tapMaxMs).toBe(350);
    expect(DEFAULT_SETTINGS.frictionMs).toBe(config.gallery.frictionMs);
    expect(DEFAULT_SETTINGS.filter).toEqual(config.gallery.filter);
  });

  it("panel dwell defaults to 200ms and loads a saved value", () => {
    expect(DEFAULT_SETTINGS.panelDwellMs).toBe(200);
    expect(loadSettings(store(JSON.stringify({ panelDwellMs: 400 }))).panelDwellMs).toBe(400);
  });

  it("pull-to-close thresholds default from config and load saved values", () => {
    expect(DEFAULT_SETTINGS.pullCloseDistance).toBe(config.gallery.pullCloseDistance);
    expect(DEFAULT_SETTINGS.pullCloseSpeed).toBe(config.gallery.pullCloseSpeed);
    const s = loadSettings(store(JSON.stringify({ pullCloseDistance: 0.3, pullCloseSpeed: 800 })));
    expect(s.pullCloseDistance).toBe(0.3);
    expect(s.pullCloseSpeed).toBe(800);
  });

  it("defaults when storage empty or missing", () => {
    expect(loadSettings(store(null))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("defaults when json broken", () => {
    expect(loadSettings(store("{nope"))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(store("[1,2]"))).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps valid numbers and drops junk", () => {
    const s = loadSettings(
      store(JSON.stringify({ tapMaxMs: 500, panGain: "x", zoomGain: null, pinch: { close: 0.3, open: Infinity }, filter: { beta: 0.02 } })),
    );
    expect(s.tapMaxMs).toBe(500);
    expect(s.panGain).toBe(DEFAULT_SETTINGS.panGain);
    expect(s.zoomGain).toBe(DEFAULT_SETTINGS.zoomGain);
    expect(s.pinch.close).toBe(0.3);
    expect(s.pinch.open).toBe(DEFAULT_SETTINGS.pinch.open);
    expect(s.filter.beta).toBe(0.02);
    expect(s.filter.minCutoff).toBe(DEFAULT_SETTINGS.filter.minCutoff);
  });

  it("getItem throws → defaults", () => {
    const bad = {
      getItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadSettings(bad)).toEqual(DEFAULT_SETTINGS);
  });

  it("save writes json and swallows errors", () => {
    let saved: [string, string] | null = null;
    saveSettings({ setItem: (k, v) => void (saved = [k, v]) }, { ...DEFAULT_SETTINGS, tapMaxMs: 400 });
    expect(saved![0]).toBe(SETTINGS_KEY);
    expect(JSON.parse(saved![1]).tapMaxMs).toBe(400);
    expect(() =>
      saveSettings(
        {
          setItem: () => {
            throw new Error("full");
          },
        },
        DEFAULT_SETTINGS,
      ),
    ).not.toThrow();
    expect(() => saveSettings(null, DEFAULT_SETTINGS)).not.toThrow();
  });

  it("default object is not shared", () => {
    const a = loadSettings(null);
    a.pinch.close = 0.1;
    expect(DEFAULT_SETTINGS.pinch.close).toBe(0.35);
  });
});
