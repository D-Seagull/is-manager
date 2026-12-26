import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import {
  createJSONStorage,
  persist,
  type StateStorage,
} from 'zustand/middleware';

import { configureApiAuth } from '@/lib/api';
import { isSessionRejected, SessionUnreachableError } from '@/lib/session-errors';
import {
  AuthUser,
  fetchMe,
  login,
  refreshTokens,
  revokeRefreshToken,
} from '@/lib/auth-api';
import { followServerUiLocale } from '@/lib/i18n';
import { readLoginLanguage, saveLoginLanguage } from '@/lib/login-language';
import {
  configureSocketAuth,
  disconnectSocket,
  getSocket,
} from '@/lib/socket';

const STORE_KEY = 'auth-storage';
// SecureStore keys holding ONLY the tokens (kept small — SecureStore caps
// values at ~2KB, and the user profile blob with its signed avatar URL would
// blow past that). Keys allow [A-Za-z0-9._-].
const TOKEN_KEY = 'auth_token';
const REFRESH_KEY = 'auth_refresh';
// Token writes also happen in the background on a locked iPhone (silent
// token refresh). The default WHEN_UNLOCKED keychain class refuses them
// ("User interaction is not allowed") and the rotated refresh token is lost
// -> logout on next launch. AFTER_FIRST_UNLOCK is Apple's class for
// background work. Reads don't filter by class, so old items still load and
// pick the new class up on their next write. Android ignores the option.
const KEYCHAIN_WRITE: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};


const isWeb = Platform.OS === 'web';

// Refresh tokens are single-use (rotated on every refresh). If two callers race
// (e.g. the socket reconnect handshake AND an api 401 retry, both firing after
// a 15-min idle), the second would send an already-rotated token and kill the
// session. Dedupe: everyone awaits the same in-flight refresh.
let refreshInFlight: Promise<string | null> | null = null;

// Decode the JWT `exp` (seconds) to tell if the access token is still good.
// Treats an undecodable token as stale so we refresh rather than send garbage.
function accessTokenFresh(token: string | null): boolean {
  if (!token) return false;
  try {
    const part = token.split('.')[1];
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
    const json = globalThis.atob(b64 + pad);
    const exp = (JSON.parse(json) as { exp?: number }).exp;
    // Fresh only if it survives the next 60s — leaves room for the handshake.
    return !!exp && exp * 1000 - Date.now() > 60_000;
  } catch {
    return false;
  }
}

/**
 * Hybrid persisted storage: the sensitive access + refresh tokens live in the
 * OS keychain / keystore (expo-secure-store), while the non-sensitive user
 * profile stays in AsyncStorage. SecureStore isn't available on web, so there
 * we fall back to AsyncStorage-only (the whole blob, tokens included).
 */
const secureAuthStorage: StateStorage = {
  getItem: async (name) => {
    const rest = await AsyncStorage.getItem(name);
    if (isWeb) return rest;
    let token: string | null = null;
    let refreshToken: string | null = null;
    try {
      token = await SecureStore.getItemAsync(TOKEN_KEY);
    } catch {
      token = null;
    }
    try {
      refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
    } catch {
      refreshToken = null;
    }
    if (!rest) {
      return token || refreshToken
        ? JSON.stringify({
            state: { user: null, token, refreshToken },
            version: 0,
          })
        : null;
    }
    const parsed = JSON.parse(rest);
    parsed.state = {
      ...parsed.state,
      token: token ?? parsed?.state?.token ?? null,
      refreshToken: refreshToken ?? parsed?.state?.refreshToken ?? null,
    };
    return JSON.stringify(parsed);
  },
  setItem: async (name, value) => {
    if (isWeb) {
      await AsyncStorage.setItem(name, value);
      return;
    }
    const parsed = JSON.parse(value);
    const token: string | null = parsed?.state?.token ?? null;
    const refreshToken: string | null = parsed?.state?.refreshToken ?? null;
    const stripped = {
      ...parsed,
      state: { ...parsed.state, token: null, refreshToken: null },
    };
    await Promise.all([
      token
        ? SecureStore.setItemAsync(TOKEN_KEY, token, KEYCHAIN_WRITE)
        : SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {}),
      refreshToken
        ? SecureStore.setItemAsync(REFRESH_KEY, refreshToken, KEYCHAIN_WRITE)
        : SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => {}),
      AsyncStorage.setItem(name, JSON.stringify(stripped)),
    ]);
  },
  removeItem: async (name) => {
    await Promise.all([
      isWeb
        ? Promise.resolve()
        : SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {}),
      isWeb
        ? Promise.resolve()
        : SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => {}),
      AsyncStorage.removeItem(name),
    ]);
  },
};

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  /** Long-lived refresh token — rotated on every silent re-auth. */
  refreshToken: string | null;
  /** True until persist has rehydrated and we've validated the token. */
  isLoading: boolean;
  isHydrated: boolean;

  login: (email: string, password: string) => Promise<void>;
  /** Exchange the refresh token for a new access token; null if it failed. */
  refresh: () => Promise<string | null>;
  hydrate: () => Promise<void>;
  setUser: (user: AuthUser) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      refreshToken: null,
      isLoading: true,
      isHydrated: false,

      login: async (email, password) => {
        const { user, token, refreshToken } = await login(email, password);
        // Drop any stale socket so the new connection picks up the fresh token.
        disconnectSocket();
        // Set token first so the api interceptor injects Authorization on the
        // follow-up /auth/me call below.
        set({ user, token, refreshToken, isLoading: false });
        let finalUser: AuthUser = user;
        try {
          finalUser = await fetchMe();
          set({ user: finalUser });
        } catch {
          // Non-fatal — the basic user from login is enough to proceed.
        }
        // Застосунок менеджера — лише для MANAGER/TEAMLEAD/ADMIN. Водіїв відсікаємо.
        if (finalUser.role === 'DRIVER') {
          get().logout();
          throw new Error('MANAGER_ONLY');
        }
        void syncUiLocale(finalUser);
        // Open the socket connection now that we have a token.
        getSocket(get().token ?? undefined);
      },

      hydrate: async () => {
        const { token } = get();
        if (!token) {
          set({ isLoading: false });
          return;
        }
        try {
          // If the access token is expired, the api interceptor transparently
          // refreshes and retries this call.
          const user = await fetchMe();
          // Персистована сесія водія не має доступу до застосунку менеджера.
          if (user.role === 'DRIVER') {
            set({ user: null, token: null, refreshToken: null, isLoading: false });
            return;
          }
          set({ user, isLoading: false });
          // Мову могли змінити на іншому пристрої, поки застосунок був закритий.
          void syncUiLocale(user);
        } catch (err) {
          // No signal / server waking up: keep the saved session and open the
          // app with it — requests retry once the network is back. Only the
          // server rejecting the session (401 / 403) sends the user to login.
          if (isSessionRejected(err)) {
            set({ user: null, token: null, refreshToken: null, isLoading: false });
          } else {
            set({ isLoading: false });
          }
        }
      },

      refresh: async () => {
        // Coalesce concurrent refreshes onto one in-flight request so the
        // single-use refresh token is rotated exactly once.
        if (refreshInFlight) return refreshInFlight;
        refreshInFlight = (async () => {
          const rt = get().refreshToken;
          if (!rt) return null;
          try {
            const { user, token, refreshToken } = await refreshTokens(rt);
            if (user.role === 'DRIVER') {
              set({ user: null, token: null, refreshToken: null });
              return null;
            }
            // Merge, don't replace — see setUser.
            set({ user: { ...(get().user ?? {}), ...user }, token, refreshToken });
            return token;
          } catch (err) {
            // Server unreachable — the refresh token is still good: keep the
            // session and let the caller fail just this request.
            if (!isSessionRejected(err)) throw new SessionUnreachableError();
            // Refresh token rejected (expired / revoked) — the session is
            // dead; clear it so the app bounces to login.
            set({ user: null, token: null, refreshToken: null });
            return null;
          }
        })();
        try {
          return await refreshInFlight;
        } finally {
          refreshInFlight = null;
        }
      },

      // Profile updates MERGE into the stored user, never replace it: a
      // response that lacks a field (an older backend, a partial echo) must
      // not wipe it — that is how the avatar vanished after token refreshes.
      // Fields really cleared arrive as `null` and still overwrite.
      setUser: (user) =>
        set((s) => ({ user: s.user ? { ...s.user, ...user } : user })),

      logout: () => {
        const rt = get().refreshToken;
        // Best-effort server-side revoke so the refresh token can't be reused.
        if (rt) void revokeRefreshToken(rt);
        disconnectSocket();
        set({ user: null, token: null, refreshToken: null, isLoading: false });
      },
    }),
    {
      name: STORE_KEY,
      storage: createJSONStorage(() => secureAuthStorage),
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        refreshToken: state.refreshToken,
      }),
      onRehydrateStorage: () => (state) => {
        // Mark hydrated once persisted state is read; the app then triggers
        // hydrate() to validate the token against the backend.
        state?.hydrate();
        useAuthStore.setState({ isHydrated: true });
      },
    },
  ),
);

/**
 * Language after sign-in / launch: a pick made on the sign-in screen goes to
 * the profile; without one we follow a change made on another device.
 */
async function syncUiLocale(user: AuthUser) {
  const pick = await readLoginLanguage();
  if (!pick) return followServerUiLocale(user.uiLocale);
  const me = await saveLoginLanguage(pick, user);
  if (!me || !useAuthStore.getState().token) return;
  useAuthStore.getState().setUser(me);
  // Remember the new server value, so the next launch doesn't see a "change".
  await followServerUiLocale(me.uiLocale);
}

// Wire the api client to read tokens from the store, silently refresh on 401,
// and log out only when the refresh itself fails.
configureApiAuth({
  getToken: () => useAuthStore.getState().token,
  refreshAccessToken: () => useAuthStore.getState().refresh(),
  onUnauthorized: () => useAuthStore.getState().logout(),
  isCompanyActive: () => useAuthStore.getState().user?.company?.isActive !== false,
});

// Feed the socket a VALID access token on every (re)connect. After a ~15-min
// idle the token has expired, so a plain reconnect would hand the gateway a
// dead token ("connected without valid token" → sendMessage rejected). Refresh
// first when it's stale, then hand over the fresh one.
configureSocketAuth(async () => {
  const s = useAuthStore.getState();
  if (accessTokenFresh(s.token)) return s.token;
  if (!s.refreshToken) return s.token;
  // Offline: hand over what we have; the socket can't connect anyway and
  // asks again on the next attempt.
  await s.refresh().catch(() => undefined);
  return useAuthStore.getState().token;
});

// Selectors
export const useUser = () => useAuthStore((s) => s.user);
export const useIsAuth = () => useAuthStore((s) => !!s.token);
export const useAuthHydrated = () => useAuthStore((s) => s.isHydrated);
export const useAuthLoading = () => useAuthStore((s) => s.isLoading);
export const useIsCompanyActive = () =>
  useAuthStore((s) => s.user?.company?.isActive !== false);
