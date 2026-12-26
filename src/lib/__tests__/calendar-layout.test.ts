import { describe, expect, it } from "vitest";
import { bodySegments, cellLines, cellsHeight, dayWidth, LINE, rangeLabel, windowOf } from "@/lib/calendar-layout";
import type { CalendarBar, CalendarCell, CalendarChip } from "@/lib/planner-calendar";

const cell = (x: Partial<CalendarCell>): CalendarCell => ({
  date: "2026-12-26", bar: null, next: null, chips: [], transit: false, plan: null, memo: null, ...x,
});
const chip = (tripId: string, time = "") => ({ stopId: tripId + time, tripId, time }) as CalendarChip;
const bar = (id: string) => ({ trip: { id } }) as CalendarBar;

describe("calendar layout", () => {
  it("fits whole days on the screen", () => {
    expect(dayWidth("full", 375) * 3).toBeCloseTo(271);
    expect(dayWidth("compact", 375) * 5).toBeCloseTo(271);
    expect(dayWidth("overview", 375) * 10).toBeCloseTo(273);
    expect(dayWidth("full", 50)).toBe(92);
  });

  it("counts the lines a day draws", () => {
    expect(cellLines(cell({}), true)).toBe(0);
    expect(cellLines(cell({ bar: bar("a"), chips: [chip("a", "08:00"), chip("a")] }), true)).toBe(4);
    expect(cellLines(cell({ bar: bar("a"), transit: true }), false)).toBe(1);
    expect(cellLines(cell({ plan: "draft", memo: "x" }), false)).toBe(2);
    // A shared day: each trip in its half, places only.
    expect(cellLines(cell({ bar: bar("a"), next: bar("b"), chips: [chip("a", "08:00"), chip("b"), chip("b", "9")] }), false)).toBe(2);
  });

  it("a row is as high as its fullest day", () => {
    expect(cellsHeight([cell({})], true)).toBe(64);
    expect(cellsHeight([cell({}), cell({ bar: bar("a"), chips: [chip("a", "1"), chip("a", "2")], memo: "m" })], true)).toBe(6 * LINE + 10);
  });

  it("draws a bit more than what is visible, in blocks", () => {
    expect(windowOf(0, 3, 100, 4)).toEqual([0, 7]);
    expect(windowOf(9, 12, 100, 4)).toEqual([4, 19]);
    expect(windowOf(10, 11, 100, 4)).toEqual([4, 15]);
    expect(windowOf(95, 99, 100, 4)).toEqual([88, 99]);
  });
});

describe("bodySegments", () => {
  it("joins a trip's days and halves a shared one", () => {
    const [a, b] = [bar("a"), bar("b")];
    expect(
      bodySegments([cell({}), cell({ bar: a }), cell({ bar: a, next: b }), cell({ bar: b }), cell({})]),
    ).toEqual([
      { bar: a, x0: 1, x1: 2.5 },
      { bar: b, x0: 2.5, x1: 4 },
    ]);
  });
});

describe("rangeLabel", () => {
  const month = (d: string) => ["січ", "лют"][Number(d.slice(5, 7)) - 1];
  it("names the month once, or both, or uses numbers", () => {
    expect(rangeLabel("2027-01-12", "2027-01-14", month)).toBe("12–14 січ");
    expect(rangeLabel("2027-01-30", "2027-02-02", month)).toBe("30 січ – 2 лют");
    expect(rangeLabel("2027-01-30", "2027-02-02", (d) => d.slice(5, 7))).toBe("30.01–02.02");
  });
});
