import crypto from 'node:crypto';
import http from 'node:http';
import { shell } from 'electron';
import { DEFAULT_PRICING_CONFIG, planCodeToTier } from '../shared/defaults';
import type {
  CouponRedeemResult,
  PricingConfig,
  TileSubscriptionPlanCode,
  TileUserProfile,
} from '../shared/types';
import type { CryptoManager } from './cryptoManager';
import type { TileDatabase } from './database';
import { diagnostics } from './diagnostics';
import { getBundledRuntimeConfig, PRODUCTION_CONFIG } from './appConfig';

const DEFAULT_FIREBASE_PROJECT_ID = PRODUCTION_CONFIG.firebaseProjectId;
const DEFAULT_FIRESTORE_DB_ID = PRODUCTION_CONFIG.firestoreDatabaseId;

const KV_AUTH_REFRESH_TOKEN = 'firebase_enc_refresh_token';
const KV_AUTH_PROFILE = 'firebase_cached_profile';
const KV_PRICING_CONFIG = 'firebase_cached_pricing';

interface FirebaseAuthRestResponse {
  idToken: string;
  refreshToken: string;
  expiresIn?: string;
  localId: string;
  email?: string;
  displayName?: string;
  error?: { message?: string };
}

interface FirestoreValue {
  stringValue?: string;
  booleanValue?: boolean;
  timestampValue?: string;
  integerValue?: string;
  doubleValue?: number;
  nullValue?: null;
}

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

function parsePlanCode(raw: string | undefined): TileSubscriptionPlanCode {
  switch (raw) {
    case 'PLUS_MONTHLY':
    case 'PLUS_YEARLY':
    case 'PRO_MONTHLY':
    case 'PRO_YEARLY':
    case 'FREE':
      return raw;
    default:
      return 'FREE';
  }
}

function mapFirebaseError(code: string | undefined): string {
  switch (code) {
    case 'EMAIL_NOT_FOUND':
    case 'INVALID_PASSWORD':
    case 'INVALID_LOGIN_CREDENTIALS':
      return 'E-Mail oder Passwort ist ungültig.';
    case 'EMAIL_EXISTS':
      return 'Diese E-Mail-Adresse ist bereits registriert.';
    case 'WEAK_PASSWORD : Password should be at least 6 characters':
    case 'WEAK_PASSWORD':
      return 'Das Passwort muss mindestens 6 Zeichen lang sein.';
    case 'INVALID_EMAIL':
      return 'Bitte gib eine gültige E-Mail-Adresse ein.';
    case 'TOO_MANY_ATTEMPTS_TRY_LATER':
      return 'Zu viele Versuche. Bitte warte kurz und versuche es erneut.';
    case 'OPERATION_NOT_ALLOWED':
    case 'PASSWORD_LOGIN_DISABLED':
      return 'E-Mail/Passwort-Anmeldung ist in der Firebase Console noch deaktiviert. Bitte aktiviere sie unter Firebase Console → Authentication → Anmeldemethode → „E-Mail/Passwort“ (oder nutze Google-Anmeldung).';
    default:
      return code || 'Anmeldung fehlgeschlagen.';
  }
}

/**
 * Firebase Auth + Firestore Subscription & Coupon service for TiLe Desktop.
 * Shares the exact same Firebase project and Firestore `users/{uid}` schema as TiLe Android.
 */
export class FirebaseAuthService {
  private readonly db: TileDatabase;
  private readonly crypto: CryptoManager;

  private cachedIdToken: string | null = null;
  private cachedIdTokenExpiresAt = 0;

  constructor(db: TileDatabase, cryptoManager: CryptoManager) {
    this.db = db;
    this.crypto = cryptoManager;
  }

  private getApiKey(): string {
    return process.env.FIREBASE_API_KEY?.trim() || getBundledRuntimeConfig().firebaseApiKey || '';
  }

  private getProjectId(): string {
    return process.env.FIREBASE_PROJECT_ID?.trim() || DEFAULT_FIREBASE_PROJECT_ID;
  }

  private getDatabaseId(): string {
    return process.env.FIRESTORE_DATABASE_ID?.trim() || DEFAULT_FIRESTORE_DB_ID;
  }

  private getCouponUrl(): string {
    return process.env.COUPON_REDEEM_URL?.trim() || PRODUCTION_CONFIG.couponRedeemUrl;
  }

  private getGoogleClientId(): string {
    return (
      process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ||
      getBundledRuntimeConfig().googleOAuthClientId ||
      ''
    );
  }

  private getGoogleClientSecret(): string {
    return (
      process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ||
      getBundledRuntimeConfig().googleOAuthClientSecret ||
      ''
    );
  }

  isFirebaseConfigured(): boolean {
    return Boolean(this.getApiKey());
  }

  isGoogleAuthConfigured(): boolean {
    return Boolean(this.getApiKey() && this.getGoogleClientId());
  }

  getCachedProfile(): TileUserProfile | null {
    const raw = this.db.getKv(KV_AUTH_PROFILE);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as TileUserProfile;
      if (!parsed.uid) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  private saveCachedProfile(profile: TileUserProfile | null): void {
    if (!profile) {
      this.db.setKv(KV_AUTH_PROFILE, '');
      return;
    }
    this.db.setKv(KV_AUTH_PROFILE, JSON.stringify(profile));
  }

  private saveRefreshToken(refreshToken: string): void {
    if (!refreshToken) {
      this.db.setKv(KV_AUTH_REFRESH_TOKEN, '');
      return;
    }
    this.db.setKv(KV_AUTH_REFRESH_TOKEN, this.crypto.protectLocalSecret(refreshToken));
  }

  private getRefreshToken(): string {
    const enc = this.db.getKv(KV_AUTH_REFRESH_TOKEN);
    if (!enc) return '';
    return this.crypto.unprotectLocalSecret(enc);
  }

  async getAuthContext(): Promise<{
    idToken: string;
    uid: string;
    projectId: string;
    databaseId: string;
  }> {
    const { idToken, uid } = await this.getValidIdToken();
    return {
      idToken,
      uid,
      projectId: this.getProjectId(),
      databaseId: this.getDatabaseId(),
    };
  }

  private async getValidIdToken(): Promise<{ idToken: string; uid: string }> {
    const profile = this.getCachedProfile();
    if (this.cachedIdToken && profile && Date.now() < this.cachedIdTokenExpiresAt) {
      return { idToken: this.cachedIdToken, uid: profile.uid };
    }

    const apiKey = this.getApiKey();
    const refreshToken = this.getRefreshToken();
    if (!apiKey || !refreshToken) {
      throw new Error('Bitte melde dich zuerst mit deinem TiLe-Konto an.');
    }

    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    const resp = await fetch(
      `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      }
    );
    const json = (await resp.json()) as {
      id_token?: string;
      refresh_token?: string;
      user_id?: string;
      expires_in?: string;
      error?: { message?: string };
    };
    if (!resp.ok || !json.id_token || !json.user_id) {
      throw new Error('Sitzung abgelaufen. Bitte melde dich erneut an.');
    }
    this.cachedIdToken = json.id_token;
    this.cachedIdTokenExpiresAt = Date.now() + Number(json.expires_in ?? 3600) * 1000 - 60_000;
    if (json.refresh_token) {
      this.saveRefreshToken(json.refresh_token);
    }
    return { idToken: json.id_token, uid: json.user_id };
  }

  async signInWithEmailPassword(email: string, password: string): Promise<TileUserProfile> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new Error('Firebase ist in dieser Installation nicht konfiguriert (FIREBASE_API_KEY fehlt).');
    }
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
          returnSecureToken: true,
        }),
      }
    );
    const data = (await resp.json()) as FirebaseAuthRestResponse;
    if (!resp.ok || !data.idToken || !data.localId) {
      throw new Error(mapFirebaseError(data.error?.message));
    }

    return this.completeAuthSession(data);
  }

  async signUpWithEmailPassword(
    email: string,
    password: string,
    displayName: string
  ): Promise<TileUserProfile> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new Error('Firebase ist in dieser Installation nicht konfiguriert (FIREBASE_API_KEY fehlt).');
    }
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
          returnSecureToken: true,
        }),
      }
    );
    const data = (await resp.json()) as FirebaseAuthRestResponse;
    if (!resp.ok || !data.idToken || !data.localId) {
      throw new Error(mapFirebaseError(data.error?.message));
    }

    const cleanName = displayName.trim() || email.trim().split('@')[0];
    if (cleanName) {
      await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken: data.idToken,
            displayName: cleanName,
            returnSecureToken: false,
          }),
        }
      ).catch(() => {});
    }

    return this.completeAuthSession({ ...data, displayName: cleanName });
  }

  async signInWithGoogle(): Promise<TileUserProfile> {
    const apiKey = this.getApiKey();
    const googleClientId = this.getGoogleClientId();
    if (!apiKey) {
      throw new Error('Anmeldung ist momentan nicht verfügbar. Bitte überprüfe deine Internetverbindung.');
    }
    if (!googleClientId) {
      throw new Error(
        'Google-Anmeldung ist in dieser Vorschau-Installation nicht eingerichtet. Bitte nutze alternativ E-Mail & Passwort.'
      );
    }

    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
    const state = crypto.randomBytes(16).toString('base64url');

    const { code, redirectUri } = await new Promise<{ code: string; redirectUri: string }>(
      (resolve, reject) => {
        const server = http.createServer((req, res) => {
          const url = new URL(req.url || '/', 'http://127.0.0.1');
          if (url.pathname !== '/callback') {
            res.writeHead(404);
            res.end('Not found');
            return;
          }
          const errParam = url.searchParams.get('error');
          const returnedState = url.searchParams.get('state');
          const authCode = url.searchParams.get('code');

          if (errParam) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(
              '<html><body style="font-family:sans-serif;padding:2rem;"><h2>Anmeldung abgebrochen</h2><p>Du kannst dieses Fenster schliessen.</p></body></html>'
            );
            server.close();
            reject(new Error(`Google-Anmeldung abgebrochen: ${errParam}`));
            return;
          }
          if (!authCode || returnedState !== state) {
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end('<html><body style="font-family:sans-serif;padding:2rem;"><h2>Ungültiger OAuth-Status</h2></body></html>');
            server.close();
            reject(new Error('Ungültiger OAuth-Status bei Google-Anmeldung.'));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<html><body style="font-family:sans-serif;padding:2rem;background:#f6f8fc;color:#111827;"><h2>Bei TiLe Desktop angemeldet!</h2><p>Du kannst diesen Tab schliessen und zu TiLe Desktop zurückkehren.</p></body></html>'
          );
          const addr = server.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          server.close();
          resolve({ code: authCode, redirectUri: `http://127.0.0.1:${port}/callback` });
        });

        const timeout = setTimeout(() => {
          server.close();
          reject(new Error('Google-Anmeldung nach 3 Minuten abgelaufen.'));
        }, 180_000);

        server.on('close', () => clearTimeout(timeout));
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          const port = typeof addr === 'object' && addr ? addr.port : 0;
          const rUri = `http://127.0.0.1:${port}/callback`;
          const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
          authUrl.searchParams.set('client_id', googleClientId);
          authUrl.searchParams.set('redirect_uri', rUri);
          authUrl.searchParams.set('response_type', 'code');
          authUrl.searchParams.set('scope', 'openid email profile');
          authUrl.searchParams.set('code_challenge', codeChallenge);
          authUrl.searchParams.set('code_challenge_method', 'S256');
          authUrl.searchParams.set('state', state);
          authUrl.searchParams.set('prompt', 'select_account');
          void shell.openExternal(authUrl.toString());
        });
      }
    );

    const tokenBody = new URLSearchParams({
      client_id: googleClientId,
      code,
      code_verifier: codeVerifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    });
    const secret = this.getGoogleClientSecret();
    if (secret) tokenBody.set('client_secret', secret);

    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString(),
    });
    const tokenJson = (await tokenResp.json()) as {
      id_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!tokenResp.ok || !tokenJson.id_token) {
      throw new Error(
        `Google Token-Austausch fehlgeschlagen: ${tokenJson.error_description || tokenJson.error || tokenResp.status}`
      );
    }

    const idpResp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postBody: `id_token=${encodeURIComponent(tokenJson.id_token)}&providerId=google.com`,
          requestUri: redirectUri,
          returnIdpCredential: true,
          returnSecureToken: true,
        }),
      }
    );
    const idpData = (await idpResp.json()) as FirebaseAuthRestResponse;
    if (!idpResp.ok || !idpData.idToken || !idpData.localId) {
      throw new Error(mapFirebaseError(idpData.error?.message));
    }

    return this.completeAuthSession(idpData);
  }

  private async completeAuthSession(data: FirebaseAuthRestResponse): Promise<TileUserProfile> {
    this.cachedIdToken = data.idToken;
    this.cachedIdTokenExpiresAt = Date.now() + Number(data.expiresIn ?? 3600) * 1000 - 60_000;
    this.saveRefreshToken(data.refreshToken);

    const profile = await this.ensureAndFetchUserProfile(
      data.idToken,
      data.localId,
      data.email || '',
      data.displayName || ''
    );
    this.saveCachedProfile(profile);
    diagnostics.record(
      'INFO',
      'FirebaseAuth',
      `Signed in as ${profile.email || profile.uid} (plan=${profile.plan}, tier=${planCodeToTier(profile.plan)})`
    );
    return profile;
  }

  private firestoreDocUrl(uid: string): string {
    return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      this.getProjectId()
    )}/databases/${encodeURIComponent(this.getDatabaseId())}/documents/users/${encodeURIComponent(uid)}`;
  }

  private parseFirestoreProfile(
    doc: FirestoreDocument,
    uid: string,
    fallbackEmail: string,
    fallbackName: string
  ): TileUserProfile {
    const f = doc.fields || {};
    const expIso = f.planExpiresAt?.timestampValue;
    const expMs = expIso ? Date.parse(expIso) : null;
    return {
      uid,
      email: f.email?.stringValue || fallbackEmail,
      displayName: f.displayName?.stringValue || fallbackName,
      plan: parsePlanCode(f.plan?.stringValue),
      requestedPlan: parsePlanCode(f.requestedPlan?.stringValue),
      subscriptionStatus: f.subscriptionStatus?.stringValue || 'ACTIVE',
      billingSource: f.billingSource?.stringValue || 'FREE',
      planExpiresAt: expMs && !Number.isNaN(expMs) ? expMs : null,
      redeemedCouponCode: f.redeemedCouponCode?.stringValue || null,
    };
  }

  private async ensureAndFetchUserProfile(
    idToken: string,
    uid: string,
    email: string,
    displayName: string
  ): Promise<TileUserProfile> {
    const docUrl = this.firestoreDocUrl(uid);
    const getResp = await fetch(docUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
    });

    if (getResp.ok) {
      const doc = (await getResp.json()) as FirestoreDocument;
      return this.parseFirestoreProfile(doc, uid, email, displayName);
    }

    if (getResp.status === 404) {
      // Create initial FREE profile matching firestore.rules `isValidUserProfileCreate`
      const nowIso = new Date(Date.now() - 2000).toISOString();
      const createUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        this.getProjectId()
      )}/databases/${encodeURIComponent(this.getDatabaseId())}/documents/users?documentId=${encodeURIComponent(uid)}`;

      const createResp = await fetch(createUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            userId: { stringValue: uid },
            email: { stringValue: email.slice(0, 254) },
            displayName: { stringValue: (displayName || email.split('@')[0] || 'TiLe User').slice(0, 100) },
            plan: { stringValue: 'FREE' },
            requestedPlan: { stringValue: 'FREE' },
            subscriptionStatus: { stringValue: 'ACTIVE' },
            onboardingDone: { booleanValue: true },
            createdAt: { timestampValue: nowIso },
            updatedAt: { timestampValue: nowIso },
          },
        }),
      });
      if (createResp.ok) {
        const created = (await createResp.json()) as FirestoreDocument;
        return this.parseFirestoreProfile(created, uid, email, displayName);
      }
    }

    return {
      uid,
      email,
      displayName: displayName || email.split('@')[0] || 'TiLe User',
      plan: 'FREE',
      requestedPlan: 'FREE',
      subscriptionStatus: 'ACTIVE',
      billingSource: 'FREE',
      planExpiresAt: null,
      redeemedCouponCode: null,
    };
  }

  async refreshProfile(): Promise<TileUserProfile | null> {
    if (!this.getRefreshToken() || !this.isFirebaseConfigured()) {
      return this.getCachedProfile();
    }
    try {
      const { idToken, uid } = await this.getValidIdToken();
      const cached = this.getCachedProfile();
      const profile = await this.ensureAndFetchUserProfile(
        idToken,
        uid,
        cached?.email || '',
        cached?.displayName || ''
      );
      this.saveCachedProfile(profile);
      return profile;
    } catch (err) {
      diagnostics.record(
        'ERROR',
        'FirebaseAuth',
        `Profile refresh failed: ${err instanceof Error ? err.message : String(err)}`
      );
      return this.getCachedProfile();
    }
  }

  async requestPlanChange(planCode: TileSubscriptionPlanCode): Promise<TileUserProfile | null> {
    const cached = this.getCachedProfile();
    if (!cached) {
      throw new Error('Bitte melde dich zuerst mit deinem TiLe-Konto an.');
    }
    const { idToken, uid } = await this.getValidIdToken();
    const nowIso = new Date(Date.now() - 2000).toISOString();
    const patchUrl = `${this.firestoreDocUrl(uid)}?updateMask.fieldPaths=requestedPlan&updateMask.fieldPaths=updatedAt`;
    const resp = await fetch(patchUrl, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          requestedPlan: { stringValue: planCode },
          updatedAt: { timestampValue: nowIso },
        },
      }),
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw new Error(`Plan-Anfrage fehlgeschlagen (HTTP ${resp.status}): ${txt.slice(0, 140)}`);
    }
    const updatedDoc = (await resp.json()) as FirestoreDocument;
    const profile = this.parseFirestoreProfile(updatedDoc, uid, cached.email, cached.displayName);
    this.saveCachedProfile(profile);
    return profile;
  }

  async redeemCoupon(rawCode: string): Promise<CouponRedeemResult> {
    const code = rawCode.trim().toUpperCase();
    if (code.length < 3) {
      throw new Error('Bitte gib einen gültigen Gutscheincode ein.');
    }
    const endpoint = this.getCouponUrl();
    if (!endpoint || !endpoint.startsWith('https://')) {
      throw new Error('Der Gutschein-Dienst ist momentan nicht erreichbar. Bitte versuche es später erneut.');
    }

    const { idToken } = await this.getValidIdToken();
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code }),
    });
    const text = await resp.text();
    let json: { plan?: string; message?: string; error?: string } = {};
    try {
      json = JSON.parse(text) as { plan?: string; message?: string; error?: string };
    } catch {
      // ignore
    }
    if (!resp.ok) {
      throw new Error(
        json.error || json.message || `Gutschein konnte nicht eingelöst werden (HTTP ${resp.status}).`
      );
    }

    await this.refreshProfile();
    const plan = parsePlanCode(json.plan);
    return {
      plan,
      message: json.message || `Gutschein eingelöst! Dein Plan ist jetzt ${plan}.`,
    };
  }

  getCachedPricingConfig(): PricingConfig {
    const raw = this.db.getKv(KV_PRICING_CONFIG);
    if (!raw) return DEFAULT_PRICING_CONFIG;
    try {
      return { ...DEFAULT_PRICING_CONFIG, ...(JSON.parse(raw) as Partial<PricingConfig>) };
    } catch {
      return DEFAULT_PRICING_CONFIG;
    }
  }

  async fetchPricingConfig(): Promise<PricingConfig> {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        this.getProjectId()
      )}/databases/${encodeURIComponent(this.getDatabaseId())}/documents/config/pricing`;
      const resp = await fetch(url);
      if (!resp.ok) return this.getCachedPricingConfig();
      const doc = (await resp.json()) as FirestoreDocument;
      const f = doc.fields || {};
      const readNum = (v: FirestoreValue | undefined, fallback: number): number => {
        if (typeof v?.doubleValue === 'number') return v.doubleValue;
        if (typeof v?.integerValue === 'string') {
          const n = Number(v.integerValue);
          if (Number.isFinite(n)) return n;
        }
        return fallback;
      };
      const endsIso = f.discountEndsAt?.timestampValue;
      const endsMs = endsIso ? Date.parse(endsIso) : null;
      const config: PricingConfig = {
        currency: f.currency?.stringValue?.trim() || DEFAULT_PRICING_CONFIG.currency,
        plusMonthlyPrice: readNum(f.plusMonthlyPrice, DEFAULT_PRICING_CONFIG.plusMonthlyPrice),
        plusYearlyPrice: readNum(f.plusYearlyPrice, DEFAULT_PRICING_CONFIG.plusYearlyPrice),
        proMonthlyPrice: readNum(f.proMonthlyPrice, DEFAULT_PRICING_CONFIG.proMonthlyPrice),
        proYearlyPrice: readNum(f.proYearlyPrice, DEFAULT_PRICING_CONFIG.proYearlyPrice),
        discountActive: Boolean(f.discountActive?.booleanValue),
        discountPercent: Math.max(0, Math.min(99, Math.round(readNum(f.discountPercent, 0)))),
        discountLabel: f.discountLabel?.stringValue?.trim() || '',
        discountCode: f.discountCode?.stringValue?.trim().toUpperCase() || '',
        discountEndsAt: endsMs && !Number.isNaN(endsMs) ? endsMs : null,
        trialDays: Math.max(0, Math.round(readNum(f.trialDays, DEFAULT_PRICING_CONFIG.trialDays))),
      };
      this.db.setKv(KV_PRICING_CONFIG, JSON.stringify(config));
      return config;
    } catch {
      return this.getCachedPricingConfig();
    }
  }

  signOut(): void {
    this.cachedIdToken = null;
    this.cachedIdTokenExpiresAt = 0;
    this.saveRefreshToken('');
    this.saveCachedProfile(null);
    diagnostics.record('INFO', 'FirebaseAuth', 'Signed out of TiLe account');
  }
}
