/**
 * A driver's number is their sign-in, so it must be complete: "+", the country
 * code, the number. Typed spaces / dashes / dots / parens are dropped. Null
 * when it isn't such a number — a missing "+48" would otherwise be stored as
 * a different number, and the SMS code would never reach the driver.
 */
export function toLoginPhone(input: string): string | null {
  const cleaned = input.replace(/[\s\-().]/g, '');
  return /^\+[1-9]\d{7,14}$/.test(cleaned) ? cleaned : null;
}
