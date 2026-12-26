import { describe, expect, it } from "vitest";
import { legsOfRows, planDrive } from "@/lib/driving-time";

describe("planDrive", () => {
  it.each([
    // minutes, already driven, breaks, rests, total
    [0, 0, 0, 0, 0],
    [230, 0, 0, 0, 230],
    [270, 0, 0, 0, 270], // arrives before the break is due
    [271, 0, 1, 0, 316],
    [540, 0, 1, 0, 585],
    [541, 0, 1, 1, 1246],
    [1000, 0, 2, 1, 1750],
    [60, 540, 0, 1, 720], // the day is used up: rest first
    [100, 240, 1, 0, 145],
    [100, 270, 0, 0, 100], // 4.5 h, but the break was surely made by now
  ])("%i min after %i: %i breaks, %i rests", (minutes, driven, breaks, rests, total) => {
    expect(planDrive(minutes, driven)).toEqual({ total, breaks, rests });
  });
});

describe("legsOfRows", () => {
  it("skips the first point and those without a place", () => {
    const legs = [
      { km: 100, minutes: 60 },
      { km: 50, minutes: 40 },
    ];
    expect(legsOfRows([true, false, true, true], legs)).toEqual([
      null,
      null,
      { km: 100, minutes: 60, sum: 60 },
      { km: 50, minutes: 40, sum: 100 },
    ]);
    expect(legsOfRows([true, true])).toEqual([null, null]);
  });
});
