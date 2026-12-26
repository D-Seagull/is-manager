import { describe, expect, it } from "vitest";
import {
  barStops,
  calendarDays,
  calendarRow,
  periodDays,
  placeCode,
  shiftTrip,
  stopKind,
  tripProgress,
  weekStart,
  type CalendarStop,
  type CalendarTrip,
} from "@/lib/planner-calendar";

const stop = (id: string, type: CalendarStop["type"], windowDate: string | null, address = "", windowStart: string | null = null): CalendarStop => ({
  id,
  type,
  order: 0,
  name: null,
  address,
  windowDate,
  windowStart,
  windowEnd: null,
  windowEndDate: null,
});
const trip = (id: string, stops: CalendarStop[], extra: Partial<CalendarTrip> = {}): CalendarTrip => ({
  id,
  truckId: "T",
  title: id,
  status: "ON_WAY",
  orderNumber: null,
  stops,
  loaded: false,
  current: true,
  ...extra,
});

describe("planner calendar", () => {
  it("starts the week on Monday and lists the days", () => {
    expect(weekStart("2026-12-20")).toBe("2026-12-14"); // Sunday
    expect(weekStart("2026-12-21")).toBe("2026-12-21"); // Monday
    expect(calendarDays("2026-12-30", 3)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });

  it("counts the days of a picked period", () => {
    expect(periodDays("2026-12-26", "2026-12-26", 126)).toBe(1);
    expect(periodDays("2026-12-20", "2027-01-18", 126)).toBe(30);
    expect(periodDays("2026-12-26", "2026-12-25", 126)).toBeNull();
    expect(periodDays("2026-01-01", "2026-12-31", 126)).toBeNull();
    expect(periodDays("", "2026-12-31", 126)).toBeNull();
  });

  it("reads country and postcode from an address", () => {
    expect(placeCode("Port Gdańsk, ul. Kontenerowa 7, 80-557 Gdańsk, Polska")).toBe("PL 80-557");
    expect(placeCode("Lager, Colditzstraße 34, D-12099 Berlin")).toBe("DE 12099");
    expect(placeCode("Sklad Libeň, Sokolovská 186, 190 00 Praha 9, Česko")).toBe("CZ 190 00");
    expect(placeCode("GB PR5 8AD")).toBe("GB PR5 8AD");
    expect(placeCode("Unit 76-80 Banksfield Place Walton, GB-PR5 8AD Preston")).toBe("GB PR5 8AD");
    expect(placeCode("Forgital Spa, Via della Tecnica 15, I-36010 Velo D'Astico")).toBe("IT 36010");
    expect(placeCode("ts")).toBeNull();
  });

  it("tells customs from other waypoints by name, in any of the languages", () => {
    for (const name of ["Кастомс", "Митниця", "Таможня", "Customs", "Odprawa celna", "Zoll", "Muitinė"]) {
      expect(stopKind({ type: "WAYPOINT", name })).toBe("customs");
    }
    for (const name of ["Заправка", "Tankowanie", "Ashford", "", null]) {
      expect(stopKind({ type: "WAYPOINT", name })).toBe("waypoint");
    }
    expect(stopKind({ type: "LOADING", name: "Customs" })).toBe("loading");
    expect(stopKind({ type: "UNLOADING", name: null })).toBe("unloading");
  });

  it("shows progress by the order's steps", () => {
    expect(tripProgress({ status: "ASSIGNED", loaded: false })).toBe(0);
    expect(tripProgress({ status: "LOADED", loaded: true })).toBe(57);
    expect(tripProgress({ status: "DELIVERED", loaded: true })).toBe(100);
  });

  it("lays trips over the days, with stops, transit and plans", () => {
    const days = calendarDays("2026-12-14", 7);
    const a = trip("a", [stop("l", "LOADING", "2026-12-14", "02094 Київ, Україна", "08:00"), stop("p", "PARKING", "2026-12-15"), stop("u", "UNLOADING", "2026-12-17", "80-557 Gdańsk, Polska")]);
    const b = trip("b", [stop("l2", "LOADING", "2026-12-17"), stop("u2", "UNLOADING", "2026-12-19")], { current: false, status: "ASSIGNED" });
    const row = calendarRow("T", days, [a, b], [
      { truckId: "T", date: "2026-12-14", sent: true },
      { truckId: "T", date: "2026-12-15", sent: false },
      { truckId: "X", date: "2026-12-16", sent: true },
    ]);
    expect(row.bars.map((x) => [x.bar.trip.id, x.x0, x.x1, x.lane])).toEqual([["a", 0, 3.5, 0], ["b", 3.5, 6, 0]]);
    expect(row.lanes).toBe(1);
    expect(row.cells[0]).toMatchObject({ plan: "sent", transit: false });
    expect(row.cells[0].chips[0]).toMatchObject({ kind: "loading", place: "UA 02094", time: "08:00" });
    // The parking is not shown: the day reads as transit.
    expect(row.cells[1]).toMatchObject({ plan: "draft", transit: true, chips: [] });
    expect(row.cells[2].plan).toBeNull();
    expect(row.cells[3].chips.map((c) => c.stopId)).toEqual(["u", "l2"]);
    // The shared day: "a" ends in its first half, "b" starts in the second.
    expect([row.cells[3].bar?.trip.id, row.cells[3].next?.trip.id]).toEqual(["a", "b"]);
    expect(row.cells[2].next).toBeNull();
    expect(row.cells[6]).toMatchObject({ bar: null, transit: false });
  });

  it("puts a note on its own day of its truck", () => {
    const days = calendarDays("2026-12-14", 3);
    const memos = [
      { truckId: "T", date: "2026-12-15", content: "Call" },
      { truckId: "X", date: "2026-12-16", content: "Other" },
    ];
    expect(calendarRow("T", days, [], [], memos).cells.map((c) => c.memo)).toEqual([null, "Call", null]);
  });

  it("clips trips running past the shown days and skips undated ones", () => {
    const days = calendarDays("2026-12-14", 7);
    const long = trip("long", [stop("l", "LOADING", "2026-12-10"), stop("u", "UNLOADING", "2026-12-25")]);
    const row = calendarRow("T", days, [long, trip("none", [stop("x", "LOADING", null)])], []);
    expect(row.bars).toHaveLength(1);
    expect(row.bars[0].bar).toMatchObject({ start: 0, end: 6, cutStart: true, cutEnd: true });
  });

  it("packs back-to-back trips into one lane, splitting the shared day", () => {
    const days = calendarDays("2026-12-14", 7);
    const a = trip("a", [stop("l", "LOADING", "2026-12-14"), stop("u", "UNLOADING", "2026-12-16")]);
    const b = trip("b", [stop("l2", "LOADING", "2026-12-16"), stop("u2", "UNLOADING", "2026-12-18")]);
    const c = trip("c", [stop("l3", "LOADING", "2026-12-17"), stop("u3", "UNLOADING", "2026-12-19")]);
    const packed = calendarRow("T", days, [a, b, c], []);
    expect(packed.lanes).toBe(2);
    expect(packed.bars.map((p) => [p.bar.trip.id, p.x0, p.x1, p.lane])).toEqual([
      ["a", 0, 2.5, 0],
      ["b", 2.5, 5, 0],
      ["c", 3, 6, 1],
    ]);
    // On the shared day each trip's stop sits in its own half.
    expect(barStops(packed.bars[0], days).map((s) => [s.kind, s.x])).toEqual([["loading", 0.5], ["unloading", 2.25]]);
    expect(barStops(packed.bars[1], days)[0]).toMatchObject({ kind: "loading", x: 2.75 });
  });

  it("never squeezes a third trip into an already split day", () => {
    const days = calendarDays("2026-12-14", 7);
    const one = (id: string) => trip(id, [stop(`${id}1`, "LOADING", "2026-12-15"), stop(`${id}2`, "UNLOADING", "2026-12-15")]);
    const packed = calendarRow("T", days, [one("a"), one("b"), one("c")], []);
    expect(packed.lanes).toBe(2);
    expect(packed.bars.every((p) => p.x1 > p.x0)).toBe(true);
  });

  it("moves a trip's dates, but not a loading that is done", () => {
    const stops = [stop("l", "LOADING", "2026-12-30"), stop("w", "WAYPOINT", null), stop("u", "UNLOADING", "2026-12-31")];
    const dates = (t: CalendarTrip | null) => t?.stops.map((s) => s.windowDate);
    expect(dates(shiftTrip(trip("a", stops), 2))).toEqual(["2027-01-01", null, "2027-01-02"]);
    const loaded = trip("a", stops, { loaded: true });
    expect(dates(shiftTrip(loaded, 2))).toEqual(["2026-12-30", null, "2027-01-02"]);
    expect(shiftTrip(loaded, -2)).toBeNull();
    expect(shiftTrip(trip("a", stops), 0)).toBeNull();
    expect(shiftTrip(trip("a", [stop("l", "LOADING", null)]), 1)).toBeNull();
  });
});
