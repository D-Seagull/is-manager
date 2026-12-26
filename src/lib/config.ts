import Constants from "expo-constants";

/**
 * Pulls API base URL from Expo config.
 * Set in app.json → expo.extra, or via EXPO_PUBLIC_* env vars.
 *   - EXPO_PUBLIC_API_URL
 *
 * Defaults are dev-friendly so the app boots without any env tweaks.
 */
const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, unknown>;

function readString(key: string, fallback: string): string {
  // Dynamic on purpose: Expo inlines only static `process.env.EXPO_PUBLIC_X`,
  // so in EAS builds this is undefined and the value comes from app.json
  // `extra` — a local .env never leaks into a store build. Don't "fix" it.
  // eslint-disable-next-line expo/no-dynamic-env-var
  const env = process.env[`EXPO_PUBLIC_${key}`];
  if (typeof env === "string" && env.length > 0) return env;
  const fromExtra = extra[key];
  if (typeof fromExtra === "string" && fromExtra.length > 0) return fromExtra;
  return fallback;
}

export const API_URL = readString("API_URL", "http://localhost:3001");

/**
 * Where the public legal pages live. Always the deployed web app, even in a
 * development build: a driver must read the published policy, and a localhost
 * URL would simply fail to open on their phone. Overridable for staging.
 */
export const WEB_URL = readString("WEB_URL", "https://app.isfleet.eu");
export const PRIVACY_URL = WEB_URL + "/privacy";
export const TERMS_URL = WEB_URL + "/terms";

/**
 * Sentry crash reporting (lib/sentry). Set per app in app.json → expo.extra
 * (SENTRY_DSN) so it reaches both EAS builds and OTA updates. Empty = off.
 */
export const SENTRY_DSN = readString("SENTRY_DSN", "");

/**
 * The planner map's style (MapLibre JSON): free OpenStreetMap tiles unless
 * another provider's is set (MAP_STYLE_URL in app.json → expo.extra).
 */
const FREE_MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
export const MAP_STYLE_URL = readString("MAP_STYLE_URL", FREE_MAP_STYLE);
/** Our colours are made for the free style; another one stays as it is. */
export const RECOLOR_MAP = MAP_STYLE_URL === FREE_MAP_STYLE;

// Boot-time sanity log — confirms which API the app is talking to. Remove
// this once the network setup is stable.
console.log("[config]", { API_URL });
