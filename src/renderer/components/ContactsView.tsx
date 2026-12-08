import { useMemo, useState } from 'react';
import {
  Building2,
  CalendarPlus,
  Download,
  Edit3,
  Mail,
  Phone,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { ACCOUNT_ACCENT_COLORS } from '../../shared/defaults';
import { formatMessage } from '../../shared/i18n';
import type { AppBootstrapData, AppContact } from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { ModalDialog } from './ModalDialog';
import { Switch } from './Switch';

interface ContactsViewProps {
  contacts: AppContact[];
  onRefreshData: (nextData: AppBootstrapData) => void;
  onComposeTo: (email: string) => void;
  onScheduleWithContact: (contact: AppContact) => Promise<void>;
  onFilterEmailsByContact: (email: string) => void;
  onShowToast: (msg: string, isError?: boolean) => void;
}

export function ContactsView({
  contacts,
  onRefreshData,
  onComposeTo,
  onScheduleWithContact,
  onFilterEmailsByContact,
  onShowToast,
}: ContactsViewProps) {
  const { language, locales, t } = useI18n();
  const dict = locales[language] ?? {};
  const fallback = locales.en ?? {};

  const [query, setQuery] = useState('');
  const [vipOnly, setVipOnly] = useState(false);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<AppContact | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [notes, setNotes] = useState('');
  const [isVip, setIsVip] = useState(false);

  const vipCount = useMemo(() => contacts.filter((c) => c.isVip).length, [contacts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts.filter((c) => {
      if (vipOnly && !c.isVip) return false;
      if (!q) return true;
      return `${c.name} ${c.email} ${c.company} ${c.phone}`.toLowerCase().includes(q);
    });
  }, [contacts, query, vipOnly]);

  const openEditor = (contact: AppContact | null) => {
    setEditingContact(contact);
    setName(contact?.name ?? '');
    setEmail(contact?.email ?? '');
    setPhone(contact?.phone ?? '');
    setCompany(contact?.company ?? '');
    setNotes(contact?.notes ?? '');
    setIsVip(contact?.isVip ?? false);
    setEditorOpen(true);
  };

  const handleSave = async () => {
    if (!email.trim()) return;
    try {
      const next = await window.tileApi.upsertContact({
        id: editingContact?.id,
        name: name.trim() || email.trim(),
        email: email.trim(),
        phone: phone.trim(),
        company: company.trim(),
        notes: notes.trim(),
        isVip,
        avatarColorIndex:
          editingContact?.avatarColorIndex ??
          Math.abs(email.trim().charCodeAt(0)) % ACCOUNT_ACCENT_COLORS.length,
        createdAt: editingContact?.createdAt ?? Date.now(),
        lastContactedAt: editingContact?.lastContactedAt ?? Date.now(),
      });
      onRefreshData(next);
      setEditorOpen(false);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <div className="h-full flex flex-col min-h-0 p-6 gap-4 max-w-6xl mx-auto">
      <div className="flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div>
          <h1 className="text-xl font-bold">{t('contacts.title')}</h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {formatMessage(dict, fallback, 'contacts.subtitle', { count: contacts.length })}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={async () => {
              const res = await window.tileApi.importVCardDialog();
              onRefreshData(res.data);
              if (res.imported > 0) onShowToast(`${res.imported} imported`);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer"
            style={{ borderColor: 'var(--outline)' }}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{t('contacts.import_vcf')}</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const ok = await window.tileApi.exportVCardDialog();
              if (ok) onShowToast('vCard exported');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer"
            style={{ borderColor: 'var(--outline)' }}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('contacts.export_vcf')}</span>
          </button>

          <button
            type="button"
            onClick={() => openEditor(null)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
            }}
          >
            <Plus className="w-4 h-4" />
            <span>{t('contacts.new')}</span>
          </button>
        </div>
      </div>

      {/* Search + All/VIP */}
      <div className="flex items-center gap-3 flex-wrap shrink-0">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('contacts.search_placeholder')}
            className="w-full pl-9 pr-3 py-2 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--outline)',
              color: 'var(--text)',
            }}
          />
        </div>

        <button
          type="button"
          onClick={() => setVipOnly(false)}
          className="px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer"
          style={{
            backgroundColor: !vipOnly ? 'var(--primary-container)' : 'transparent',
            color: !vipOnly ? 'var(--on-primary-container)' : 'var(--text-secondary)',
            borderColor: !vipOnly ? 'var(--primary)' : 'var(--outline)',
          }}
        >
          {formatMessage(dict, fallback, 'contacts.all', { count: contacts.length })}
        </button>

        <button
          type="button"
          onClick={() => setVipOnly(true)}
          className="px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer"
          style={{
            backgroundColor: vipOnly ? 'var(--primary-container)' : 'transparent',
            color: vipOnly ? 'var(--on-primary-container)' : 'var(--text-secondary)',
            borderColor: vipOnly ? 'var(--primary)' : 'var(--outline)',
          }}
        >
          {formatMessage(dict, fallback, 'contacts.vip_only', { count: vipCount })}
        </button>
      </div>

      {/* Contacts Grid */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {filtered.length === 0 ? (
          <div className="py-14 text-center flex flex-col items-center">
            <Users className="w-10 h-10 mb-2" style={{ color: 'var(--primary)' }} />
            <h2 className="text-sm font-bold">{t('contacts.empty_title')}</h2>
            <p className="text-xs mt-1 max-w-xs" style={{ color: 'var(--text-secondary)' }}>
              {t('contacts.empty_sub')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((contact) => {
              const color =
                ACCOUNT_ACCENT_COLORS[contact.avatarColorIndex % ACCOUNT_ACCENT_COLORS.length];
              return (
                <div
                  key={contact.id}
                  className="p-4 rounded-2xl border flex flex-col justify-between gap-3"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--outline-var)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0"
                        style={{ backgroundColor: color }}
                      >
                        {(contact.name || contact.email).charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate">{contact.name || contact.email}</p>
                        <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                          {contact.email}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = await window.tileApi.toggleContactVip(contact.id);
                        onRefreshData(next);
                      }}
                      className="p-1 rounded-lg cursor-pointer"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          contact.isVip ? 'fill-amber-400 text-amber-400' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {(contact.company || contact.phone || contact.notes) && (
                    <div className="text-xs space-y-1" style={{ color: 'var(--text-secondary)' }}>
                      {contact.company && (
                        <p className="flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{contact.company}</span>
                        </p>
                      )}
                      {contact.phone && (
                        <p className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 shrink-0" />
                          <span>{contact.phone}</span>
                        </p>
                      )}
                      {contact.notes && <p className="line-clamp-2">{contact.notes}</p>}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-1 pt-2 border-t" style={{ borderColor: 'var(--outline-var)' }}>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title={t('contacts.compose')}
                        onClick={() => onComposeTo(contact.email)}
                        className="p-1.5 rounded-lg border cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                        style={{ borderColor: 'var(--outline)' }}
                      >
                        <Mail className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title={t('contacts.schedule')}
                        onClick={() => void onScheduleWithContact(contact)}
                        className="p-1.5 rounded-lg border cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                        style={{ borderColor: 'var(--outline)' }}
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onFilterEmailsByContact(contact.email)}
                        className="px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer"
                        style={{ borderColor: 'var(--outline)' }}
                      >
                        {t('contacts.view_emails')}
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditor(contact)}
                        className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const next = await window.tileApi.deleteContact(contact.id);
                          onRefreshData(next);
                        }}
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Contact Editor Modal */}
      <ModalDialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingContact ? t('contacts.edit') : t('contacts.new')}
        closeLabel={t('common.close')}
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">{t('contacts.name')}</label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">{t('contacts.email')}</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{t('contacts.phone')}</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('contacts.company')}</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{t('contacts.notes')}</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>
          <Switch checked={isVip} onChange={setIsVip} label={t('contacts.vip')} />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="px-4 py-2 rounded-xl border font-medium cursor-pointer"
              style={{ borderColor: 'var(--outline)' }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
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
