import { useState } from 'react';
import {
  Check,
  Cloud,
  Crown,
  LogIn,
  LogOut,
  RefreshCw,
  Sparkles,
  Tag,
  UserCheck,
} from 'lucide-react';
import {
  formatDynamicPlanPrice,
  isDiscountCurrentlyActive,
  SUBSCRIPTION_PLANS,
} from '../../shared/defaults';
import type {
  AppBootstrapData,
  PricingConfig,
  SubscriptionTier,
  TileSubscriptionPlanCode,
  TileUserProfile,
  WeeklyTokenUsage,
} from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { formatIpcError } from '../utils/formatError';
import { ModalDialog } from './ModalDialog';

interface AccountSubscriptionDialogProps {
  open: boolean;
  reason?: string | null;
  userProfile: TileUserProfile | null;
  subscriptionTier: SubscriptionTier;
  firebaseConfigured: boolean;
  googleAuthConfigured: boolean;
  weeklyTokenUsage: WeeklyTokenUsage;
  cloudSyncLastAt: number;
  pricingConfig: PricingConfig;
  onClose: () => void;
  onRefreshData: (next: AppBootstrapData) => void;
  onShowToast: (msg: string, isError?: boolean) => void;
}

export function AccountSubscriptionDialog({
  open,
  reason,
  userProfile,
  subscriptionTier,
  firebaseConfigured,
  googleAuthConfigured,
  weeklyTokenUsage,
  cloudSyncLastAt,
  pricingConfig,
  onClose,
  onRefreshData,
  onShowToast,
}: AccountSubscriptionDialogProps) {
  const { language } = useI18n();
  const isDe = language === 'de';

  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [couponCode, setCouponCode] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const [cloudSyncBusy, setCloudSyncBusy] = useState(false);

  const tierLabel =
    subscriptionTier === 'PRO'
      ? 'TiLe Pro'
      : subscriptionTier === 'PLUS'
        ? 'TiLe Plus'
        : 'TiLe Standard';

  const tokenPercent = Math.min(
    100,
    Math.round((weeklyTokenUsage.usedTokens / Math.max(1, weeklyTokenUsage.limitTokens)) * 100)
  );

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      onShowToast(
        isDe ? 'Bitte E-Mail und Passwort eingeben.' : 'Please enter email and password.',
        true
      );
      return;
    }
    setAuthBusy(true);
    try {
      const next =
        authMode === 'login'
          ? await window.tileApi.authSignInEmail(email.trim(), password)
          : await window.tileApi.authSignUpEmail(email.trim(), password, displayName.trim());
      onRefreshData(next);
      setPassword('');
      onShowToast(
        isDe
          ? `Angemeldet als ${next.userProfile?.email || email.trim()}`
          : `Signed in as ${next.userProfile?.email || email.trim()}`
      );
    } catch (err) {
      onShowToast(formatIpcError(err), true);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleAuth = async () => {
    setAuthBusy(true);
    try {
      const next = await window.tileApi.authSignInGoogle();
      onRefreshData(next);
      onShowToast(
        isDe
          ? `Mit Google angemeldet (${next.userProfile?.email || ''})`
          : `Signed in with Google (${next.userProfile?.email || ''})`
      );
    } catch (err) {
      onShowToast(formatIpcError(err), true);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRefreshProfile = async () => {
    setRefreshBusy(true);
    try {
      const next = await window.tileApi.authRefreshProfile();
      onRefreshData(next);
      onShowToast(isDe ? 'Abo-Status aktualisiert.' : 'Subscription status refreshed.');
    } catch (err) {
      onShowToast(formatIpcError(err), true);
    } finally {
      setRefreshBusy(false);
    }
  };

  const handleSignOut = async () => {
    const next = await window.tileApi.authSignOut();
    onRefreshData(next);
    onShowToast(isDe ? 'Vom TiLe-Konto abgemeldet.' : 'Signed out of TiLe account.');
  };

  const handleCloudSyncNow = async () => {
    setCloudSyncBusy(true);
    try {
      const { status, data } = await window.tileApi.cloudSyncNow();
      onRefreshData(data);
      onShowToast(
        status.restoredAccounts > 0
          ? isDe
            ? `Cloud-Sync abgeschlossen: ${status.restoredAccounts} Konto/Konten wiederhergestellt.`
            : `Cloud sync complete: ${status.restoredAccounts} account(s) restored.`
          : isDe
            ? 'Cloud-Sync erfolgreich aktualisiert (Konten, Signaturen, KI-Prompts & Einstellungen).'
            : 'Cloud sync updated (accounts, signatures, AI prompts & settings).'
      );
    } catch (err) {
      onShowToast(formatIpcError(err), true);
    } finally {
      setCloudSyncBusy(false);
    }
  };

  const handleRedeemCoupon = async () => {
    if (!couponCode.trim()) return;
    setCouponBusy(true);
    try {
      const { result, data } = await window.tileApi.redeemCoupon(couponCode.trim());
      onRefreshData(data);
      setCouponCode('');
      onShowToast(result.message);
    } catch (err) {
      onShowToast(formatIpcError(err), true);
    } finally {
      setCouponBusy(false);
    }
  };

  const handleSelectPlan = async (planCode: TileSubscriptionPlanCode) => {
    if (!userProfile) {
      onShowToast(
        isDe
          ? 'Bitte melde dich zuerst oben mit deinem TiLe-Konto an.'
          : 'Please sign in with your TiLe account above first.',
        true
      );
      return;
    }
    try {
      const next = await window.tileApi.requestPlanChange(planCode);
      onRefreshData(next);
      onShowToast(
        planCode === 'FREE'
          ? isDe
            ? 'Standard-Plan vorgemerkt.'
            : 'Standard plan noted.'
          : isDe
            ? 'Plan-Auswahl gespeichert. Aktiviere dein Abo über Google Play (Android) oder löse unten einen Gutscheincode ein.'
            : 'Plan selection saved. Activate via Google Play (Android) or redeem a coupon code below.'
      );
    } catch (err) {
      onShowToast(formatIpcError(err), true);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={isDe ? 'TiLe-Konto & Abo' : 'TiLe Account & Subscription'}
      maxWidthClass="w-[min(94vw,720px)]"
      closeLabel={isDe ? 'Schliessen' : 'Close'}
    >
      <div className="space-y-4 text-xs">
        {reason && (
          <div
            className="p-3 rounded-2xl border flex items-center gap-2.5"
            style={{
              backgroundColor: 'var(--primary-container)',
              borderColor: 'var(--primary)',
              color: 'var(--on-primary-container)',
            }}
          >
            <Crown className="w-4 h-4 shrink-0" />
            <span className="font-semibold">{reason}</span>
          </div>
        )}

        {/* Auth Card */}
        <div
          className="p-4 rounded-2xl border space-y-3"
          style={{
            backgroundColor: 'var(--bg)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4" style={{ color: 'var(--primary)' }} />
              <h3 className="text-sm font-bold">
                {isDe ? 'TiLe-Benutzerkonto' : 'TiLe User Account'}
              </h3>
            </div>
            <span
              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
              style={{
                backgroundColor:
                  subscriptionTier === 'PRO'
                    ? '#7C3AED22'
                    : subscriptionTier === 'PLUS'
                      ? '#0F52BA22'
                      : 'var(--surface-var)',
                color:
                  subscriptionTier === 'PRO'
                    ? '#7C3AED'
                    : subscriptionTier === 'PLUS'
                      ? 'var(--primary)'
                      : 'var(--text-secondary)',
              }}
            >
              {tierLabel}
            </span>
          </div>

          {userProfile ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <p className="font-bold text-sm">{userProfile.displayName || userProfile.email}</p>
                  <p style={{ color: 'var(--text-secondary)' }}>{userProfile.email}</p>
                  {userProfile.redeemedCouponCode && (
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 pt-0.5">
                      {isDe ? 'Aktiver Gutschein:' : 'Active coupon:'} {userProfile.redeemedCouponCode}
                    </p>
                  )}
                  {userProfile.planExpiresAt && (
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {isDe ? 'Gültig bis:' : 'Valid until:'}{' '}
                      {new Date(userProfile.planExpiresAt).toLocaleDateString()}
                    </p>
                  )}
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {isDe ? 'Cloud-Sync (Konten, Signaturen, KI-Prompts):' : 'Cloud Sync (accounts, signatures, AI prompts):'}{' '}
                    {cloudSyncLastAt > 0
                      ? new Date(cloudSyncLastAt).toLocaleString()
                      : isDe
                        ? 'Noch nicht synchronisiert'
                        : 'Not synced yet'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={cloudSyncBusy}
                    onClick={() => void handleCloudSyncNow()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold cursor-pointer disabled:opacity-50"
                    style={{ borderColor: 'var(--outline)' }}
                  >
                    <Cloud className={`w-3.5 h-3.5 ${cloudSyncBusy ? 'animate-pulse' : ''}`} />
                    <span>{isDe ? 'Cloud-Sync' : 'Cloud Sync'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={refreshBusy}
                    onClick={() => void handleRefreshProfile()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold cursor-pointer disabled:opacity-50"
                    style={{ borderColor: 'var(--outline)' }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshBusy ? 'animate-spin' : ''}`} />
                    <span>{isDe ? 'Status prüfen' : 'Refresh'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold cursor-pointer text-red-500"
                    style={{ borderColor: 'var(--outline)' }}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{isDe ? 'Abmelden' : 'Sign out'}</span>
                  </button>
                </div>
              </div>

              {subscriptionTier === 'PRO' && (
                <div
                  className="p-3 rounded-xl border space-y-1.5"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--outline-var)',
                  }}
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-purple-500" />
                      {isDe ? 'TiLe Pro KI-Kontingent (Woche)' : 'TiLe Pro AI Quota (Weekly)'}
                    </span>
                    <span>
                      {weeklyTokenUsage.usedTokens.toLocaleString('de-CH')} /{' '}
                      {weeklyTokenUsage.limitTokens.toLocaleString('de-CH')} Tokens
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-700">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${tokenPercent}%`,
                        backgroundColor: tokenPercent > 90 ? '#EF4444' : '#7C3AED',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <p style={{ color: 'var(--text-secondary)' }}>
                {isDe
                  ? 'Melde dich mit deinem TiLe-Konto an, um dein Plus/Pro-Abo zwischen Android und Desktop zu synchronisieren und Gutscheincodes einzulösen.'
                  : 'Sign in with your TiLe account to sync your Plus/Pro subscription between Android and Desktop and redeem coupons.'}
              </p>

              {!firebaseConfigured && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400">
                  {isDe
                    ? 'Anmeldedienst momentan nicht verfügbar.'
                    : 'Sign-in service currently unavailable.'}
                </p>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={authBusy || !firebaseConfigured}
                  onClick={() => void handleGoogleAuth()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--primary)',
                    color: 'var(--on-primary)',
                  }}
                >
                  <LogIn className="w-4 h-4" />
                  <span>
                    {authBusy
                      ? isDe
                        ? 'Wird geladen…'
                        : 'Loading…'
                      : isDe
                        ? 'Mit Google anmelden (wie auf Android)'
                        : 'Sign in with Google (same as Android)'}
                  </span>
                </button>

                {!googleAuthConfigured && (
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {isDe
                      ? 'Alternativ kannst du dich unten mit E-Mail & Passwort anmelden.'
                      : 'Alternatively, sign in below with Email & Password.'}
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <div className="h-px flex-1" style={{ backgroundColor: 'var(--outline-var)' }} />
                  <span className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    {isDe ? 'oder E-Mail & Passwort' : 'or Email & Password'}
                  </span>
                  <div className="h-px flex-1" style={{ backgroundColor: 'var(--outline-var)' }} />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className="px-3 py-1 rounded-lg font-semibold cursor-pointer"
                  style={{
                    backgroundColor: authMode === 'login' ? 'var(--primary-container)' : 'transparent',
                    color: authMode === 'login' ? 'var(--primary)' : 'var(--text-secondary)',
                  }}
                >
                  {isDe ? 'Anmelden' : 'Sign in'}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('signup')}
                  className="px-3 py-1 rounded-lg font-semibold cursor-pointer"
                  style={{
                    backgroundColor: authMode === 'signup' ? 'var(--primary-container)' : 'transparent',
                    color: authMode === 'signup' ? 'var(--primary)' : 'var(--text-secondary)',
                  }}
                >
                  {isDe ? 'Konto erstellen' : 'Create account'}
                </button>
              </div>

              <form onSubmit={(e) => void handleEmailAuth(e)} className="space-y-2.5">
                {authMode === 'signup' && (
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={isDe ? 'Name (optional)' : 'Display name (optional)'}
                    className="w-full px-3 py-2 rounded-xl border text-xs"
                    style={{
                      backgroundColor: 'var(--surface)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  />
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={isDe ? 'E-Mail-Adresse' : 'Email address'}
                    className="w-full px-3 py-2 rounded-xl border text-xs"
                    style={{
                      backgroundColor: 'var(--surface)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isDe ? 'Passwort (mind. 6 Zeichen)' : 'Password (min. 6 chars)'}
                    className="w-full px-3 py-2 rounded-xl border text-xs"
                    style={{
                      backgroundColor: 'var(--surface)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="submit"
                    disabled={authBusy || !firebaseConfigured}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border font-semibold cursor-pointer disabled:opacity-50"
                    style={{ borderColor: 'var(--outline)' }}
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>
                      {authBusy
                        ? isDe
                          ? 'Wird geladen…'
                          : 'Loading…'
                        : authMode === 'login'
                          ? isDe
                            ? 'Mit E-Mail anmelden'
                            : 'Sign in with Email'
                          : isDe
                            ? 'Registrieren'
                            : 'Sign up'}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Active Discount Banner (managed live in Firebase Console -> config/pricing) */}
        {isDiscountCurrentlyActive(pricingConfig) && (
          <div
            className="p-3.5 rounded-2xl border flex items-center justify-between gap-3 flex-wrap"
            style={{
              backgroundColor: '#10B98118',
              borderColor: '#10B981',
            }}
          >
            <div className="space-y-0.5">
              <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                🎉 {pricingConfig.discountLabel || `-${pricingConfig.discountPercent}% Rabatt aktiv`}
              </p>
              {pricingConfig.discountEndsAt && (
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {isDe ? 'Gültig bis:' : 'Valid until:'}{' '}
                  {new Date(pricingConfig.discountEndsAt).toLocaleDateString()}
                </p>
              )}
            </div>
            {pricingConfig.discountCode && (
              <button
                type="button"
                onClick={() => setCouponCode(pricingConfig.discountCode)}
                className="px-3 py-1 rounded-xl text-[11px] font-bold cursor-pointer bg-emerald-600 text-white"
              >
                {isDe ? `Code „${pricingConfig.discountCode}“ übernehmen` : `Use code "${pricingConfig.discountCode}"`}
              </button>
            )}
          </div>
        )}

        {/* Subscription Plans */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold">{isDe ? 'TiLe-Abo Modelle' : 'TiLe Subscription Plans'}</h3>
            {pricingConfig.trialDays > 0 && (
              <span className="text-[11px] font-semibold" style={{ color: 'var(--primary)' }}>
                {pricingConfig.trialDays} {isDe ? 'Tage kostenlos testen' : 'days free trial'}
              </span>
            )}
          </div>
          <div className="space-y-2">
            {SUBSCRIPTION_PLANS.map((plan) => {
              const isCurrent =
                (userProfile?.plan ?? 'FREE') === plan.code ||
                (!userProfile && plan.code === 'FREE');
              const priceInfo = formatDynamicPlanPrice(plan.code, pricingConfig, isDe);
              return (
                <button
                  key={plan.code}
                  type="button"
                  onClick={() => void handleSelectPlan(plan.code)}
                  className="w-full text-left p-3 rounded-2xl border transition-colors cursor-pointer flex items-start justify-between gap-3"
                  style={{
                    backgroundColor: isCurrent ? 'var(--primary-container)' : 'var(--bg)',
                    borderColor: isCurrent ? 'var(--primary)' : 'var(--outline-var)',
                  }}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs">{plan.title}</span>
                      {priceInfo.hasDiscount && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                          -{pricingConfig.discountPercent}%
                        </span>
                      )}
                      {isCurrent && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold"
                          style={{
                            backgroundColor: 'var(--primary)',
                            color: 'var(--on-primary)',
                          }}
                        >
                          <Check className="w-3 h-3" />
                          {isDe ? 'Aktiv' : 'Active'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {isDe ? plan.subtitleDe : plan.subtitleEn}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {priceInfo.originalLabel && (
                      <span
                        className="block text-[10px] line-through"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {priceInfo.originalLabel}
                      </span>
                    )}
                    <span
                      className="font-bold text-xs"
                      style={{ color: priceInfo.hasDiscount ? '#059669' : 'var(--primary)' }}
                    >
                      {priceInfo.currentLabel}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Coupon Redemption */}
        <div
          className="p-3.5 rounded-2xl border space-y-2"
          style={{
            backgroundColor: 'var(--bg)',
            borderColor: 'var(--outline-var)',
          }}
        >
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4" style={{ color: 'var(--primary)' }} />
            <h3 className="text-xs font-bold">
              {isDe ? 'Gutscheincode einlösen' : 'Redeem Coupon Code'}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
              placeholder={isDe ? 'Code eingeben (z. B. LAUNCH2026)' : 'Enter code (e.g. LAUNCH2026)'}
              className="flex-1 px-3 py-2 rounded-xl border text-xs uppercase"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
            <button
              type="button"
              disabled={couponBusy || !couponCode.trim() || !userProfile}
              onClick={() => void handleRedeemCoupon()}
              className="px-4 py-2 rounded-xl font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              {couponBusy ? '…' : isDe ? 'Einlösen' : 'Redeem'}
            </button>
          </div>
          {!userProfile && (
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {isDe
                ? 'Zum Einlösen eines Gutscheincodes bitte zuerst oben anmelden.'
                : 'Sign in above first to redeem a coupon code.'}
            </p>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
