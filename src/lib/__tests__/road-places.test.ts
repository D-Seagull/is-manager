import { describe, expect, it } from "vitest";
import { emptyParking, type SavedParking } from "@/lib/day-plan";
import {
  HERE,
  anchorVias,
  applyOrder,
  fromWaypoints,
  DEFAULT_FILTER,
  addParking,
  categoryOf,
  filterPlaces,
  inPlan,
  insertVia,
  nextStopId,
  locateOnLine,
  parseCoords,
  placesNear,
  removeParkingAt,
  toParkingDraft,
  waypointsOf,
  type LatLng,
  type RoadPlace,
} from "@/lib/road-places";

const line: LatLng[] = [
  [52, 10],
  [52, 12],
];
const road = (over: Partial<RoadPlace>): RoadPlace => ({
  id: "OSM:way/1",
  kind: "PARKING",
  country: "DE",
  lat: 52.01,
  lng: 11,
  name: "TIR",
  capacity: null,
  fee: null,
  guarded: null,
  amenities: [],
  openingHours: null,
  offKm: 1.1,
  atKm: 68,
  ...over,
});
const saved = (over: Partial<SavedParking>): SavedParking => ({
  id: "s1",
  name: "Наш",
  address: null,
  coords: "52.02, 10.5",
  guarded: true,
  fee: null,
  kind: "PARKING",
  ...over,
});

describe("parseCoords", () => {
  it.each([
    ["48.74, 7.36", [48.74, 7.36]],
    ["48.74,7.36", [48.74, 7.36]],
    [" 48.74 7.36 ", [48.74, 7.36]],
    ["51.5; -0.12", [51.5, -0.12]],
  ])("reads %s", (text, at) => expect(parseCoords(text)).toEqual(at));

  it.each(["", null, "Saverne", "48.74", "148.74, 7.36", "48,74, 7,36", "55 040"])("refuses %s", (text) =>
    expect(parseCoords(text)).toBeNull(),
  );
});

describe("locateOnLine", () => {
  it("measures off and along the line", () => {
    const { offKm, atKm } = locateOnLine([52.1, 11], line);
    expect(offKm).toBeCloseTo(11.1, 0);
    expect(atKm).toBeCloseTo(68, 0);
  });
  it("works around one point", () => {
    expect(locateOnLine([52.1, 10], [[52, 10]]).offKm).toBeCloseTo(11.1, 0);
  });
});

describe("places", () => {
  it("puts each place in one category", () => {
    expect(categoryOf({ kind: "PARKING", fee: false })).toBe("free");
    expect(categoryOf({ kind: "PARKING", fee: true })).toBe("paid");
    expect(categoryOf({ kind: "PARKING", fee: null })).toBe("unknown");
    expect(categoryOf({ kind: "REST_AREA", fee: false })).toBe("free");
    expect(categoryOf({ kind: "INDUSTRIAL", fee: null })).toBe("industrial");
  });

  it("mixes confirmed and OSM places in driving order", () => {
    const got = placesNear(line, 10, [road({})], [saved({}), saved({ id: "far", coords: "53, 11" }), saved({ id: "none", coords: null })]);
    expect(got.map((p) => p.confirmed)).toEqual([true, false]);
  });

  it("a confirmed parking replaces its OSM twin and takes what it doesn't know itself", () => {
    const got = placesNear(
      line,
      10,
      [road({ fee: true, capacity: 40, amenities: ["shower"] }), road({ id: "OSM:way/2", kind: "INDUSTRIAL" })],
      [saved({ coords: "52.0101, 11.0001" })],
    );
    expect(got).toHaveLength(2);
    expect(got.find((p) => p.confirmed)).toMatchObject({ category: "paid", capacity: 40, amenities: ["shower"] });
    expect(got.find((p) => !p.confirmed)?.category).toBe("industrial");
  });

  it("what people said wins over OSM, and a zone stays a zone", () => {
    const at = { coords: "52.0101, 11.0001" };
    expect(placesNear(line, 10, [road({ fee: true })], [saved({ ...at, fee: false })])[0].category).toBe("free");
    expect(placesNear(line, 10, [road({})], [saved({ ...at, note: "Вузький заїзд" })])[0].note).toBe("Вузький заїзд");
    expect(placesNear(line, 10, [], [saved({ ...at, kind: "INDUSTRIAL" })])[0].category).toBe("industrial");
  });

  it("drops places left from a wider search", () => {
    expect(placesNear(line, 1, [road({})], [])).toHaveLength(0);
  });

  it("filters by category, confirmed and shower", () => {
    const all = placesNear(
      line,
      10,
      [road({}), road({ id: "b", lat: 52.03, amenities: ["shower"] }), road({ id: "c", lat: 52.05, kind: "INDUSTRIAL" })],
      [saved({})],
    );
    expect(filterPlaces(all, DEFAULT_FILTER)).toHaveLength(3);
    expect(filterPlaces(all, { ...DEFAULT_FILTER, shower: true }).map((p) => p.id)).toEqual(["b"]);
    expect(filterPlaces(all, { ...DEFAULT_FILTER, confirmed: true }).map((p) => p.id)).toEqual(["saved:s1"]);
  });
});

describe("the plan's parkings", () => {
  const [a, b] = placesNear(line, 10, [road({}), road({ id: "b", lat: 52.03 })], []);

  it("fills the empty row first, then adds", () => {
    const one = addParking([emptyParking()], toParkingDraft(a));
    expect(one).toEqual([{ name: "TIR", address: "", coords: "52.01000, 11.00000", guarded: false }]);
    expect(addParking(one, toParkingDraft(b))).toHaveLength(2);
  });

  it("tells apart two places of the same name", () => {
    const plan = [toParkingDraft(a)];
    expect(inPlan(a, plan)).toBe(true);
    expect(inPlan(b, plan)).toBe(false);
  });

  it("takes several at once, the same one only once", () => {
    const plan = [a, b, a].map(toParkingDraft).reduce(addParking, [emptyParking()]);
    expect(plan.map((p) => p.coords)).toEqual([a, b].map((p) => toParkingDraft(p).coords));
  });

  it("never goes over five and keeps one row", () => {
    const five = Array.from({ length: 5 }, () => toParkingDraft(a));
    expect(addParking(five, toParkingDraft(b))).toHaveLength(5);
    expect(removeParkingAt([toParkingDraft(a)], a)).toEqual([emptyParking()]);
  });
});

describe("the route changed by hand", () => {
  const stops = [
    { id: "a", at: [52, 10] as LatLng },
    { id: "b", at: [52, 11] as LatLng },
    { id: "c", at: [52, 12] as LatLng },
  ];
  const ids = (vias: Parameters<typeof waypointsOf>[1]) =>
    waypointsOf(stops, vias).map((w) => (w.stop ?? w.via)!.id);
  const add = (vias: Parameters<typeof waypointsOf>[1], id: string, lng: number, at: LatLng = [52.3, lng]) =>
    insertVia(stops, vias, line, [52, lng], { id, at });

  it("keeps the points when the truck's position is gone or the trip was edited", () => {
    const via = (id: string, lng: number, after: string) => ({ id, at: [52, lng] as LatLng, after });
    const shown = (list: ReturnType<typeof anchorVias>) => ids(list);
    // Put in after the truck, whose position is too old by now.
    expect(shown(anchorVias(stops, [via("v", 11.5, HERE)], "c", null))).toEqual(["a", "b", "v", "c"]);
    expect(shown(anchorVias(stops, [via("v", 9, HERE)], "a", null))).toEqual(["v", "a", "b", "c"]);
    // The stops have new ids after an edit.
    expect(shown(anchorVias(stops, [via("v", 11.5, "old2"), via("w", 10.5, "old1")], "a", null))).toEqual(
      ["a", "w", "b", "v", "c"],
    );
    // The position entered again: what is ahead stays, what is behind goes.
    const again = anchorVias(stops, [via("v", 11.2, "b"), via("w", 11.7, "b")], "c", [52, 11.4]);
    expect(again.filter((v) => v.after === HERE).map((v) => v.id)).toEqual(["w"]);
    // Nothing is lost while no stop is on the map.
    expect(anchorVias([{ id: "x", at: null }], [via("v", 11, "old")], "x", null)).toHaveLength(1);
  });

  it("puts a point between the waypoints around the place it was pulled from", () => {
    let vias = add([], "v2", 11.5);
    vias = add(vias, "v1", 10.5);
    vias = add(vias, "v3", 11.8);
    vias = add(vias, "v0", 10.2);
    expect(ids(vias)).toEqual(["a", "v0", "v1", "b", "v2", "v3", "c"]);
  });

  it("never goes past the last stop", () => {
    expect(ids(add([], "v", 12.5, [52, 13]))).toEqual(["a", "b", "v", "c"]);
  });

  it("reads the rows back after they are moved", () => {
    const rows = waypointsOf(stops, add([], "v", 10.5));
    expect(rows.map((r) => (r.stop ?? r.via)!.id)).toEqual(["a", "v", "b", "c"]);
    const moved = fromWaypoints([rows[1], rows[3], rows[0], rows[2]]);
    expect(moved.order).toEqual(["c", "a", "b"]);
    expect(moved.vias).toMatchObject([{ id: "v", after: "" }]);
    expect(applyOrder(stops, moved.order).map((s) => s.id)).toEqual(["c", "a", "b"]);
    // A stop the order doesn't know (added to the trip later) keeps its place.
    expect(applyOrder(stops, ["c", "a"]).map((s) => s.id)).toEqual(["c", "b", "a"]);
  });

  it("does not add the same parking twice", () => {
    const p = { ...emptyParking(), name: "P", coords: "52.1, 10.2" };
    const once = addParking([emptyParking()], p);
    expect(addParking(once, p)).toEqual([p]);
  });

  it("starts a route that has no stops", () => {
    expect(insertVia([], [], [], [52, 10], { id: "v", at: [52, 10] })).toEqual([{ id: "v", at: [52, 10], after: "" }]);
  });

  it("forgets points of a stop that is gone", () => {
    expect(waypointsOf(stops.slice(0, 1), add([], "v", 11.5))).toHaveLength(1);
  });
});

describe("where the truck is", () => {
  const stops = ["LOADING", "PARKING", "LOADING", "UNLOADING", "UNLOADING"].map((type, i) => ({ id: `${i}`, type }));

  it("goes to the first stop, or past the loadings with the load on", () => {
    expect(nextStopId(stops, false)).toBe("0");
    expect(nextStopId(stops, true)).toBe("3");
    expect(nextStopId(stops.slice(0, 1), true)).toBe("0");
    expect(nextStopId([], true)).toBeNull();
  });
});
