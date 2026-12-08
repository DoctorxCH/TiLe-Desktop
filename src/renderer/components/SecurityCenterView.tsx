import { useState } from 'react';
import { Copy, KeyRound, Lock, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { formatMessage } from '../../shared/i18n';
import type {
  AppBootstrapData,
  EncryptionKey,
  OwnKeyInfo,
  UserSettings,
} from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { ModalDialog } from './ModalDialog';
import { Switch } from './Switch';

interface SecurityCenterViewProps {
  settings: UserSettings;
  ownKeyInfo: OwnKeyInfo;
  trustedKeys: EncryptionKey[];
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  onRefreshData: (nextData: AppBootstrapData) => void;
  onShowToast: (msg: string, isError?: boolean) => void;
}

export function SecurityCenterView({
  settings,
  ownKeyInfo,
  trustedKeys,
  onUpdateSettings,
  onRefreshData,
  onShowToast,
}: SecurityCenterViewProps) {
  const { language, locales, t } = useI18n();
  const dict = locales[language] ?? {};
  const fallback = locales.en ?? {};

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [keyEmail, setKeyEmail] = useState('');
  const [keyName, setKeyName] = useState('');
  const [keyPem, setKeyPem] = useState('');

  const handleSaveKey = async () => {
    if (!keyEmail.trim() || !keyPem.trim()) return;
    try {
      const next = await window.tileApi.addTrustedKey({
        email: keyEmail.trim(),
        displayName: keyName.trim() || keyEmail.trim(),
        publicKeyBase64: keyPem.trim(),
      });
      onRefreshData(next);
      setAddModalOpen(false);
      setKeyEmail('');
      setKeyName('');
      setKeyPem('');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <div className="space-y-5">
      <div
        className="p-4 rounded-2xl border space-y-1.5"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--outline-var)',
        }}
      >
        <div className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--primary)' }}>
          <ShieldCheck className="w-4 h-4" />
          <span>{t('security.intro_title')}</span>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {t('security.intro_body')}
        </p>
      </div>

      {/* Privacy & E2EE Toggles */}
      <div
        className="p-4 rounded-2xl border space-y-2 divide-y"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--outline-var)',
        }}
      >
        <Switch
          checked={settings.blockRemoteImages}
          onChange={(v) => void onUpdateSettings({ blockRemoteImages: v })}
          label={t('security.block_images')}
          subtitle={t('security.block_images_sub')}
        />
        <div className="pt-2">
          <Switch
            checked={settings.autoDecryptIncoming}
            onChange={(v) => void onUpdateSettings({ autoDecryptIncoming: v })}
            label={t('security.auto_decrypt')}
            subtitle={t('security.auto_decrypt_sub')}
          />
        </div>
        <div className="pt-2">
          <Switch
            checked={settings.encryptByDefault}
            onChange={(v) => void onUpdateSettings({ encryptByDefault: v })}
            label={t('security.encrypt_default')}
            subtitle={t('security.encrypt_default_sub')}
          />
        </div>
      </div>

      {/* Own Key */}
      <div
        className="p-4 rounded-2xl border space-y-3"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--outline-var)',
        }}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-sm font-bold">
            <KeyRound className="w-4 h-4 text-emerald-500" />
            <span>{t('security.own_key_title')}</span>
          </div>
          <span
            className="text-xs font-mono px-2 py-0.5 rounded bg-black/5 dark:bg-white/10"
            style={{ color: 'var(--text-secondary)' }}
          >
            {formatMessage(dict, fallback, 'security.fingerprint', {
              fp: ownKeyInfo.fingerprint,
            })}
          </span>
        </div>

        <pre
          className="text-[11px] font-mono p-2.5 rounded-xl border overflow-x-auto max-h-28 select-all"
          style={{
            backgroundColor: 'var(--bg)',
            borderColor: 'var(--outline)',
            color: 'var(--text-secondary)',
          }}
        >
          {ownKeyInfo.publicKeyBase64}
        </pre>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={async () => {
              await window.tileApi.copyText(ownKeyInfo.publicKeyBase64);
              onShowToast(t('security.copy_key'));
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer"
            style={{ borderColor: 'var(--outline)' }}
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{t('security.copy_key')}</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const next = await window.tileApi.saveOwnKeyAsSelfRecipient();
              onRefreshData(next);
              onShowToast(t('security.self_test'));
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer"
            style={{ borderColor: 'var(--outline)' }}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{t('security.self_test')}</span>
          </button>
        </div>
      </div>

      {/* Trusted Keys */}
      <div
        className="p-4 rounded-2xl border space-y-3"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--outline-var)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold">
            {formatMessage(dict, fallback, 'security.trusted_keys', {
              count: trustedKeys.length,
            })}
          </h3>
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('security.add_key')}</span>
          </button>
        </div>

        {trustedKeys.length === 0 ? (
          <p className="text-xs py-4 text-center" style={{ color: 'var(--text-secondary)' }}>
            {t('security.no_keys')}
          </p>
        ) : (
          <div className="space-y-2">
            {trustedKeys.map((k) => (
              <div
                key={k.email}
                className="p-3 rounded-xl border flex items-center justify-between gap-3 text-xs"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline-var)',
                }}
              >
                <div className="min-w-0">
                  <p className="font-bold truncate">
                    {k.displayName} &lt;{k.email}&gt;
                  </p>
                  <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {k.fingerprint}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = await window.tileApi.deleteTrustedKey(k.email);
                    onRefreshData(next);
                  }}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Key Dialog */}
      <ModalDialog
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title={t('security.add_key')}
        closeLabel={t('common.close')}
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">{t('security.key_email')}</label>
            <input
              type="email"
              autoFocus
              value={keyEmail}
              onChange={(e) => setKeyEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">{t('security.key_name')}</label>
            <input
              type="text"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">{t('security.key_pem')}</label>
            <textarea
              rows={5}
              value={keyPem}
              onChange={(e) => setKeyPem(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border font-mono text-[11px]"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="px-4 py-2 rounded-xl border font-medium cursor-pointer"
              style={{ borderColor: 'var(--outline)' }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveKey()}
              className="px-4 py-2 rounded-xl font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
