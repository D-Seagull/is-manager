import { describe, expect, it } from "vitest";
import type { CompanyUser } from "@/hooks/use-company-users";
import type { BoardTruck } from "@/lib/planner";
import { defaultPick, groupByManager, pickablePeople, truckStats, trucksInPick } from "@/lib/planner-scope";

const truck = (id: string, manager: string | null, over: Partial<BoardTruck> = {}): BoardTruck => ({
  id,
  plate: id,
  column: "FREE",
  manager: manager ? { id: manager, firstName: manager, lastName: null } : null,
  driver: null,
  trip: null,
  queued: 0,
  lastDelivery: null,
  lastMessage: null,
  ...over,
});

const trucks = [truck("1", "zoe"), truck("2", null), truck("3", "me"), truck("4", "ann"), truck("5", "other")];
const team = [{ id: "ann" }, { id: "zoe" }];
const ids = (list: BoardTruck[]) => list.map((x) => x.id);

describe("planner scope", () => {
  it("cuts the company's trucks to mine, the team's or everyone's", () => {
    const pick = (scope: "my" | "team" | "all", managerId: string | null = null) =>
      ids(trucksInPick(trucks, { scope, managerId }, "me", team));
    expect(pick("my")).toEqual(["3"]);
    expect(pick("team")).toEqual(["1", "3", "4"]);
    expect(pick("team", "ann")).toEqual(["4"]);
    expect(pick("all")).toEqual(["1", "2", "3", "4", "5"]);
    // A manager outside the team isn't reachable through it.
    expect(pick("team", "other")).toEqual([]);
  });

  it("groups by manager: me, then by name, without a manager last", () => {
    expect(groupByManager(trucks, "me").map((g) => [g.id, g.name])).toEqual([
      ["me", null],
      ["ann", "ann"],
      ["other", "other"],
      ["zoe", "zoe"],
      [null, null],
    ]);
  });

  it("counts free and late trucks, not those in repair", () => {
    const trip = { id: "t", title: "", status: "ON_WAY" as const, orderNumber: null, nextStop: null, late: true };
    expect(truckStats([truck("a", null), truck("b", null, { repair: true }), truck("c", null, { trip })])).toEqual({
      total: 3,
      free: 1,
      late: 1,
    });
  });
});

describe("a lead's choices", () => {
  const person = (id: string, isActive = true) => ({ id, firstName: id, lastName: null, isActive }) as CompanyUser;
  it("opens on own trucks, on everyone's without any", () => {
    expect(defaultPick([truck("a", "me")], true, "me").scope).toBe("my");
    expect(defaultPick([truck("a", "x")], true, "me").scope).toBe("all");
    expect(defaultPick([], false, "me").scope).toBe("my");
  });
  it("lists me first, then by name; one who left only with trucks", () => {
    const trucks = [truck("1", "me"), truck("2", "zoe"), truck("3", "left")];
    const people = pickablePeople([person("zoe"), person("ann"), person("left", false), person("gone", false)], trucks, "me", "Me");
    expect(people.map((p) => [p.name, p.trucks.length])).toEqual([["Me", 1], ["ann", 0], ["left", 1], ["zoe", 1]]);
  });
});
