import { describe, it, expect } from 'vitest';
import { currentTrip } from '../trip-order';
import { lastFinishedTrip } from '../no-trip';

const mk = (id: string, status: string, deletedAt: string | null = null, updatedAt = '2026-12-01T00:00:00.000Z') => ({
  id,
  status: status as never,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt,
  deletedAt,
});

describe('deleted trips are never live', () => {
  it('currentTrip skips a deleted in-progress trip', () => {
    expect(currentTrip([mk('gone', 'ON_WAY', '2026-12-10T00:00:00.000Z'), mk('next', 'ASSIGNED')])?.id).toBe('next');
  });
  it('currentTrip is null when only deleted trips are open', () => {
    expect(currentTrip([mk('gone', 'ASSIGNED', '2026-12-10T00:00:00.000Z')])).toBeNull();
  });
  it('lastFinishedTrip ignores a deleted delivered trip', () => {
    const trips = [
      mk('old', 'DELIVERED', null, '2026-11-01T00:00:00.000Z'),
      mk('newer-deleted', 'DELIVERED', '2026-12-06T00:00:00.000Z', '2026-12-05T00:00:00.000Z'),
    ];
    expect(lastFinishedTrip(trips)?.id).toBe('old');
  });
});
