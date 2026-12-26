import { describe, expect, it } from "vitest";
import type { TripStatus } from "@/constants/trip-status";
import {
  boardMove,
  boardStage,
  isStepBack,
  needAttention,
  orderToSave,
  idleHours,
  columnForStatus,
  loadedAfter,
  flowSteps,
  groupBoard,
  hasOwnOrder,
  matchesBoardTruck,
  placeCard,
  relativeDay,
  windowText,
  type BoardTruck,
} from "@/lib/planner";

const truck = (id: string, over: Partial<BoardTruck> = {}): BoardTruck => ({
  id,
  plate: id,
  column: "FREE",
  manager: null,
  driver: { id: `d-${id}`, firstName: "Олег", lastName: "Коваль", avatar: null },
  trip: null,
  queued: 0,
  lastDelivery: null,
  lastMessage: null,
  ...over,
});

const trip = (late = false) => ({
  id: "t",
  title: "Poznań → Milano",
  status: "ON_WAY" as const,
  orderNumber: "ZL 1546574",
  nextStop: null,
  late,
});

describe("planner board", () => {
  it("searches plate, driver, trip title and order number, spaces ignored", () => {
    const t = truck("WGM 4821K", { trip: trip() });
    expect(matchesBoardTruck(t, "wgm4821")).toBe(true);
    expect(matchesBoardTruck(t, "олег ков")).toBe(true);
    expect(matchesBoardTruck(t, "milano")).toBe(true);
    expect(matchesBoardTruck(t, "1546574")).toBe(true);
    expect(matchesBoardTruck(t, "rotterdam")).toBe(false);
  });

  it("groups by column, late first, then unread, then plate", () => {
    const trucks = [
      truck("C", { column: "LOADING", trip: trip() }),
      truck("B", { column: "LOADING", trip: trip() }),
      truck("A", { column: "LOADING", trip: trip() }),
      truck("Z", { column: "LOADING", trip: trip(true) }),
      truck("F"),
    ];
    const unread = (t: BoardTruck) => (t.id === "C" ? 2 : 0);
    const g = groupBoard(trucks, "", unread);
    expect(g.LOADING.map((t) => t.id)).toEqual(["Z", "C", "A", "B"]);
    expect(g.FREE.map((t) => t.id)).toEqual(["F"]);
    expect(g.UNLOADING).toEqual([]);
  });

  it("names today / tomorrow / yesterday from the board clock", () => {
    const now = "2026-12-31 23:10";
    expect(relativeDay("2026-12-31", now)).toBe("today");
    expect(relativeDay("2027-01-01", now)).toBe("tomorrow");
    expect(relativeDay("2026-12-30", now)).toBe("yesterday");
    expect(relativeDay("2027-01-05", now)).toBeNull();
  });

  it("prints a time window", () => {
    expect(windowText({ windowStart: "08:00", windowEnd: "10:00" })).toBe("08:00–10:00");
    expect(windowText({ windowStart: "08:00", windowEnd: null })).toBe("08:00");
    expect(windowText({ windowStart: null, windowEnd: null })).toBe("");
  });

  it("maps a drop between columns to a status or the new-task form", () => {
    const at = (column: BoardTruck["column"], scheduled = false) => ({ column, scheduled });
    expect(boardMove(at("FREE"), "LOADING")).toEqual({ kind: "newTask" });
    expect(boardMove(at("FREE"), "UNLOADING")).toBeNull();
    expect(boardMove(at("LOADING"), "LOADING")).toBeNull();
    expect(boardMove(at("LOADING"), "UNLOADING")).toEqual({ kind: "status", status: "LOADED", backward: false });
    expect(boardMove(at("UNLOADING"), "FREE")).toEqual({ kind: "status", status: "DELIVERED", backward: false });
    expect(boardMove(at("UNLOADING"), "LOADING")).toBeNull();
  });

  it("puts a truck in and out of Запланована without touching its trip", () => {
    expect(boardMove({ column: "LOADING" }, "SCHEDULED")).toEqual({ kind: "schedule" });
    expect(boardMove({ column: "FREE" }, "SCHEDULED")).toEqual({ kind: "schedule" });
    expect(boardMove({ column: "LOADING", scheduled: true }, "SCHEDULED")).toBeNull();
    expect(boardMove({ column: "LOADING", scheduled: true }, "LOADING")).toEqual({ kind: "unschedule" });
    expect(boardMove({ column: "LOADING", scheduled: true }, "UNLOADING")).toEqual({
      kind: "status",
      status: "LOADED",
      backward: false,
      unschedule: true,
    });
    expect(boardMove({ column: "FREE", scheduled: true }, "LOADING")).toEqual({ kind: "newTask", unschedule: true });
    expect(boardMove({ column: "FREE", scheduled: true }, "UNLOADING")).toBeNull();
  });

  it("shows a planned truck in Запланована, whatever its trip", () => {
    const cols = groupBoard([truck("a", { column: "LOADING", scheduled: true }), truck("b", { column: "LOADING" })], "");
    expect(cols.SCHEDULED.map((t) => t.id)).toEqual(["a"]);
    expect(cols.LOADING.map((t) => t.id)).toEqual(["b"]);
  });

  it("keeps a loaded trip on the unloading side when it is on the road again", () => {
    expect(columnForStatus("ON_WAY", true)).toBe("UNLOADING");
    expect(columnForStatus("ON_SITE", true)).toBe("UNLOADING");
    expect(columnForStatus("ON_WAY")).toBe("LOADING");
    expect(loadedAfter("LOADED")).toBe(true);
    expect(loadedAfter("ON_WAY", true)).toBe(true);
    expect(loadedAfter("ACCEPTED", true)).toBe(false);
  });

  it("puts the order's way on fixed steps from the start", () => {
    const ev = (to: TripStatus, at = "t") => ({ to, at });
    const state = (r: ReturnType<typeof flowSteps>) => r.map((s) => s.state[0]).join("");
    const fresh = flowSteps({ createdAt: "c", events: [] });
    expect(state(fresh)).toBe("caaaaaaa");
    expect(fresh[0].at).toBe("c");
    // after loading, "on the road" is the road to unloading
    const r = flowSteps({ createdAt: "c", events: [ev("ON_WAY", "1"), ev("LOADED", "2"), ev("ON_WAY", "3")] });
    expect(state(r)).toBe("dddddcaa");
    expect(r.map((s) => s.at)).toEqual(["c", null, "1", null, "2", "3", null, null]);
    // a step back clears what came after it
    const back = flowSteps({ createdAt: "c", events: [ev("ON_WAY"), ev("LOADED"), ev("ACCEPTED", "9")] });
    expect(state(back)).toBe("dcaaaaaa");
    expect(back[4].at).toBeNull();
  });
});

describe("repair column", () => {
  it("holds trucks under repair with no trip; one on a trip stays with the trip", () => {
    const cols = groupBoard(
      [truck("a", { column: "FREE", repair: true, scheduled: true }), truck("b", { column: "LOADING", repair: true })],
      "",
    );
    expect(cols.REPAIR.map((t) => t.id)).toEqual(["a"]);
    expect(cols.LOADING.map((t) => t.id)).toEqual(["b"]);
  });

  it("marks on the way in, clears only towards Free", () => {
    expect(boardMove({ column: "FREE" }, "REPAIR")).toEqual({ kind: "repair" });
    expect(boardMove({ column: "LOADING" }, "REPAIR")).toEqual({ kind: "repair" });
    expect(boardMove({ column: "LOADING", repair: true }, "REPAIR")).toBeNull();
    const inRepair = { column: "FREE" as const, repair: true };
    expect(boardMove(inRepair, "FREE")).toEqual({ kind: "repaired" });
    expect(boardMove({ ...inRepair, scheduled: true }, "FREE")).toEqual({ kind: "repaired", unschedule: true });
    expect(boardMove(inRepair, "LOADING")).toBeNull();
    expect(boardMove(inRepair, "SCHEDULED")).toBeNull();
  });
});

describe("my own card order", () => {
  const pinned = (id: string, position: number, column: "FREE" | "LOADING" = "FREE") =>
    truck(id, { column: "FREE", pin: { column, position } });
  const ids = (list: { id: string }[]) => list.map((t) => t.id);

  it("placed cards come first in my order, the rest stays automatic", () => {
    const g = groupBoard([truck("a", { column: "FREE" }), pinned("c", 1), pinned("d", 0), truck("b", { column: "FREE" })], "");
    expect(ids(g.FREE)).toEqual(["d", "c", "a", "b"]);
    expect(hasOwnOrder(g.FREE, "FREE")).toBe(true);
  });

  it("a place in another column doesn't count", () => {
    const g = groupBoard([truck("a", { column: "FREE" }), pinned("b", 0, "LOADING")], "");
    expect(ids(g.FREE)).toEqual(["a", "b"]);
    expect(hasOwnOrder(g.FREE, "FREE")).toBe(false);
  });

  it("dropping on top places only that card", () => {
    const col = ["a", "b", "c"].map((id) => truck(id, { column: "FREE" }));
    expect(placeCard(col, "FREE", "c", "a", "before")).toEqual(["c"]);
  });

  it("dropping lower keeps the cards above in place, and earlier placed ones", () => {
    const col = ["a", "b", "c", "d"].map((id) => truck(id, { column: "FREE" }));
    expect(placeCard(col, "FREE", "a", "b", "after")).toEqual(["b", "a"]);
    const some = [pinned("a", 0), pinned("b", 1), truck("c", { column: "FREE" })];
    expect(placeCard(some, "FREE", "c", "a", "before")).toEqual(["c", "a", "b"]);
    expect(placeCard(some, "FREE", "a", "gone", "after")).toEqual([]);
  });
});


describe("idleHours", () => {
  const now = "2026-12-26 12:00";
  const since = (local: string) => ({ address: null, at: new Date(local).toISOString() });

  it("counts from the last delivery, from two hours on", () => {
    expect(idleHours(truck("a", { lastDelivery: since("2026-12-26T10:01:00") }), now)).toBeNull();
    expect(idleHours(truck("a", { lastDelivery: since("2026-12-26T10:00:00") }), now)).toBe(2);
    expect(idleHours(truck("a", { lastDelivery: since("2026-12-23T11:00:00") }), now)).toBe(73);
  });

  it("is quiet for a truck in repair or with no trip behind it", () => {
    expect(idleHours(truck("a", { repair: true, lastDelivery: since("2026-12-20T10:00:00") }), now)).toBeNull();
    expect(idleHours(truck("a", { lastDelivery: null }), now)).toBeNull();
  });
});

describe("the phone's seven stages", () => {
  it("names the place by the load", () => {
    expect(boardStage({ status: "ON_SITE" })).toBe("ON_SITE");
    expect(boardStage({ status: "ON_SITE", loaded: true })).toBe("ON_SITE_UNLOADING");
    expect(boardStage({ status: "ON_WAY", loaded: true })).toBe("ON_WAY");
  });
  it("tells a step back from a step on", () => {
    const loaded = { status: "LOADED" as TripStatus, loaded: true };
    expect(isStepBack(loaded, "ON_SITE")).toBe(true);
    expect(isStepBack(loaded, "ACCEPTED")).toBe(true);
    expect(isStepBack(loaded, "ON_SITE_UNLOADING")).toBe(false);
    expect(isStepBack({ status: "ON_SITE" }, "LOADED")).toBe(false);
    expect(isStepBack({ status: "ON_SITE" }, "ON_WAY")).toBe(true);
    expect(isStepBack({ status: "DELIVERED", loaded: true }, "LOADED")).toBe(true);
  });
  it("counts trucks that need attention once", () => {
    const now = "2026-01-12 12:00";
    const free = truck("a", { lastDelivery: { address: null, at: "2026-01-12T05:00:00" } });
    const fresh = truck("b", { lastDelivery: { address: null, at: "2026-01-12T11:30:00" } });
    const late = truck("c", {
      column: "LOADING",
      trip: { id: "t", title: "", status: "ON_WAY", orderNumber: null, nextStop: null, late: true },
    });
    expect(needAttention({ now, trucks: [free, fresh, late] })).toBe(2);
  });
  it("takes 'at unloading' as loaded in the history", () => {
    const steps = flowSteps({ createdAt: "a", events: [{ to: "ON_SITE", at: "b", atUnloading: true }] });
    expect(steps.find((s) => s.state === "current")?.step).toBe("AT_UNLOADING");
  });
});

describe("orderToSave", () => {
  const cards = ["a", "b", "c", "d"].map((id) => truck(id, { column: "FREE" }));
  it("keeps places down to the lowest card out of its place", () => {
    expect(orderToSave(cards, ["a", "b", "c", "d"], "FREE")).toBeNull();
    expect(orderToSave(cards, ["b", "a", "c", "d"], "FREE")).toEqual(["b", "a"]);
    expect(orderToSave(cards, ["a", "c", "b", "d"], "FREE")).toEqual(["a", "c", "b"]);
  });
  it("doesn't lose cards placed earlier below", () => {
    const some = cards.map((x, i) => (i < 3 ? { ...x, pin: { column: "FREE" as const, position: i } } : x));
    expect(orderToSave(some, ["b", "a", "c", "d"], "FREE")).toEqual(["b", "a", "c"]);
  });
});
