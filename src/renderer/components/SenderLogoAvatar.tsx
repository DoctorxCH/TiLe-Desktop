import { useState } from 'react';

const FREEMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'outlook.de',
  'hotmail.com',
  'hotmail.de',
  'live.com',
  'live.de',
  'yahoo.com',
  'yahoo.de',
  'icloud.com',
  'me.com',
  'mac.com',
  'gmx.de',
  'gmx.net',
  'gmx.ch',
  'gmx.at',
  'web.de',
  't-online.de',
  'bluewin.ch',
  'sunrise.ch',
  'hispeed.ch',
  'a1.net',
  'orange.fr',
  'wanadoo.fr',
  'freenet.de',
  'posteo.de',
  'mailbox.org',
  'proton.me',
  'protonmail.com',
  'ik.me',
]);

function extractBrandDomain(email: string): string | null {
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  if (!domain || !domain.includes('.') || FREEMAIL_DOMAINS.has(domain)) return null;
  const parts = domain.split('.');
  if (parts.length > 2) {
    const root = parts.slice(-2).join('.');
    if (FREEMAIL_DOMAINS.has(root)) return null;
    return root;
  }
  return domain;
}

interface SenderLogoAvatarProps {
  senderName: string;
  senderEmail: string;
  accentColor: string;
  blockRemoteImages?: boolean;
}

export function SenderLogoAvatar({
  senderName,
  senderEmail,
  accentColor,
  blockRemoteImages = false,
}: SenderLogoAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const brandDomain = blockRemoteImages ? null : extractBrandDomain(senderEmail);
  const initial = (senderName || senderEmail || '?').trim().charAt(0).toUpperCase();

  if (brandDomain && !imgFailed) {
    return (
      <div
        className="w-8 h-8 rounded-xl border bg-white flex items-center justify-center shrink-0 mt-0.5 overflow-hidden p-1"
        style={{ borderColor: 'var(--outline-var)' }}
        aria-hidden="true"
      >
        <img
          src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(brandDomain)}&sz=64`}
          alt=""
          loading="lazy"
          className="w-full h-full object-contain"
          onError={() => setImgFailed(true)}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth < 16 || img.naturalHeight < 16) {
              setImgFailed(true);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 mt-0.5"
      style={{ backgroundColor: accentColor }}
      aria-hidden="true"
    >
      {initial}
    </div>
  );
}
