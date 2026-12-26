import { stopKind, type StopKind } from '@/lib/planner-calendar';

/** What a point of the route looks like on the map and in its list. */
export type MapMark = StopKind | 'parking' | 'crossing' | 'truck' | 'new';

export function markOf(stop: Parameters<typeof stopKind>[0]): MapMark {
  if (stop.type === 'PARKING') return 'parking';
  if (stop.type === 'CROSSING') return 'crossing';
  return stopKind(stop);
}
