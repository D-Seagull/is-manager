import { describe, expect, it } from 'vitest';

import {
  FREE_BADGE,
  isRepair,
  repairToggleStatus,
  TRUCK_STATUSES,
  truckBadge,
  truckStatusStyle,
  withTruckStatus,
} from '../truck-status';

describe('truckStatusStyle', () => {
  it('maps each status to its i18n key and web colour family', () => {
    expect(truckStatusStyle('AVAILABLE')).toMatchObject({ key: 'truckStatus.AVAILABLE', fg: '#059669' });
    expect(truckStatusStyle('ON_TRIP')).toMatchObject({ key: 'truckStatus.ON_TRIP', fg: '#2563EB' });
    expect(truckStatusStyle('REPAIR')).toMatchObject({ key: 'truckStatus.REPAIR', fg: '#DC2626' });
  });

  it('falls back to available for a missing status', () => {
    expect(truckStatusStyle(undefined).key).toBe('truckStatus.AVAILABLE');
    expect(truckStatusStyle(null).key).toBe('truckStatus.AVAILABLE');
  });

  it('gives every status a distinct accent', () => {
    const accents = TRUCK_STATUSES.map((s) => truckStatusStyle(s).accent);
    expect(new Set(accents).size).toBe(TRUCK_STATUSES.length);
  });
});

describe('TRUCK_STATUSES', () => {
  it('keeps the web picker order', () => {
    expect(TRUCK_STATUSES).toEqual(['AVAILABLE', 'ON_TRIP', 'REPAIR']);
  });
});

describe('withTruckStatus', () => {
  const list = [
    { id: 'a', status: 'AVAILABLE' as const, plate: 'A1' },
    { id: 'b', status: 'ON_TRIP' as const, plate: 'B1' },
  ];

  it('changes only the matching truck', () => {
    const next = withTruckStatus(list, 'b', 'REPAIR');
    expect(next).toEqual([
      { id: 'a', status: 'AVAILABLE', plate: 'A1' },
      { id: 'b', status: 'REPAIR', plate: 'B1' },
    ]);
    expect(next?.[0]).toBe(list[0]);
  });

  it('leaves an empty cache alone', () => {
    expect(withTruckStatus(undefined, 'a', 'REPAIR')).toBeUndefined();
  });
});

describe('truckBadge / repair', () => {
  it('shows the trip status in its colour, «Вільна» without a trip', () => {
    expect(truckBadge({ trips: [{ status: 'ON_WAY' }] })).toMatchObject({ key: 'tripStatus.ON_WAY', fg: '#A16207' });
    expect(truckBadge({ trips: [] })).toBe(FREE_BADGE);
    expect(truckBadge({})).toBe(FREE_BADGE);
  });

  it('toggles repair on and off (off = AVAILABLE, also from legacy ON_TRIP)', () => {
    expect(repairToggleStatus({ status: 'REPAIR' })).toBe('AVAILABLE');
    expect(repairToggleStatus({ status: 'AVAILABLE' })).toBe('REPAIR');
    expect(repairToggleStatus({ status: 'ON_TRIP' })).toBe('REPAIR');
    expect(isRepair({ status: 'ON_TRIP' })).toBe(false);
  });
});
