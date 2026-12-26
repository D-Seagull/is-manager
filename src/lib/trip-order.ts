import type { Trip } from '@/lib/types';

/**
 * Which open trip of a truck is the one in progress — mirrors the backend's
 * `trip-order.ts`: furthest along first, then the OLDEST within a status
 * (loads are done in the order given). Every other open trip is "queued"
 * (listed under В черзі; its chat can still be opened).
 */
const PROGRESS_RANK: Record<string, number> = {
  LOADED: 5,
  ON_SITE: 4,
  ON_WAY: 3,
  ACCEPTED: 2,
  ASSIGNED: 1,
};
function progressRank(trip: Pick<Trip, 'status' | 'atUnloading'>): number {
  if (trip.status === 'ON_SITE' && trip.atUnloading) return 6;
  return PROGRESS_RANK[trip.status] ?? 0;
}

export function currentTrip<T extends Pick<Trip, 'status' | 'atUnloading' | 'createdAt' | 'deletedAt'>>(
  trips: T[],
): T | null {
  // A deleted trip is never the current one.
  const open = trips.filter((tr) => tr.status !== 'DELIVERED' && !tr.deletedAt);
  open.sort((a, b) => {
    const byStatus = progressRank(b) - progressRank(a);
    if (byStatus !== 0) return byStatus;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
  return open[0] ?? null;
}
