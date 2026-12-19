/**
 * "My trucks" list like a messenger: the truck whose chat had the newest
 * message is on top; trucks without any message follow, by plate. Unread
 * only highlights a row — it does not change the order.
 */

export interface MyTruckSortable {
  plate: string;
  lastMessageAt?: string | null;
}

const ts = (v?: string | null): number => {
  if (!v) return -Infinity;
  const n = Date.parse(v);
  return Number.isNaN(n) ? -Infinity : n;
};

export function sortMyTrucks<T extends MyTruckSortable>(trucks: T[]): T[] {
  return [...trucks].sort((a, b) => {
    const d = ts(b.lastMessageAt) - ts(a.lastMessageAt);
    // -Infinity - -Infinity is NaN: both without messages → by plate.
    if (d !== 0 && !Number.isNaN(d)) return d;
    return a.plate.localeCompare(b.plate, undefined, { numeric: true });
  });
}

export interface MyTruckSearchable {
  plate: string;
  currentDriver?: {
    firstName?: string | null;
    lastName?: string | null;
    phone?: string | null;
  } | null;
  trips?: { orderNumber?: string | null }[];
}

const digits = (s: string) => s.replace(/\D/g, "");

/** Plate, driver name, driver phone or the active trip's order number. */
export function matchesMyTruck(truck: MyTruckSearchable, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const d = truck.currentDriver;
  const name = [d?.firstName, d?.lastName].filter(Boolean).join(" ").toLowerCase();
  const hay = [
    truck.plate,
    name,
    d?.phone ?? "",
    ...(truck.trips ?? []).map((t) => t.orderNumber ?? ""),
  ].map((s) => s.toLowerCase());
  if (hay.some((s) => s.includes(q))) return true;
  // "+49 170 123" vs "49170123": compare phone digits when the query has some.
  const qd = digits(q);
  return qd.length >= 3 && digits(d?.phone ?? "").includes(qd);
}

/** Raise a truck's last-message time in a cached list (never lowers it). */
export function withLastMessageAt<T extends { id: string; lastMessageAt?: string | null }>(
  trucks: T[] | undefined,
  truckId: string,
  at: string,
): T[] | undefined {
  if (!trucks) return trucks;
  return trucks.map((t) =>
    t.id === truckId && ts(at) > ts(t.lastMessageAt)
      ? { ...t, lastMessageAt: at }
      : t,
  );
}

/**
 * The truck a direct message belongs to in My Trucks: the one this peer
 * drives while it has no trip (its chat is then the DM with the driver).
 */
export function idleTruckIdForDriver(
  trucks: { id: string; currentDriver?: { id: string } | null; trips?: unknown[] }[] | undefined,
  driverId: string | null | undefined,
): string | undefined {
  if (!trucks || !driverId) return undefined;
  return trucks.find((t) => !t.trips?.length && t.currentDriver?.id === driverId)?.id;
}
