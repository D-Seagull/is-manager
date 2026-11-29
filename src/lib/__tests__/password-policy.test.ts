import { describe, expect, it } from 'vitest';

import { checkNewPassword, PASSWORD_MIN_LENGTH } from '../password-policy';

describe('checkNewPassword', () => {
  it('rejects a password shorter than the policy', () => {
    const short = 'a'.repeat(PASSWORD_MIN_LENGTH - 1);
    expect(checkNewPassword(short, short)).toBe('short');
  });

  it('rejects a confirmation that differs', () => {
    expect(checkNewPassword('long-enough-1', 'long-enough-2')).toBe('mismatch');
  });

  it('accepts a long enough, matching password', () => {
    const ok = 'a'.repeat(PASSWORD_MIN_LENGTH);
    expect(checkNewPassword(ok, ok)).toBeNull();
  });
});
