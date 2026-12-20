import { useEffect, useState, type DragEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MailCheck,
  Server,
  Upload,
} from 'lucide-react';
import { detectPresetForEmail } from '../../shared/imapPresets';
import type {
  AppBootstrapData,
  MailAccount,
  SecurityType,
  UserSettings,
} from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { formatIpcError, isValidGuid } from '../utils/formatError';
import { ModalDialog } from './ModalDialog';

interface AddAccountDialogProps {
  open: boolean;
  editingAccount: MailAccount | null;
  settings: UserSettings;
  outlookBannerUrl: string;
  onClose: () => void;
  onSaved: (nextData: AppBootstrapData) => void;
  onShowToast: (msg: string, isError?: boolean) => void;
}

interface QuickProvider {
  id: string;
  label: string;
  badge: string;
  color: string;
  sampleDomain: string;
}

const EUROPEAN_QUICK_PROVIDERS: readonly QuickProvider[] = [
  { id: 'gmail', label: 'Google / Gmail', badge: 'G', color: '#EA4335', sampleDomain: 'gmail.com' },
  { id: 'bluewin', label: 'Bluewin', badge: 'B', color: '#001155', sampleDomain: 'bluewin.ch' },
  { id: 'infomaniak', label: 'Infomaniak', badge: 'ik', color: '#0098FF', sampleDomain: 'ik.me' },
  { id: 'sunrise', label: 'Sunrise', badge: 'S', color: '#DA291C', sampleDomain: 'sunrise.ch' },
  { id: 'gmx', label: 'GMX', badge: 'G', color: '#1C449B', sampleDomain: 'gmx.ch' },
  { id: 'webde', label: 'WEB.DE', badge: 'W', color: '#FFCC00', sampleDomain: 'web.de' },
  { id: 'telekom', label: 'Telekom', badge: 'T', color: '#E20074', sampleDomain: 't-online.de' },
  { id: 'icloud', label: 'iCloud', badge: 'iC', color: '#3693F3', sampleDomain: 'icloud.com' },
  { id: 'a1', label: 'A1 Mail', badge: 'A1', color: '#DA291C', sampleDomain: 'a1.net' },
  { id: 'orange', label: 'Orange', badge: 'O', color: '#FF7900', sampleDomain: 'orange.fr' },
];

export function AddAccountDialog({
  open,
  editingAccount,
  settings,
  outlookBannerUrl,
  onClose,
  onSaved,
  onShowToast,
}: AddAccountDialogProps) {
  const { t } = useI18n();

  const [outlookClientId, setOutlookClientId] = useState('');
  const [connectingOutlook, setConnectingOutlook] = useState(false);
  const [outlookError, setOutlookError] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [providerName, setProviderName] = useState('Custom IMAP');
  const [imapHost, setImapHost] = useState('');
  const [imapPort, setImapPort] = useState(993);
  const [imapSecurity, setImapSecurity] = useState<SecurityType>('SSL_TLS');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpSecurity, setSmtpSecurity] = useState<SecurityType>('SSL_TLS');
  const [username, setUsername] = useState('');
  const [customSignature, setCustomSignature] = useState('');
  const [presetHintKey, setPresetHintKey] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [scanningImage, setScanningImage] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const savedClientId = settings.outlookClientId || '';
    setOutlookClientId(isValidGuid(savedClientId) ? savedClientId : '');
    setOutlookError(null);
    setConnectingOutlook(false);
    setTestResult(null);
    if (editingAccount) {
      setEmail(editingAccount.email);
      setDisplayName(editingAccount.displayName);
      setPassword('');
      setProviderName(editingAccount.providerName);
      setImapHost(editingAccount.imapHost);
      setImapPort(editingAccount.imapPort);
      setImapSecurity(editingAccount.imapSecurity);
      setSmtpHost(editingAccount.smtpHost);
      setSmtpPort(editingAccount.smtpPort);
      setSmtpSecurity(editingAccount.smtpSecurity);
      setUsername(editingAccount.username);
      setCustomSignature(editingAccount.customSignature);
      setPresetHintKey(null);
      setShowAdvanced(true);
    } else {
      setEmail('');
      setDisplayName('');
      setPassword('');
      setProviderName('Custom IMAP');
      setImapHost('');
      setImapPort(993);
      setImapSecurity('SSL_TLS');
      setSmtpHost('');
      setSmtpPort(465);
      setSmtpSecurity('SSL_TLS');
      setUsername('');
      setCustomSignature('');
      setPresetHintKey(null);
      setShowAdvanced(false);
    }
  }, [open, editingAccount, settings.outlookClientId]);

  const handleEmailChange = (value: string) => {
    setEmail(value);
    if (!editingAccount) {
      if (!username || username === email) setUsername(value.trim());
      if (!displayName && value.includes('@')) {
        setDisplayName(value.split('@')[0]);
      }
      const preset = detectPresetForEmail(value);
      if (preset) {
        setProviderName(preset.providerName);
        setImapHost(preset.imapHost);
        setImapPort(preset.imapPort);
        setImapSecurity(preset.imapSecurity);
        setSmtpHost(preset.smtpHost);
        setSmtpPort(preset.smtpPort);
        setSmtpSecurity(preset.smtpSecurity);
        setPresetHintKey(preset.hintKey ?? null);
      }
    }
  };

  const applyScannedCredentials = (creds: {
    email: string;
    displayName: string;
    username: string;
    password: string;
    imapHost: string;
    imapPort: number;
    smtpHost: string;
    smtpPort: number;
    notes: string;
  }) => {
    if (creds.email) handleEmailChange(creds.email);
    if (creds.displayName) setDisplayName(creds.displayName);
    if (creds.username) setUsername(creds.username);
    if (creds.password) setPassword(creds.password);
    if (creds.imapHost) {
      setImapHost(creds.imapHost);
      setShowAdvanced(true);
    }
    if (creds.imapPort > 0) setImapPort(creds.imapPort);
    if (creds.smtpHost) setSmtpHost(creds.smtpHost);
    if (creds.smtpPort > 0) setSmtpPort(creds.smtpPort);
    onShowToast(creds.notes || 'Credentials extracted via AI');
  };

  const handlePickImageScan = async () => {
    setScanningImage(true);
    try {
      const creds = await window.tileApi.aiScanCredentialsImage();
      if (creds) applyScannedCredentials(creds);
    } catch (err) {
      onShowToast(formatIpcError(err), true);
    } finally {
      setScanningImage(false);
    }
  };

  const handleDropImage = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files[0];
    if (!file || !file.type.startsWith('image/')) return;
    setScanningImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read dropped image'));
        reader.readAsDataURL(file);
      });
      const creds = await window.tileApi.aiScanCredentialsFromDataUrl(dataUrl);
      applyScannedCredentials(creds);
    } catch (err) {
      onShowToast(formatIpcError(err), true);
    } finally {
      setScanningImage(false);
    }
  };

  const handleConnectOutlook = async () => {
    const trimmed = outlookClientId.trim();
    if (trimmed && !isValidGuid(trimmed)) {
      const msg = trimmed.includes('@')
        ? 'Please enter the Azure Application (Client) ID (GUID), not your Outlook email address.'
        : 'Invalid Client ID format. Expected a GUID (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx).';
      setOutlookError(msg);
      onShowToast(msg, true);
      return;
    }
    setOutlookError(null);
    setConnectingOutlook(true);
    try {
      const next = await window.tileApi.connectOutlook(trimmed || undefined);
      onSaved(next);
      onClose();
    } catch (err) {
      const msg = formatIpcError(err);
      setOutlookError(msg);
      onShowToast(msg, true);
    } finally {
      setConnectingOutlook(false);
    }
  };

  const handleTest = async () => {
    if (!editingAccount && !password) {
      setTestResult({
        ok: false,
        msg: 'Please enter a password or app password to test the connection.',
      });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await window.tileApi.testImapConnection({
        existingAccountId: editingAccount?.id,
        host: imapHost.trim(),
        port: imapPort,
        security: imapSecurity,
        username: (username || email).trim(),
        password,
      });
      setTestResult({ ok: res.success, msg: res.summary });
    } catch (err) {
      setTestResult({ ok: false, msg: formatIpcError(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!email.trim() || !imapHost.trim()) {
      onShowToast('Email and IMAP host are required.', true);
      return;
    }
    if (!editingAccount && !password) {
      onShowToast('Password is required for new IMAP accounts.', true);
      return;
    }
    setSaving(true);
    try {
      const next = await window.tileApi.saveImapAccount({
        existingId: editingAccount?.id,
        email: email.trim(),
        displayName: displayName.trim() || email.trim(),
        providerName,
        imapHost: imapHost.trim(),
        imapPort,
        imapSecurity,
        smtpHost: smtpHost.trim() || imapHost.replace(/^imap\./i, 'smtp.'),
        smtpPort,
        smtpSecurity,
        username: (username || email).trim(),
        plainPassword: password,
        customSignature,
      });
      onSaved(next);
      onClose();
    } catch (err) {
      onShowToast(formatIpcError(err), true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={editingAccount ? t('account_dialog.title_edit') : t('account_dialog.title_add')}
      maxWidthClass="w-[min(94vw,680px)]"
      closeLabel={t('common.close')}
    >
      <div className="space-y-4 text-xs">
        {/* Outlook OAuth2 card (for new accounts) */}
        {!editingAccount && (
          <div
            className="p-3.5 rounded-2xl border flex items-center gap-3.5 flex-wrap sm:flex-nowrap"
            style={{
              backgroundColor: 'var(--bg)',
              borderColor: 'var(--outline)',
            }}
          >
            {outlookBannerUrl && (
              <img
                src={outlookBannerUrl}
                alt="Microsoft Outlook"
                className="w-16 h-16 rounded-xl object-cover shrink-0"
              />
            )}
            <div className="flex-1 min-w-0 space-y-1.5">
              <p className="text-sm font-bold">{t('account_dialog.outlook_title')}</p>
              <p style={{ color: 'var(--text-secondary)' }}>{t('account_dialog.outlook_sub')}</p>
              <div className="flex items-center gap-2 flex-wrap pt-1">
                <button
                  type="button"
                  disabled={connectingOutlook}
                  onClick={() => void handleConnectOutlook()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--primary)',
                    color: 'var(--on-primary)',
                  }}
                >
                  <MailCheck className="w-4 h-4" />
                  <span>
                    {connectingOutlook ? t('common.loading') : t('account_dialog.outlook_connect')}
                  </span>
                </button>
                {connectingOutlook && (
                  <button
                    type="button"
                    onClick={() => {
                      setConnectingOutlook(false);
                      setOutlookError(null);
                    }}
                    className="px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer"
                    style={{ borderColor: 'var(--outline)' }}
                  >
                    {t('common.cancel')}
                  </button>
                )}
              </div>
              {outlookError && (
                <p className="text-[11px] text-red-500 pt-0.5">{outlookError}</p>
              )}
            </div>
          </div>
        )}

        {/* European Provider Quick-Picker */}
        {!editingAccount && (
          <div className="space-y-1.5">
            <p className="font-semibold text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              Anbieter schnell auswählen (IMAP)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {EUROPEAN_QUICK_PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    const preset = detectPresetForEmail(`user@${p.sampleDomain}`);
                    if (preset) {
                      setProviderName(preset.providerName);
                      setImapHost(preset.imapHost);
                      setImapPort(preset.imapPort);
                      setImapSecurity(preset.imapSecurity);
                      setSmtpHost(preset.smtpHost);
                      setSmtpPort(preset.smtpPort);
                      setSmtpSecurity(preset.smtpSecurity);
                      setPresetHintKey(preset.hintKey ?? null);
                      setShowAdvanced(true);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor:
                      providerName.toLowerCase().includes(p.id) ||
                      providerName.toLowerCase() === p.label.toLowerCase()
                        ? 'var(--primary)'
                        : 'var(--outline-var)',
                  }}
                >
                  <span
                    className="w-4 h-4 rounded-md text-[9px] font-extrabold text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: p.color }}
                  >
                    {p.badge}
                  </span>
                  <span>{p.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* AI Screenshot / Credential Scanner */}
        {!editingAccount && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => void handleDropImage(e)}
            className={`p-3 rounded-2xl border border-dashed flex items-center justify-between gap-3 transition-colors ${
              dragActive ? 'bg-blue-500/10' : ''
            }`}
            style={{
              borderColor: dragActive ? 'var(--primary)' : 'var(--outline)',
              backgroundColor: dragActive ? undefined : 'var(--bg)',
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--primary-container)',
                  color: 'var(--on-primary-container)',
                }}
              >
                <Camera className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-xs">{t('account_dialog.scan_title')}</p>
                <p className="truncate" style={{ color: 'var(--text-secondary)' }}>
                  {t('account_dialog.scan_sub')}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={scanningImage}
              onClick={() => void handlePickImageScan()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold cursor-pointer shrink-0 disabled:opacity-50"
              style={{ borderColor: 'var(--outline)' }}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{scanningImage ? t('common.loading') : t('account_dialog.scan_pick')}</span>
            </button>
          </div>
        )}

        {/* IMAP Form */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="acc-email" className="block font-semibold mb-1">
              {t('account_dialog.email')}
            </label>
            <input
              id="acc-email"
              type="email"
              autoFocus={!editingAccount}
              value={email}
              onChange={(e) => handleEmailChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-xs"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>

          <div>
            <label htmlFor="acc-display" className="block font-semibold mb-1">
              {t('account_dialog.display_name')}
            </label>
            <input
              id="acc-display"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-xs"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>
        </div>

        {presetHintKey && (
          <div
            className="px-3 py-2 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--primary-container)',
              borderColor: 'var(--primary)',
              color: 'var(--on-primary-container)',
            }}
          >
            <span className="font-bold">{providerName}:</span> {t(presetHintKey)}
          </div>
        )}

        <div>
          <label htmlFor="acc-password" className="block font-semibold mb-1">
            {editingAccount
              ? t('account_dialog.password_edit_hint')
              : t('account_dialog.password')}
          </label>
          <input
            id="acc-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--bg)',
              borderColor: 'var(--outline)',
              color: 'var(--text)',
            }}
          />
        </div>

        {/* Advanced Server Section */}
        <div
          className="rounded-2xl border overflow-hidden"
          style={{ borderColor: 'var(--outline-var)' }}
        >
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--bg)' }}
          >
            <span className="inline-flex items-center gap-2">
              <Server className="w-3.5 h-3.5" />
              <span>{t('account_dialog.advanced')}</span>
            </span>
            {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showAdvanced && (
            <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 border-t" style={{ borderColor: 'var(--outline-var)' }}>
              <div>
                <label className="block font-semibold mb-1">{t('account_dialog.imap_host')}</label>
                <input
                  type="text"
                  value={imapHost}
                  onChange={(e) => setImapHost(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border text-xs"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">{t('account_dialog.imap_port')}</label>
                  <input
                    type="number"
                    value={imapPort}
                    onChange={(e) => setImapPort(Number(e.target.value) || 993)}
                    className="w-full px-2.5 py-1.5 rounded-xl border text-xs"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">{t('account_dialog.security')}</label>
                  <select
                    value={imapSecurity}
                    onChange={(e) => setImapSecurity(e.target.value as SecurityType)}
                    className="w-full px-2 py-1.5 rounded-xl border text-xs"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  >
                    <option value="SSL_TLS">SSL/TLS</option>
                    <option value="STARTTLS">STARTTLS</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">{t('account_dialog.smtp_host')}</label>
                <input
                  type="text"
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border text-xs"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold mb-1">{t('account_dialog.smtp_port')}</label>
                  <input
                    type="number"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(Number(e.target.value) || 465)}
                    className="w-full px-2.5 py-1.5 rounded-xl border text-xs"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">{t('account_dialog.security')}</label>
                  <select
                    value={smtpSecurity}
                    onChange={(e) => setSmtpSecurity(e.target.value as SecurityType)}
                    className="w-full px-2 py-1.5 rounded-xl border text-xs"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--outline)',
                      color: 'var(--text)',
                    }}
                  >
                    <option value="SSL_TLS">SSL/TLS</option>
                    <option value="STARTTLS">STARTTLS</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">{t('account_dialog.username')}</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl border text-xs"
                  style={{
                    backgroundColor: 'var(--bg)',
                    borderColor: 'var(--outline)',
                    color: 'var(--text)',
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div>
          <label htmlFor="acc-sig" className="block font-semibold mb-1">
            {t('account_dialog.signature')}
          </label>
          <textarea
            id="acc-sig"
            rows={2}
            value={customSignature}
            onChange={(e) => setCustomSignature(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--bg)',
              borderColor: 'var(--outline)',
              color: 'var(--text)',
            }}
          />
        </div>

        {testResult && (
          <div
            className="p-2.5 rounded-xl border flex items-center gap-2 text-xs"
            style={{
              borderColor: testResult.ok ? '#10B981' : '#EF4444',
              backgroundColor: testResult.ok ? '#10B98115' : '#EF444415',
            }}
          >
            <CheckCircle2 className={`w-4 h-4 shrink-0 ${testResult.ok ? 'text-emerald-500' : 'text-red-500'}`} />
            <span>{testResult.msg}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2">
          <button
            type="button"
            disabled={testing || !imapHost.trim()}
            onClick={() => void handleTest()}
            className="px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{ borderColor: 'var(--outline)' }}
          >
            {testing ? t('common.loading') : t('account_dialog.test_btn')}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border text-xs font-medium cursor-pointer"
              style={{ borderColor: 'var(--outline)' }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              {saving ? t('common.loading') : t('account_dialog.save_btn')}
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
