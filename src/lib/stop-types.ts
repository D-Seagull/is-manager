import type { Ionicons } from '@expo/vector-icons';
import type { TFunction } from 'i18next';

import type { StopType } from '@/lib/types';

/**
 * How each kind of trip stop looks — one place for every screen (trip header,
 * trips list, a truck's trips, the trip form), same colours as the web and the
 * driver app. A type a newer server sends that this build doesn't know falls
 * back to the WAYPOINT look instead of an empty colour / icon.
 */
export const STOP_TYPES: StopType[] = ['LOADING', 'UNLOADING', 'WAYPOINT', 'PARKING', 'CROSSING'];

const COLOR: Record<StopType, string> = {
  LOADING: '#10B981',
  UNLOADING: '#EF4444',
  WAYPOINT: '#F59E0B',
  PARKING: '#6366F1',
  CROSSING: '#0EA5E9',
};

const ICON: Record<StopType, keyof typeof Ionicons.glyphMap> = {
  LOADING: 'ellipse-outline',
  UNLOADING: 'location',
  WAYPOINT: 'flag-outline',
  PARKING: 'bed-outline',
  CROSSING: 'boat-outline',
};

export const stopColor = (type: string): string => COLOR[type as StopType] ?? COLOR.WAYPOINT;
export const stopIcon = (type: string): keyof typeof Ionicons.glyphMap =>
  ICON[type as StopType] ?? ICON.WAYPOINT;

/** Stops that carry their own label in `name` (customs, a parking, a ferry). */
export const hasStopName = (type: string) =>
  type === 'WAYPOINT' || type === 'PARKING' || type === 'CROSSING';

/** The kind of stop, e.g. "Паркінг" — for menus. */
export function stopTypeLabel(type: string, t: TFunction): string {
  switch (type) {
    case 'LOADING':
      return t('trip.stops.loading', 'Завантаження');
    case 'UNLOADING':
      return t('trip.stops.unloading', 'Розвантаження');
    case 'PARKING':
      return t('trip.stops.parking', 'Паркінг');
    case 'CROSSING':
      return t('trip.stops.crossing', 'Переправа');
    default:
      return t('trip.stops.waypoint', 'Додаткова зупинка');
  }
}

/** A stop's heading: "Паркінг: Saverne", "Пором", "Митниця", "Завантаження". */
export function stopLabel(s: { type: string; name?: string | null }, t: TFunction): string {
  const name = s.name?.trim();
  if (s.type === 'PARKING') return name ? `${stopTypeLabel('PARKING', t)}: ${name}` : stopTypeLabel('PARKING', t);
  if (hasStopName(s.type) || !COLOR[s.type as StopType]) return name || stopTypeLabel(s.type, t);
  return stopTypeLabel(s.type, t);
}

/** Trip conditions (fixed keys; the server drops unknown ones). */
export const TRIP_CONDITIONS = ['ADR', 'TEMPERATURE', 'PALLET_EXCHANGE', 'STRAPS'] as const;
export type TripCondition = (typeof TRIP_CONDITIONS)[number];

/**
 * Toggle one condition, keeping keys this build doesn't know (a newer server
 * may have added them) so saving the trip never drops them.
 */
export function toggleCondition(values: readonly string[], key: TripCondition): string[] {
  return values.includes(key) ? values.filter((v) => v !== key) : [...values, key];
}

/**
 * The end date to send for a stop: only a parking runs overnight, and only an
 * end date after the start date means anything — otherwise none (same day).
 */
export function overnightEndDate(s: { type: string; windowDate?: string | null; windowEndDate?: string | null }) {
  return s.type === 'PARKING' && s.windowEndDate && s.windowDate && s.windowEndDate > s.windowDate
    ? s.windowEndDate
    : undefined;
}

export const knownConditions = (values: readonly string[] | null | undefined): TripCondition[] =>
  TRIP_CONDITIONS.filter((c) => (values ?? []).includes(c));
