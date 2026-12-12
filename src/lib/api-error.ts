import { isAxiosError } from 'axios';

/**
 * The text to show for a failed API call — always a string.
 *
 * The backend's error body is not one shape: `message` can be a string, an
 * array (class-validator) or, once the i18n filter has translated it, an
 * object `{ message: string | string[] }` (e.g. every 401 / 403 / 429).
 * Rendering that object in <Text> crashes the app (seen in IS Driver's
 * sign-in on iOS, 2026-12-12). Untranslated "errors.*" keys get the fallback.
 */
export function apiErrorMessage(err: unknown, fallback: string): string {
  if (!isAxiosError(err)) return fallback;
  const text = pickText((err.response?.data as { message?: unknown } | undefined)?.message);
  return text && !text.startsWith('errors.') ? text : fallback;
}

function pickText(value: unknown, depth = 0): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (Array.isArray(value)) return pickText(value[0], depth + 1);
  if (value && typeof value === 'object' && depth < 3) {
    return pickText((value as { message?: unknown }).message, depth + 1);
  }
  return null;
}
