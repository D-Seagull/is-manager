import { describe, it, expect } from "vitest";
import { sortMyTrucks, matchesMyTruck, withLastMessageAt, idleTruckIdForDriver } from '../my-trucks-order';

describe("sortMyTrucks", () => {
  it("puts the newest message first, no-message trucks last by plate", () => {
    const list = [
      { plate: "B2", lastMessageAt: null },
      { plate: "A1", lastMessageAt: "2026-12-01T10:00:00Z" },
      { plate: "A10", lastMessageAt: null },
      { plate: "C3", lastMessageAt: "2026-12-02T10:00:00Z" },
      { plate: "A9" },
    ];
    expect(sortMyTrucks(list).map((t) => t.plate)).toEqual(["C3", "A1", "A9", "A10", "B2"]);
  });
  it("does not mutate the input", () => {
    const list = [{ plate: "B" }, { plate: "A" }];
    sortMyTrucks(list);
    expect(list[0].plate).toBe("B");
  });
});

describe("matchesMyTruck", () => {
  const truck = {
    plate: "WX 123AB",
    currentDriver: { firstName: "Іван", lastName: "Петренко", phone: "+49 170 1234567" },
    trips: [{ orderNumber: "ORD-77" }],
  };
  it("empty query matches", () => expect(matchesMyTruck(truck, "  ")).toBe(true));
  it("matches plate, driver, order number case-insensitively", () => {
    expect(matchesMyTruck(truck, "wx 123")).toBe(true);
    expect(matchesMyTruck(truck, "петренко")).toBe(true);
    expect(matchesMyTruck(truck, "іван пет")).toBe(true);
    expect(matchesMyTruck(truck, "ord-77")).toBe(true);
  });
  it("matches phone by digits ignoring spaces and plus", () => {
    expect(matchesMyTruck(truck, "+491701234")).toBe(true);
    expect(matchesMyTruck(truck, "170 123")).toBe(true);
  });
  it("rejects others and tolerates missing driver/trips", () => {
    expect(matchesMyTruck(truck, "zzz")).toBe(false);
    expect(matchesMyTruck({ plate: "A1" }, "A1")).toBe(true);
    expect(matchesMyTruck({ plate: "A1" }, "999")).toBe(false);
  });
});

describe("withLastMessageAt", () => {
  const t = [{ id: "1", lastMessageAt: "2026-12-02T00:00:00Z" }, { id: "2", lastMessageAt: null }];
  it("raises, never lowers", () => {
    expect(withLastMessageAt(t, "2", "2026-12-03T00:00:00Z")![1].lastMessageAt).toBe("2026-12-03T00:00:00Z");
    expect(withLastMessageAt(t, "1", "2026-12-01T00:00:00Z")![0].lastMessageAt).toBe("2026-12-02T00:00:00Z");
  });
  it("handles undefined cache", () => expect(withLastMessageAt(undefined, "1", "x")).toBeUndefined());
});

describe("idleTruckIdForDriver", () => {
  const trucks = [
    { id: "t1", currentDriver: { id: "d1" }, trips: [] },
    { id: "t2", currentDriver: { id: "d2" }, trips: [{}] },
  ];
  it("finds the truck of a driver without a trip", () => {
    expect(idleTruckIdForDriver(trucks, "d1")).toBe("t1");
  });
  it("ignores a driver whose truck has a trip, unknown peers and empty input", () => {
    expect(idleTruckIdForDriver(trucks, "d2")).toBeUndefined();
    expect(idleTruckIdForDriver(trucks, "x")).toBeUndefined();
    expect(idleTruckIdForDriver(undefined, "d1")).toBeUndefined();
  });
});
