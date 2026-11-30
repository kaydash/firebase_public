// Firebase bootstrap: app, App Check (required by Firebase AI Logic), Remote Config and the AI Logic instance.
import { initializeApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
  type AppCheckOptions,
} from 'firebase/app-check';
import { getAI, GoogleAIBackend } from 'firebase/ai';
import {
  fetchAndActivate,
  getBoolean,
  getNumber,
  getRemoteConfig,
  getString,
  type RemoteConfig,
} from 'firebase/remote-config';

const env = import.meta.env;

export const firebaseApp = initializeApp({
  apiKey: env.VITE_FB_API_KEY,
  authDomain: env.VITE_FB_AUTH_DOMAIN,
  projectId: env.VITE_FB_PROJECT_ID,
  storageBucket: env.VITE_FB_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FB_MESSAGING_SENDER_ID,
  appId: env.VITE_FB_APP_ID,
});

// A registered App Check debug token must be set before initializeAppCheck; when it is set,
// the debug provider replaces whichever reCAPTCHA provider is configured below.
if (env.VITE_APPCHECK_DEBUG_TOKEN) {
  (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }).FIREBASE_APPCHECK_DEBUG_TOKEN =
    env.VITE_APPCHECK_DEBUG_TOKEN;
}

const siteKey: string = env.VITE_RECAPTCHA_SITE_KEY || env.VITE_RECAPTCHA_ENTERPRISE_KEY || 'debug-only';
const providerKind: string = (env.VITE_APPCHECK_PROVIDER || 'enterprise').toLowerCase();

const provider: AppCheckOptions['provider'] =
  providerKind === 'v3' ? new ReCaptchaV3Provider(siteKey) : new ReCaptchaEnterpriseProvider(siteKey);

export const appCheckProviderLabel = env.VITE_APPCHECK_DEBUG_TOKEN
  ? 'debug token'
  : providerKind === 'v3'
    ? 'reCAPTCHA v3'
    : 'reCAPTCHA Enterprise';

export const appCheck = initializeAppCheck(firebaseApp, { provider, isTokenAutoRefreshEnabled: true });

export const ai = getAI(firebaseApp, { backend: new GoogleAIBackend() });

// ---------- Remote Config ----------

export interface AppConfig {
  cloudModel: string;
  fallbackRpm: number;
  coachEnabled: boolean;
  packMaxTokens: number;
  source: 'defaults' | 'remote';
}

const DEFAULTS = {
  cloud_model: 'gemini-3.5-flash-lite',
  fallback_rpm: 12,
  coach_enabled: true,
  pack_max_tokens: 600,
};

let remoteConfig: RemoteConfig | null = null;
let current: AppConfig = {
  cloudModel: env.VITE_CLOUD_MODEL || DEFAULTS.cloud_model,
  fallbackRpm: DEFAULTS.fallback_rpm,
  coachEnabled: DEFAULTS.coach_enabled,
  packMaxTokens: DEFAULTS.pack_max_tokens,
  source: 'defaults',
};

export function appConfig(): AppConfig {
  return current;
}

/** Fetches Remote Config with a short timeout. Always resolves; defaults stay in place on failure. */
export async function loadRemoteConfig(): Promise<AppConfig> {
  try {
    remoteConfig = getRemoteConfig(firebaseApp);
    remoteConfig.settings.fetchTimeoutMillis = 5000;
    remoteConfig.settings.minimumFetchIntervalMillis = env.DEV ? 60_000 : 30 * 60_000;
    remoteConfig.defaultConfig = DEFAULTS;
    let fetched = false;
    try {
      await fetchAndActivate(remoteConfig);
      fetched = true;
    } catch (e) {
      console.info('[RealWord] Remote Config fetch failed, using in-code defaults:', (e as Error).message);
    }
    const model = getString(remoteConfig, 'cloud_model').trim();
    const rpm = getNumber(remoteConfig, 'fallback_rpm');
    const maxTokens = getNumber(remoteConfig, 'pack_max_tokens');
    current = {
      cloudModel: model || DEFAULTS.cloud_model,
      fallbackRpm: rpm > 0 && rpm <= 60 ? rpm : DEFAULTS.fallback_rpm,
      coachEnabled: getBoolean(remoteConfig, 'coach_enabled'),
      packMaxTokens: maxTokens >= 50 && maxTokens <= 4000 ? maxTokens : DEFAULTS.pack_max_tokens,
      source: fetched ? 'remote' : 'defaults',
    };
  } catch (e) {
    console.info('[RealWord] Remote Config unavailable, using in-code defaults:', (e as Error).message);
  }
  return current;
}
