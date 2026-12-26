import type { TFunction } from 'i18next';

import { formatStopWindow } from '@/lib/format';
import type { CalendarTrip } from '@/lib/planner-calendar';
import { stopLabel } from '@/lib/stop-types';
import type { TripStop } from '@/lib/types';

/** What the server answers after moving a trip's dates: the moved stops and whom to tell. */
export interface ShiftedTrip {
  id: string;
  title: string;
  orderNumber: string | null;
  driverId: string;
  managerId: string;
  stops: TripStop[];
}

/** The driver's chat message about the new dates, in the dispatcher's language (as on the web). */
export function composeShiftMessage(trip: ShiftedTrip, t: TFunction): string {
  const name = `${trip.title}${trip.orderNumber ? ` (№ ${trip.orderNumber})` : ''}`;
  return [
    `${t('planner.shift.message')}: ${name}`,
    ...trip.stops.map((s) =>
      [`${stopLabel(s, t)}: ${formatStopWindow(s)}`, s.address?.trim()].filter(Boolean).join(' · '),
    ),
  ].join('\n');
}

export interface DateChange {
  id: string;
  type: string;
  name: string | null;
  from: string;
  to: string;
}

/** The stops whose date moves, old and new "DD.MM". */
export function dateChanges(trip: CalendarTrip, moved: CalendarTrip): DateChange[] {
  const day = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}`;
  return moved.stops.flatMap((s, i) => {
    const old = trip.stops[i]?.windowDate;
    return old && s.windowDate && s.windowDate !== old
      ? [{ id: s.id, type: s.type, name: s.name, from: day(old), to: day(s.windowDate) }]
      : [];
  });
}
