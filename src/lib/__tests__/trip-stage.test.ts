import { describe, expect, it } from "vitest";
import { TRIP_STAGES, stageFields, tripStage } from "@/constants/trip-status";
import { currentTrip } from "@/lib/trip-order";

describe("trip stage", () => {
  it("splits ON_SITE by the place, and only ON_SITE", () => {
    expect(tripStage({ status: "ON_SITE" })).toBe("ON_SITE");
    expect(tripStage({ status: "ON_SITE", atUnloading: true })).toBe("ON_SITE_UNLOADING");
    expect(tripStage({ status: "LOADED", atUnloading: true })).toBe("LOADED");
  });

  it("round-trips every stage through the API fields", () => {
    for (const s of TRIP_STAGES) expect(tripStage(stageFields(s))).toBe(s);
  });

  it("a trip at unloading is ahead of one just loaded", () => {
    const res = currentTrip([
      { id: "loaded", status: "LOADED" as const, createdAt: "2026-01-01" },
      { id: "at", status: "ON_SITE" as const, atUnloading: true, createdAt: "2026-01-02" },
    ]);
    expect(res).toMatchObject({ id: "at" });
  });
});
