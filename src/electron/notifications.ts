import { Notification } from 'electron';
import { isVipSender } from '../shared/defaults';
import type { EmailMessage, UserSettings } from '../shared/types';

function isWithinQuietHours(settings: UserSettings, now = new Date()): boolean {
  if (!settings.quietHoursEnabled) return false;
  const hour = now.getHours();
  const start = settings.quietHoursStartHour;
  const end = settings.quietHoursEndHour;
  if (start === end) return false;
  if (start < end) {
    return hour >= start && hour < end;
  }
  return hour >= start || hour < end;
}

export function notifyNewEmails(
  emails: EmailMessage[],
  settings: UserSettings,
  onClickEmail?: (emailId: string) => void
): void {
  if (!settings.mailPushEnabled || emails.length === 0) return;
  if (!Notification.isSupported()) return;

  const filtered = settings.notificationInboxOnly
    ? emails.filter((e) => e.folder === 'INBOX')
    : emails;
  if (filtered.length === 0) return;

  const quiet = isWithinQuietHours(settings);
  const eligible = filtered.filter((e) => {
    if (!quiet) return true;
    return settings.vipBypassQuietHours && isVipSender(e.senderEmail, settings.vipSendersCsv);
  });
  if (eligible.length === 0) return;

  const first = eligible[0];
  let title = 'TiLe Desktop';
  let body = '';

  if (settings.notificationPreviewMode === 'PRIVATE') {
    title = settings.appLanguage === 'de' ? 'Neue E-Mail eingegangen' : 'New email received';
    body =
      eligible.length > 1
        ? settings.appLanguage === 'de'
          ? `${eligible.length} neue Nachrichten`
          : `${eligible.length} new messages`
        : first.accountEmail || 'TiLe Desktop';
  } else if (settings.notificationPreviewMode === 'SENDER_SUBJECT') {
    title = first.senderName || first.senderEmail;
    body =
      eligible.length > 1
        ? `${first.subject} (+${eligible.length - 1})`
        : first.subject;
  } else {
    title = `${first.senderName || first.senderEmail} — ${first.subject}`;
    body = first.bodyPreview;
  }

  const notif = new Notification({
    title,
    body,
    silent: !settings.notificationSoundEnabled,
  });
  notif.on('click', () => {
    onClickEmail?.(first.id);
  });
  notif.show();
}

export function sendTestDesktopNotification(settings: UserSettings): boolean {
  if (!Notification.isSupported()) return false;
  const title =
    settings.appLanguage === 'de'
      ? 'TiLe Desktop Test-Benachrichtigung'
      : 'TiLe Desktop Test Notification';
  const body =
    settings.appLanguage === 'de'
      ? 'Desktop-Benachrichtigungen funktionieren einwandfrei.'
      : 'Desktop notifications are working properly.';

  const notif = new Notification({
    title,
    body,
    silent: !settings.notificationSoundEnabled,
  });
  notif.show();
  return true;
}
