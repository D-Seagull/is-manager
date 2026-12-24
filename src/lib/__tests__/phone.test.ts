import { describe, expect, it } from 'vitest';

import { toLoginPhone } from '../phone';

describe('toLoginPhone', () => {
  it('drops the formatting people type', () => {
    expect(toLoginPhone(' +48 (500) 111-222 ')).toBe('+48500111222');
    expect(toLoginPhone('+380971234567')).toBe('+380971234567');
  });
  it('refuses a number without a country code, too short / long, or not a number', () => {
    for (const bad of ['', '500111222', '0048500111222', '+0500111222', '+48500', '+48+48500111222', '+1234567890123456', 'call me']) {
      expect(toLoginPhone(bad)).toBeNull();
    }
  });
});
