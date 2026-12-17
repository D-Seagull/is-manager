import type { TruckStatus } from './types';
import { TRIP_STATUS_COLORS, type TripStatus } from '@/constants/trip-status';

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
      return { key: 'truckStatus.AVAILABLE', fallback: 'Вільна', bg: 'rgba(16,185,129,0.12)', fg: '#059669', accent: '#10B981' };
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

export interface TruckBadge {
  /** i18n key + Ukrainian fallback for the label. */
  key: string;
  fallback: string;
  bg: string;
  fg: string;
  border: string;
}

/** «Вільна»: no trip on the truck — neutral grey, like the web's NONE pill. */
export const FREE_BADGE: TruckBadge = {
  key: 'truckStatus.AVAILABLE',
  fallback: 'Вільна',
  bg: 'rgba(107,114,128,0.12)',
  fg: '#4B5563',
  border: 'rgba(107,114,128,0.3)',
};

/**
 * The truck's one status badge: the current trip's status in that status's
 * own colour, or «Вільна» without a trip. Same rule as the web.
 */
export function truckBadge(
  truck: { trips?: { status: TripStatus }[] },
): TruckBadge {
  const trip = truck.trips?.[0];
  if (!trip) return FREE_BADGE;
  const col = TRIP_STATUS_COLORS[trip.status];
  return { key: `tripStatus.${trip.status}`, fallback: trip.status, ...col };
}
