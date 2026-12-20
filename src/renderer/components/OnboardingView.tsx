import { useState } from 'react';
import { Calendar, LayoutGrid, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { useI18n } from '../state/i18nContext';
import { ModalDialog } from './ModalDialog';

interface OnboardingViewProps {
  open: boolean;
  logoUrl: string;
  onComplete: () => Promise<void>;
  onAddAccount: () => void;
}

export function OnboardingView({
  open,
  logoUrl,
  onComplete,
  onAddAccount,
}: OnboardingViewProps) {
  const { t, language, setLanguage } = useI18n();
  const [step, setStep] = useState(0);

  return (
    <ModalDialog
      open={open}
      onClose={() => void onComplete()}
      title={t('onboarding.welcome_title')}
      maxWidthClass="w-[min(94vw,660px)]"
      closeLabel={t('common.close')}
    >
      <div className="space-y-5">
        {step === 0 ? (
          <>
            <div className="flex flex-col items-center text-center gap-3 py-2">
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt="TiLe Logo"
                  className="w-16 h-16 rounded-2xl object-cover shadow"
                />
              )}
              <h2 className="text-xl font-extrabold">{t('onboarding.welcome_title')}</h2>
              <p className="text-xs max-w-md leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {t('onboarding.welcome_sub')}
              </p>

              {/* Language selector */}
              <div className="flex items-center justify-center flex-wrap gap-1.5 pt-1">
                {(
                  [
                    { code: 'de', label: '🇩🇪 Deutsch' },
                    { code: 'en', label: '🇬🇧 English' },
                    { code: 'sk', label: '🇸🇰 Slovenčina' },
                    { code: 'es', label: '🇪🇸 Español' },
                    { code: 'fr', label: '🇫🇷 Français' },
                  ] as const
                ).map((lang) => {
                  const active = language === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => setLanguage(lang.code)}
                      className="px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--primary-container)' : 'var(--bg)',
                        borderColor: active ? 'var(--primary)' : 'var(--outline)',
                        color: active ? 'var(--primary)' : 'var(--text-secondary)',
                      }}
                    >
                      {lang.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                className="p-4 rounded-2xl border space-y-1"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline-var)',
                }}
              >
                <LayoutGrid className="w-5 h-5 text-blue-500 mb-1" />
                <p className="text-xs font-bold">{t('onboarding.tile1_title')}</p>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {t('onboarding.tile1_sub')}
                </p>
              </div>
              <div
                className="p-4 rounded-2xl border space-y-1"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline-var)',
                }}
              >
                <Sparkles className="w-5 h-5 text-amber-500 mb-1" />
                <p className="text-xs font-bold">{t('onboarding.tile2_title')}</p>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {t('onboarding.tile2_sub')}
                </p>
              </div>
              <div
                className="p-4 rounded-2xl border space-y-1"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline-var)',
                }}
              >
                <Calendar className="w-5 h-5 text-teal-500 mb-1" />
                <p className="text-xs font-bold">{t('onboarding.tile3_title')}</p>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {t('onboarding.tile3_sub')}
                </p>
              </div>
              <div
                className="p-4 rounded-2xl border space-y-1"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline-var)',
                }}
              >
                <ShieldCheck className="w-5 h-5 text-emerald-500 mb-1" />
                <p className="text-xs font-bold">{t('onboarding.tile4_title')}</p>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {t('onboarding.tile4_sub')}
                </p>
              </div>
            </div>
          </>
        ) : (
          <div className="py-6 text-center space-y-4">
            <div
              className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
              style={{
                backgroundColor: 'var(--primary-container)',
                color: 'var(--on-primary-container)',
              }}
            >
              <Mail className="w-6 h-6" />
            </div>
            <p className="text-sm font-medium max-w-md mx-auto">
              {t('onboarding.connect_prompt')}
            </p>
            <button
              type="button"
              onClick={async () => {
                await onComplete();
                onAddAccount();
              }}
              className="px-5 py-2.5 rounded-full text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              {t('sidebar.add_account')}
            </button>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t" style={{ borderColor: 'var(--outline-var)' }}>
          <button
            type="button"
            onClick={() => void onComplete()}
            className="px-3.5 py-2 rounded-xl border text-xs font-medium cursor-pointer"
            style={{ borderColor: 'var(--outline)' }}
          >
            {t('onboarding.skip')}
          </button>

          {step === 0 ? (
            <button
              type="button"
              autoFocus
              onClick={() => setStep(1)}
              className="px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              Next →
            </button>
          ) : (
            <button
              type="button"
              autoFocus
              onClick={() => void onComplete()}
              className="px-5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              {t('onboarding.start')}
            </button>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
