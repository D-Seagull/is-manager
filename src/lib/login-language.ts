import AsyncStorage from '@react-native-async-storage/async-storage';

import { updateMe, type AppLanguage, type AuthUser, type UILocale } from '@/lib/auth-api';
import { setAppLanguage, type AppLocale } from '@/lib/i18n';

// A language picked on the sign-in screen, not yet saved to the profile. Kept
// until the server has it, so the server value can't switch it straight back.
const PICK_KEY = 'login_language_pick';

/** The manager chose a language before signing in: apply now, save after sign-in. */
export function pickLoginLanguage(locale: AppLocale) {
  setAppLanguage(locale);
  void AsyncStorage.setItem(PICK_KEY, locale.toUpperCase()).catch(() => {});
}

export async function readLoginLanguage(): Promise<UILocale | null> {
  const pick = await AsyncStorage.getItem(PICK_KEY).catch(() => null);
  return pick as UILocale | null;
}

/** Saved, or overridden by a later choice in Settings. */
export async function clearLoginLanguage() {
  await AsyncStorage.removeItem(PICK_KEY).catch(() => {});
}

/**
 * Save the pick to the profile. Returns the fresh user, or null when there was
 * nothing to change or the save failed — then the pick stays for the next launch.
 */
export async function saveLoginLanguage(
  pick: UILocale,
  user: AuthUser,
): Promise<AuthUser | null> {
  try {
    const me =
      user.uiLocale === pick
        ? null
        : await updateMe({
            uiLocale: pick,
            // Same as the picker in Settings: the chat language follows,
            // except German, which is UI-only.
            ...(pick !== 'DE' && { language: pick as AppLanguage }),
          });
    await clearLoginLanguage();
    return me;
  } catch {
    return null;
  }
}
