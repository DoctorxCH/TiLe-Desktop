import { useEffect, useRef, useState } from 'react';
import {
  Bug,
  HelpCircle,
  HeartHandshake,
  Info,
  Keyboard,
  Menu,
  Monitor,
  Moon,
  PenSquare,
  RefreshCw,
  Search,
  Sun,
} from 'lucide-react';
import { useI18n } from '../state/i18nContext';
import type { ThemeMode } from '../../shared/types';

interface HeaderBarProps {
  themeMode: ThemeMode;
  isSyncing: boolean;
  logoUrl: string;
  onToggleSidebar: () => void;
  onCycleTheme: () => void;
  onSyncNow: () => void;
  onComposeNew: () => void;
  onOpenBugReport: () => void;
  onOpenSupport: () => void;
  onOpenAbout: () => void;
  onOpenShortcuts: () => void;
  onOpenCommandPalette: () => void;
  onReopenOnboarding: () => void;
}

export function HeaderBar({
  themeMode,
  isSyncing,
  logoUrl,
  onToggleSidebar,
  onCycleTheme,
  onSyncNow,
  onComposeNew,
  onOpenBugReport,
  onOpenSupport,
  onOpenAbout,
  onOpenShortcuts,
  onOpenCommandPalette,
  onReopenOnboarding,
}: HeaderBarProps) {
  const { language, locales, t, setLanguage } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const langOrder = ['de', 'en', 'sk', 'es', 'fr'] as const;
  const currentIdx = langOrder.indexOf(language);
  const nextLanguage = langOrder[(currentIdx + 1) % langOrder.length];
  const currentFlag = locales[language]?._flag ?? '🇬🇧';
  const nextFlag = locales[nextLanguage]?._flag ?? '🇩🇪';

  const ThemeIcon = themeMode === 'DARK' ? Moon : themeMode === 'LIGHT' ? Sun : Monitor;
  const themeLabel =
    themeMode === 'DARK'
      ? t('header.theme_dark')
      : themeMode === 'LIGHT'
        ? t('header.theme_light')
        : t('header.theme_system');

  return (
    <header
      className="h-14 shrink-0 px-3 sm:px-4 border-b flex items-center justify-between gap-2 select-none"
      style={{
        backgroundColor: 'var(--surface)',
        borderColor: 'var(--outline-var)',
      }}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={t('header.menu')}
          className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          {logoUrl && (
            <img
              src={logoUrl}
              alt=""
              className="w-7 h-7 rounded-lg object-cover shrink-0 shadow-xs"
            />
          )}
          <span className="font-extrabold text-base tracking-tight truncate">
            {t('app.name')}
          </span>
        </div>
      </div>

      {/* Command Palette quick trigger */}
      <button
        type="button"
        onClick={onOpenCommandPalette}
        className="hidden lg:flex items-center justify-between gap-3 w-72 px-3 py-1.5 rounded-xl border text-xs transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
        style={{
          backgroundColor: 'var(--bg)',
          borderColor: 'var(--outline-var)',
          color: 'var(--text-muted)',
        }}
        title="Ctrl+K / Cmd+K"
      >
        <span className="inline-flex items-center gap-2 truncate">
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {language === 'de' ? 'Suchen oder Befehl…' : 'Search or command…'}
          </span>
        </span>
        <kbd
          className="px-1.5 py-0.5 rounded border text-[10px] font-mono shrink-0"
          style={{ borderColor: 'var(--outline)' }}
        >
          Ctrl+K
        </kbd>
      </button>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onComposeNew}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: 'var(--primary)',
            color: 'var(--on-primary)',
          }}
          title="Ctrl+N"
        >
          <PenSquare className="w-4 h-4" aria-hidden="true" />
          <span className="hidden sm:inline">{t('header.compose')}</span>
        </button>

        <button
          type="button"
          onClick={onSyncNow}
          disabled={isSyncing}
          aria-label={t('header.sync')}
          title={`${t('header.sync')} (Ctrl+R)`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-60 cursor-pointer"
          style={{
            borderColor: 'var(--outline)',
            color: 'var(--text)',
          }}
        >
          <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span className="hidden md:inline">
            {isSyncing ? t('header.syncing') : t('header.sync')}
          </span>
        </button>

        {/* Visible DE/EN Flag Switcher directly in HeaderBar */}
        <button
          type="button"
          onClick={() => setLanguage(nextLanguage)}
          aria-label={`Switch language (${language.toUpperCase()} / ${nextLanguage.toUpperCase()})`}
          data-testid="header-language-toggle"
          title={`${locales[language]?._language_name ?? language.toUpperCase()} → ${locales[nextLanguage]?._language_name ?? nextLanguage.toUpperCase()}`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
          style={{
            borderColor: 'var(--outline)',
            backgroundColor: 'var(--surface-var)',
          }}
        >
          <span aria-hidden="true" className="text-sm leading-none">
            {currentFlag}
          </span>
          <span>{language.toUpperCase()}</span>
          <span className="opacity-45" aria-hidden="true">
            / {nextFlag}
          </span>
        </button>

        <button
          type="button"
          onClick={onCycleTheme}
          aria-label={themeLabel}
          title={themeLabel}
          className="p-2 rounded-xl border transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
          style={{ borderColor: 'var(--outline)' }}
        >
          <ThemeIcon className="w-4 h-4" aria-hidden="true" />
        </button>

        {/* Direct Report Bug / Contact button in HeaderBar */}
        <button
          type="button"
          onClick={onOpenBugReport}
          aria-label={t('header.report_bug')}
          title={t('header.report_bug')}
          data-testid="header-bug-report-btn"
          className="p-2 rounded-xl border transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
          style={{ borderColor: 'var(--outline)' }}
        >
          <Bug className="w-4 h-4" aria-hidden="true" />
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label={t('header.menu')}
            className="p-2 rounded-xl border transition-colors hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            style={{ borderColor: 'var(--outline)' }}
          >
            <HelpCircle className="w-4 h-4" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-60 rounded-2xl border p-1.5 shadow-xl z-50"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline)',
              }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSupport();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-left hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <HeartHandshake className="w-4 h-4" style={{ color: 'var(--tertiary)' }} aria-hidden="true" />
                <span>{t('header.support')}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenBugReport();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-left hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <Bug className="w-4 h-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                <span>{t('header.report_bug')}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenShortcuts();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-left hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <Keyboard className="w-4 h-4" aria-hidden="true" />
                <span>{t('header.shortcuts')}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onReopenOnboarding();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-left hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                <span>{t('header.reopen_onboarding')}</span>
              </button>
              <div className="my-1 border-t" style={{ borderColor: 'var(--outline-var)' }} />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenAbout();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-left hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <Info className="w-4 h-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                <span>{t('header.about')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
