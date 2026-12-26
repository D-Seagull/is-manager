import type { CompanyUser } from '@/hooks/use-company-users';
import { fullName } from '@/lib/format';
import type { BoardTruck } from '@/lib/planner';

/** Whose trucks the planner shows; `managerId` = one person of the scope. */
export interface PlannerPick {
  scope: 'my' | 'team' | 'all';
  managerId: string | null;
}

/** The managers a teamlead leads. */
export const teamOf = (managers: CompanyUser[], leadId: string | undefined) =>
  managers.filter((m) => !!leadId && m.teamleadId === leadId);

/** The company's trucks cut down to a pick (same rule as the server's scope). */
export function trucksInPick(
  trucks: BoardTruck[],
  { scope, managerId }: PlannerPick,
  meId: string | undefined,
  team: Pick<CompanyUser, 'id'>[],
): BoardTruck[] {
  const ids = new Set(scope === 'my' ? [meId] : [meId, ...team.map((m) => m.id)]);
  return trucks.filter(
    (x) => (scope === 'all' || ids.has(x.manager?.id)) && (!managerId || x.manager?.id === managerId),
  );
}

export interface ManagerGroup {
  /** null = trucks without a manager. */
  id: string | null;
  /** null = me, or no manager: the caller names them. */
  name: string | null;
  trucks: BoardTruck[];
}

/** Trucks by manager: mine first, the others by name, those without one last. */
export function groupByManager(trucks: BoardTruck[], meId: string | undefined): ManagerGroup[] {
  const groups = new Map<string | null, ManagerGroup>();
  for (const x of trucks) {
    const id = x.manager?.id ?? null;
    const group = groups.get(id) ?? { id, name: x.manager && id !== meId ? fullName(x.manager) : null, trucks: [] };
    group.trucks.push(x);
    groups.set(id, group);
  }
  const rank = (g: ManagerGroup) => (g.id === null ? 2 : g.id === meId ? 0 : 1);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || (a.name ?? '').localeCompare(b.name ?? ''));
}

/** What needs an eye: trucks without a task (not in repair) and late ones. */
export const truckStats = (trucks: BoardTruck[]) => ({
  total: trucks.length,
  free: trucks.filter((x) => !x.trip && !x.repair).length,
  late: trucks.filter((x) => x.trip?.late).length,
});

/** Own trucks first; a lead without any starts from everyone's. */
export const defaultPick = (trucks: BoardTruck[], isLead: boolean, meId: string | undefined): PlannerPick => ({
  scope: !isLead || trucks.some((x) => x.manager?.id === meId) ? 'my' : 'all',
  managerId: null,
});

export interface PlannerPerson {
  id: string;
  name: string;
  trucks: BoardTruck[];
}

/**
 * Whose trucks a lead can narrow the scope to: me first (with trucks of my
 * own), then the others by name; one who left stays only while trucks are
 * still on them.
 */
export function pickablePeople(
  managers: CompanyUser[],
  trucks: BoardTruck[],
  meId: string | undefined,
  meLabel: string,
): PlannerPerson[] {
  const of = (id: string) => trucks.filter((x) => x.manager?.id === id);
  const mine = meId ? of(meId) : [];
  return [
    ...(meId && mine.length > 0 ? [{ id: meId, name: meLabel, trucks: mine }] : []),
    ...managers
      .filter((m) => m.id !== meId)
      .map((m) => ({ id: m.id, name: fullName(m), trucks: of(m.id), isActive: m.isActive }))
      .filter((p) => p.trucks.length > 0 || p.isActive)
      .map(({ id, name, trucks: own }) => ({ id, name, trucks: own }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  ];
}
