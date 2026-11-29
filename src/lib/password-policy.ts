// Mirrors the backend rule (is-fleet-backend/src/auth/password-policy.ts) and
// the web (is-fleet-frontend/src/lib/password-policy.ts).
export const PASSWORD_MIN_LENGTH = 10;

export type PasswordFormError = 'short' | 'mismatch' | null;

/** Client-side check of the change-password form, same rules as on the web. */
export function checkNewPassword(next: string, confirm: string): PasswordFormError {
  if (next.length < PASSWORD_MIN_LENGTH) return 'short';
  if (next !== confirm) return 'mismatch';
  return null;
}
