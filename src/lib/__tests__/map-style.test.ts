import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/config", () => ({ MAP_STYLE_URL: "", RECOLOR_MAP: true }));

// eslint-disable-next-line import/first -- after the mock
import { readStyle } from "../map-style";

const style = {
  version: 8,
  sources: {},
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#000" } },
    { id: "poi_r20", type: "symbol", source: "x" },
    { id: "road_motorway", type: "line", source: "x", paint: { "line-width": 3 } },
    { id: "label_town", type: "symbol", source: "x", layout: { "text-font": ["Noto Sans Bold"] } },
  ],
} as unknown as Parameters<typeof readStyle>[0];

describe("readStyle", () => {
  it("recolours the free style and hides the shops", () => {
    const { style: s } = readStyle(style, true);
    expect(s.layers.map((l) => l.id)).toEqual(["background", "road_motorway", "label_town"]);
    expect(s.layers[1]).toMatchObject({ paint: { "line-width": 3, "line-color": "#ffd97d" } });
  });

  it("puts the satellite under a layer that is still there", () => {
    const look = readStyle(style, true);
    expect(look.firstLabel).toBe("label_town");
    expect(look.font).toEqual(["Noto Sans Bold"]);
  });

  it("leaves another provider's style alone", () => {
    expect(readStyle(style, false).style).toBe(style);
  });
});
