import type { TruckStatus } from './types';

/** Order of the picker — workflow order, as on the web (`TRUCK_STATUS_ORDER`). */
export const TRUCK_STATUSES: TruckStatus[] = ['AVAILABLE', 'ON_TRIP', 'REPAIR'];

export interface TruckStatusStyle {
  /** i18n key, e.g. `truckStatus.REPAIR`. */
  key: string;
  /** Ukrainian fallback when the key is missing. */
  fallback: string;
  /** Badge background (10% tint, like the web's `bg-*-500/10`). */
  bg: string;
  /** Badge text — the web's `text-*-600`. */
  fg: string;
  /** Solid colour for the card's left border and the picker dot. */
  accent: string;
}

/**
 * Truck status → colours, same family as the web's Trucks table:
 * emerald = available, blue = on trip, red = repair. Unknown → available.
 */
export function truckStatusStyle(status: TruckStatus | null | undefined): TruckStatusStyle {
  switch (status) {
    case 'ON_TRIP':
      return { key: 'truckStatus.ON_TRIP', fallback: 'У рейсі', bg: 'rgba(59,130,246,0.12)', fg: '#2563EB', accent: '#3B82F6' };
    case 'REPAIR':
      return { key: 'truckStatus.REPAIR', fallback: 'Ремонт', bg: 'rgba(239,68,68,0.12)', fg: '#DC2626', accent: '#EF4444' };
    case 'AVAILABLE':
    default:
      // Slate: its own hue, apart from the trip statuses (Прийнято is green).
      return { key: 'truckStatus.AVAILABLE', fallback: 'Вільна', bg: 'rgba(100,116,139,0.16)', fg: '#64748B', accent: '#64748B' };
  }
}

/** A truck list with one truck's status replaced (for optimistic updates). */
export function withTruckStatus<T extends { id: string; status: TruckStatus }>(
  trucks: T[] | undefined,
  id: string,
  status: TruckStatus,
): T[] | undefined {
  if (!trucks) return trucks;
  return trucks.map((tr) => (tr.id === id ? { ...tr, status } : tr));
}

// ─── One status line: trip status or «Вільна»; repair is a separate flag ────

export const REPAIR_COLOR = { fg: '#DC2626', accent: '#EF4444', tint: 'rgba(239,68,68,0.10)', border: 'rgba(239,68,68,0.45)' };

/** Truck is marked as under repair (Truck.status = REPAIR, toggled from the badge). */
export const isRepair = (truck: { status?: TruckStatus | null }) => truck.status === 'REPAIR';

/** Repair toggle → the status to save (off = AVAILABLE; ON_TRIP is no longer used). */
export const repairToggleStatus = (truck: { status?: TruckStatus | null }): TruckStatus =>
  isRepair(truck) ? 'AVAILABLE' : 'REPAIR';
