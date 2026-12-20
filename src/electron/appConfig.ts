import fs from 'node:fs';
import path from 'node:path';

/**
 * Public production configuration for TiLe Desktop.
 * Contains ONLY public endpoints and public OAuth PKCE client IDs — NEVER private API secrets.
 * All private secrets (OpenRouter Pro key, etc.) live exclusively in Firebase Secret Manager.
 */
export const PRODUCTION_CONFIG = {
  firebaseProjectId: 'gen-lang-client-0825672008',
  firestoreDatabaseId: 'ai-studio-android-klaramai-5950649a-9cfd-4c5e-a321-ab4604c5d1ec',
  couponRedeemUrl:
    'https://europe-west6-gen-lang-client-0825672008.cloudfunctions.net/redeemCoupon',
  tileProAiEndpoint:
    'https://europe-west6-gen-lang-client-0825672008.cloudfunctions.net/tileProAi',
  // Public Microsoft Entra OAuth2 PKCE Client ID (no client secret)
  outlookPublicClientId: '3843f50c-1cbe-40b0-9ccb-7881448a7b80',
} as const;

export interface BundledRuntimeConfig {
  firebaseApiKey: string;
  googleOAuthClientId: string;
  googleOAuthClientSecret: string;
}

let cachedRuntimeConfig: BundledRuntimeConfig | null = null;

export function getBundledRuntimeConfig(): BundledRuntimeConfig {
  if (cachedRuntimeConfig) return cachedRuntimeConfig;
  const fallback: BundledRuntimeConfig = {
    firebaseApiKey: '',
    googleOAuthClientId: '',
    googleOAuthClientSecret: '',
  };
  try {
    const cfgPath = path.join(__dirname, 'runtimeConfig.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Partial<BundledRuntimeConfig>;
      cachedRuntimeConfig = {
        firebaseApiKey: (parsed.firebaseApiKey || '').trim(),
        googleOAuthClientId: (parsed.googleOAuthClientId || '').trim(),
        googleOAuthClientSecret: (parsed.googleOAuthClientSecret || '').trim(),
      };
      return cachedRuntimeConfig;
    }
  } catch {
    // ignore
  }
  cachedRuntimeConfig = fallback;
  return fallback;
}
