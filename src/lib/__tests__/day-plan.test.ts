import { describe, expect, it } from "vitest";
import type { TripStop } from "@/lib/types";
import {
  addDays,
  arrivalStops,
  searchSaved,
  composeDayPlanMessage,
  draftFromPlan,
  emptyDraft,
  isEmptyDraft,
  stopOnDate,
  type SavedParking,
} from "@/lib/day-plan";

const stop = (over: Partial<TripStop>): TripStop => ({
  id: "s",
  tripId: "t",
  type: "UNLOADING",
  order: 0,
  name: null,
  address: null,
  ref: null,
  coords: null,
  windowDate: null,
  windowStart: null,
  windowEnd: null,
  ...over,
});

const t = (key: string, v?: Record<string, string | number>) =>
  v ? `${key}(${Object.values(v).join("|")})` : key;
const heading = (s: { type: string; name?: string | null }) => s.name || `[${s.type}]`;

describe("day plan", () => {
  it("knows which stops happen on a day, overnight ones included", () => {
    expect(stopOnDate({ windowDate: "2026-12-20" }, "2026-12-20")).toBe(true);
    expect(stopOnDate({ windowDate: "2026-12-20" }, "2026-12-21")).toBe(false);
    expect(stopOnDate({ windowDate: "2026-12-20", windowEndDate: "2026-12-21" }, "2026-12-21")).toBe(true);
    expect(stopOnDate({ windowDate: null }, "2026-12-20")).toBe(false);
  });

  it("offers only real destinations as the arrival stop", () => {
    const stops = [
      stop({ id: "a", type: "LOADING" }),
      stop({ id: "b", type: "PARKING" }),
      stop({ id: "c", type: "CROSSING" }),
      stop({ id: "d", type: "UNLOADING" }),
    ];
    expect(arrivalStops(stops).map((s) => s.id)).toEqual(["a", "d"]);
  });

  it("writes only what is filled, with the stop's coords and that day's hours and crossing", () => {
    const stops = [
      stop({
        id: "u",
        address: "Lyon 69000",
        coords: "45.7, 4.8",
        windowDate: "2026-12-21",
        windowStart: "08:00",
        windowEnd: "16:00",
      }),
      stop({ id: "f", type: "CROSSING", name: "Пором", windowDate: "2026-12-21", windowStart: "06:30", ref: "77812" }),
      stop({ id: "g", type: "CROSSING", name: "Тунель", windowDate: "2026-12-22" }),
    ];
    const text = composeDayPlanMessage(
      {
        ...emptyDraft(),
        parkings: [{ name: "Saverne", address: "", coords: "48.74, 7.36", guarded: true }],
        pauseHours: 9,
        arrivalTime: "08:00",
        arrivalStopId: "u",
        ref: "1546574",
        info: "Бронювання на 7:30",
      },
      { date: "2026-12-21", dayLabel: "пн, 21.12", stops, heading, t },
    );
    expect(text.split("\n")).toEqual([
      "header(пн, 21.12)",
      "parking: Saverne — 48.74, 7.36",
      "pause(9)",
      "arrival(08:00) — [UNLOADING]: Lyon 69000 — 45.7, 4.8",
      "ref(1546574) · hours(08:00–16:00)",
      "Пором: 06:30, booking(77812)",
      "Бронювання на 7:30",
    ]);
  });

  it("numbers several parkings and skips the empty ones", () => {
    const draft = {
      ...emptyDraft(),
      parkings: [
        { name: "Saverne", address: "", coords: "48.74, 7.36", guarded: true },
        { name: " ", address: "", coords: "", guarded: true },
        { name: "Metz", address: "", coords: "", guarded: false },
      ],
    };
    const text = composeDayPlanMessage(draft, { date: "2026-12-21", dayLabel: "d", stops: [], heading, t });
    expect(text.split("\n")).toEqual([
      "header(d)",
      "parkingChoice:",
      "1. Saverne — 48.74, 7.36",
      "2. Metz",
    ]);
    expect(isEmptyDraft({ ...emptyDraft(), parkings: [draft.parkings[1]] })).toBe(true);
  });

  it("leaves out working hours of another day and an empty plan has nothing", () => {
    const stops = [stop({ id: "u", windowDate: "2026-12-22", windowStart: "08:00" })];
    const text = composeDayPlanMessage(
      { ...emptyDraft(), arrivalTime: "09:00", arrivalStopId: "u" },
      { date: "2026-12-21", dayLabel: "пн, 21.12", stops, heading, t },
    );
    expect(text).not.toContain("hours");
    expect(isEmptyDraft(emptyDraft())).toBe(true);
    expect(isEmptyDraft({ ...emptyDraft(), pauseHours: 11 })).toBe(false);
  });

  it("turns a saved plan back into the form", () => {
    expect(draftFromPlan(null)).toEqual(emptyDraft());
    const d = draftFromPlan({
      id: "p",
      truckId: "t",
      date: "2026-12-21",
      parkingName: "Saverne",
      parkingAddress: null,
      parkingCoords: null,
      parkingGuarded: true,
      moreParkings: [{ name: null, address: null, coords: "48.7, 7.3", guarded: false }],
      pauseHours: 11,
      arrivalTime: null,
      arrivalStopId: null,
      ref: null,
      info: null,
      alarmAt: null,
      alarmId: null,
      sentAt: null,
    });
    expect(d).toMatchObject({
      parkings: [{ name: "Saverne", address: "", coords: "", guarded: true }, { name: "", coords: "48.7, 7.3" }],
      pauseHours: 11, alarmAt: "" });
  });
});

describe("saved parkings", () => {
  const saved = (over: Partial<SavedParking>): SavedParking => ({
    id: "s1", name: "", address: null, coords: null, guarded: false, fee: null, kind: "PARKING", ...over,
  });
  const list = [saved({ name: "Shell (48.811, 6.538)" }), saved({ id: "s2", name: "Aire de Verlaine", coords: "50.6, 5.3" })];
  it("finds by words in any order and by coordinates", () => {
    expect(searchSaved(list, "")).toHaveLength(2);
    expect(searchSaved(list, "verlaine AIRE").map((p) => p.id)).toEqual(["s2"]);
    expect(searchSaved(list, "50.6").map((p) => p.id)).toEqual(["s2"]);
    expect(searchSaved(list, "bp")).toEqual([]);
  });
  it("adds days across a month and a year", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
});
