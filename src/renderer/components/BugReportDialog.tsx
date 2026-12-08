import { useState } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import { ISSUES_URL } from '../../shared/defaults';
import type { SystemInfoSnapshot } from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { ModalDialog } from './ModalDialog';
import { Switch } from './Switch';

interface BugReportDialogProps {
  open: boolean;
  onClose: () => void;
  systemInfo: SystemInfoSnapshot;
  onShowToast: (msg: string) => void;
}

export function BugReportDialog({ open, onClose, systemInfo, onShowToast }: BugReportDialogProps) {
  const { t } = useI18n();
  const [category, setCategory] = useState('bug.cat_bug');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [attachSysInfo, setAttachSysInfo] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const sysText = [
    `App: ${systemInfo.appName} v${systemInfo.version} (${systemInfo.appId})`,
    `OS: ${systemInfo.platform} ${systemInfo.arch} (${systemInfo.osRelease})`,
    `Desktop: ${systemInfo.desktopEnv} (${systemInfo.sessionType})`,
    `Electron: ${systemInfo.electronVersion} · Node: ${systemInfo.nodeVersion}`,
    `Keychain: ${systemInfo.safeStorageAvailable}`,
  ].join('\n');

  const compose = (): { title: string; body: string } => {
    const catLabel = t(category);
    const title = subject.trim()
      ? `[${catLabel}] ${subject.trim()}`
      : `[${catLabel}] TiLe Desktop Report`;
    const parts = [`### Category\n${catLabel}`];
    if (description.trim()) parts.push(`### Description\n${description.trim()}`);
    if (attachSysInfo) parts.push(`### System Information\n\`\`\`text\n${sysText}\n\`\`\``);
    return { title, body: parts.join('\n\n') };
  };

  const handleOpenGitHub = () => {
    if (!subject.trim() && !description.trim()) {
      setErrorMsg(t('bug.empty_error'));
      return;
    }
    setErrorMsg('');
    const { title, body } = compose();
    const url = `${ISSUES_URL}/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
    void window.tileApi.openExternal(url);
    onClose();
  };

  const handleCopy = async () => {
    const { title, body } = compose();
    await window.tileApi.copyText(`# ${title}\n\n${body}\n`);
    onShowToast(t('bug.copied_toast'));
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t('bug.title')}
      closeLabel={t('common.close')}
      maxWidthClass="w-[min(92vw,560px)]"
    >
      <div className="space-y-4">
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          {t('bug.subtitle')}
        </p>

        <div>
          <label htmlFor="bug-cat" className="block text-xs font-semibold mb-1">
            {t('bug.category')}
          </label>
          <select
            id="bug-cat"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border text-sm"
            style={{
              backgroundColor: 'var(--bg)',
              borderColor: 'var(--outline)',
              color: 'var(--text)',
            }}
          >
            <option value="bug.cat_bug">{t('bug.cat_bug')}</option>
            <option value="bug.cat_sync">{t('bug.cat_sync')}</option>
            <option value="bug.cat_feature">{t('bug.cat_feature')}</option>
            <option value="bug.cat_other">{t('bug.cat_other')}</option>
          </select>
        </div>

        <div>
          <label htmlFor="bug-subject" className="block text-xs font-semibold mb-1">
            {t('bug.subject')}
          </label>
          <input
            id="bug-subject"
            type="text"
            autoFocus
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border text-sm"
            style={{
              backgroundColor: 'var(--bg)',
              borderColor: 'var(--outline)',
              color: 'var(--text)',
            }}
          />
        </div>

        <div>
          <label htmlFor="bug-desc" className="block text-xs font-semibold mb-1">
            {t('bug.description')}
          </label>
          <textarea
            id="bug-desc"
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border text-sm resize-y"
            style={{
              backgroundColor: 'var(--bg)',
              borderColor: 'var(--outline)',
              color: 'var(--text)',
            }}
          />
        </div>

        <Switch
          id="bug-sysinfo"
          checked={attachSysInfo}
          onChange={setAttachSysInfo}
          label={t('bug.attach_sysinfo')}
        />

        {attachSysInfo && (
          <pre
            className="p-3 rounded-xl text-xs font-mono overflow-x-auto border"
            style={{
              backgroundColor: 'var(--surface-var)',
              borderColor: 'var(--outline-var)',
              color: 'var(--text-secondary)',
            }}
          >
            {sysText}
          </pre>
        )}

        {errorMsg && (
          <p className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
            {errorMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium border cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--outline)' }}
          >
            <Copy className="w-4 h-4" aria-hidden="true" />
            <span>{t('bug.copy')}</span>
          </button>
          <button
            type="button"
            onClick={handleOpenGitHub}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold cursor-pointer hover:opacity-90"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
            }}
          >
            <span>{t('bug.open_github')}</span>
            <ExternalLink className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
