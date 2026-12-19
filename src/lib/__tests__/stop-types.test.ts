import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';

import { knownConditions, stopColor, stopIcon, stopLabel } from '@/lib/stop-types';

// Returns the fallback text, like i18next with no resources loaded.
const t = ((_key: string, fallback?: string) => fallback ?? _key) as unknown as TFunction;

describe('stop types', () => {
  it('labels a parking with its name, a crossing by its kind', () => {
    expect(stopLabel({ type: 'PARKING', name: 'Saverne' }, t)).toBe('Паркінг: Saverne');
    expect(stopLabel({ type: 'PARKING', name: null }, t)).toBe('Паркінг');
    expect(stopLabel({ type: 'CROSSING', name: 'Пором' }, t)).toBe('Пором');
    expect(stopLabel({ type: 'LOADING', name: 'ignored' }, t)).toBe('Завантаження');
  });

  it('falls back to the waypoint look for a type it does not know', () => {
    expect(stopColor('SOMETHING_NEW')).toBe(stopColor('WAYPOINT'));
    expect(stopIcon('SOMETHING_NEW')).toBe(stopIcon('WAYPOINT'));
    expect(stopLabel({ type: 'SOMETHING_NEW', name: 'Ваги' }, t)).toBe('Ваги');
  });

  it('keeps only known conditions, in the fixed order', () => {
    expect(knownConditions(['STRAPS', 'NOPE', 'ADR'])).toEqual(['ADR', 'STRAPS']);
    expect(knownConditions(undefined)).toEqual([]);
  });
});
