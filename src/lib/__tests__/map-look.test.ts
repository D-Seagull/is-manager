import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/config", () => ({ API_URL: "https://api.test" }));

// eslint-disable-next-line import/first -- after the mock
import { DEFAULT_LOOK, picturesOf } from "../map-look";

describe("picturesOf", () => {
  it("asks our server for the chosen view with the ticket", () => {
    const { base, traffic } = picturesOf(DEFAULT_LOOK, "T");
    expect(base?.url).toBe("https://api.test/road-places/here/truck/{z}/{x}/{y}?ticket=T&sharp=1&signs=1");
    expect(traffic).toBeNull();
  });

  it("gives other pictures another id", () => {
    const signs = picturesOf(DEFAULT_LOOK, "T").base?.id;
    expect(picturesOf({ ...DEFAULT_LOOK, signs: false }, "T").base?.id).not.toBe(signs);
  });

  it("shows the free map without a ticket or by choice, jams only with a ticket", () => {
    expect(picturesOf({ ...DEFAULT_LOOK, traffic: true }, null)).toEqual({ base: null, traffic: null });
    const osm = picturesOf({ view: "osm", signs: true, traffic: true }, "T");
    expect(osm.base).toBeNull();
    expect(osm.traffic?.url).toContain("/here/traffic/");
  });
});
