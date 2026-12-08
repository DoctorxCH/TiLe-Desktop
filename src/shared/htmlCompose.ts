import { MAIL_FONT_FAMILIES } from './defaults';
import type { MailFontOption, MailTextAlignment } from './types';

export const COMPOSE_COLOR_SWATCHES: ReadonlyArray<{ nameKey: string; hex: string }> = [
  { nameKey: 'compose.color.graphite', hex: '#1E293B' },
  { nameKey: 'compose.color.black', hex: '#000000' },
  { nameKey: 'compose.color.cobalt', hex: '#0F52BA' },
  { nameKey: 'compose.color.ocean', hex: '#0284C7' },
  { nameKey: 'compose.color.emerald', hex: '#065F46' },
  { nameKey: 'compose.color.amber', hex: '#B45309' },
  { nameKey: 'compose.color.burgundy', hex: '#881337' },
  { nameKey: 'compose.color.violet', hex: '#6D28D9' },
];

export const COMPOSE_HIGHLIGHT_SWATCHES: ReadonlyArray<{ nameKey: string; hex: string }> = [
  { nameKey: 'compose.highlight.none', hex: 'transparent' },
  { nameKey: 'compose.highlight.yellow', hex: '#FEF08A' },
  { nameKey: 'compose.highlight.mint', hex: '#CCFBF1' },
  { nameKey: 'compose.highlight.sky', hex: '#DBEAFE' },
  { nameKey: 'compose.highlight.rose', hex: '#FCE7F3' },
];

export const COMPOSE_FONT_SIZES = [12, 14, 15, 16, 18, 20, 22] as const;

export const COMPOSE_LINE_HEIGHTS: ReadonlyArray<{ labelKey: string; value: string }> = [
  { labelKey: 'compose.lineHeight.compact', value: '1.35' },
  { labelKey: 'compose.lineHeight.normal', value: '1.55' },
  { labelKey: 'compose.lineHeight.airy', value: '1.8' },
];

const RICH_HTML_DETECTOR = /<(p|div|br|b|strong|i|em|u|s|strike|del|span|font|a|ul|ol|li|h[1-3]|blockquote|mark|hr)[\s>/]/i;

export function stripFormattingToPlain(rawBody: string): string {
  return rawBody
    .replace(/<a[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gis, '$2 ($1)')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeHtmlExceptAllowedTags(input: string): string {
  const escaped = input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  let out = escaped
    .replace(/&lt;b&gt;/g, '<b>')
    .replace(/&lt;\/b&gt;/g, '</b>')
    .replace(/&lt;i&gt;/g, '<i>')
    .replace(/&lt;\/i&gt;/g, '</i>')
    .replace(/&lt;u&gt;/g, '<u>')
    .replace(/&lt;\/u&gt;/g, '</u>')
    .replace(/&lt;s&gt;/g, '<s>')
    .replace(/&lt;\/s&gt;/g, '</s>')
    .replace(
      /&lt;mark&gt;/g,
      '<mark style="background:#FEF08A;padding:1px 3px;border-radius:3px;">'
    )
    .replace(/&lt;\/mark&gt;/g, '</mark>');

  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_m, label: string, url: string) => {
    const cleanUrl = url.replace(/"/g, '');
    return `<a href="${cleanUrl}" style="color:#0F52BA;text-decoration:underline;">${label}</a>`;
  });
  return out;
}

function sanitizeWysiwygHtml(html: string): string {
  return html
    .replace(/<(script|style|iframe|object|embed)[^>]*>.*?<\/\1>/gis, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(
      /<p[^>]*>\s*&gt;\s*(.*?)<\/p>/gi,
      (_m, content: string) =>
        `<blockquote style="margin:8px 0;padding:8px 12px;border-left:3px solid #0F52BA;background:#F1F5F9;color:#475569;border-radius:0 8px 8px 0;">${content}</blockquote>`
    );
}

function convertInlineMarkupToHtml(input: string): string {
  const safe = escapeHtmlExceptAllowedTags(input);
  const lines = safe.split('\n');
  const out: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trimStart();
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (trimmed.startsWith('• ') || trimmed.startsWith('- ')) {
      if (inOl) {
        out.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        out.push('<ul style="margin:8px 0 8px 20px;padding:0;">');
        inUl = true;
      }
      out.push(`<li style="margin-bottom:4px;">${trimmed.slice(2)}</li>`);
    } else if (olMatch) {
      if (inUl) {
        out.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        out.push('<ol style="margin:8px 0 8px 20px;padding:0;">');
        inOl = true;
      }
      out.push(`<li style="margin-bottom:4px;">${olMatch[1]}</li>`);
    } else if (trimmed.startsWith('## ')) {
      closeLists();
      out.push(
        `<h2 style="margin:12px 0 6px 0;font-size:1.18em;font-weight:700;">${trimmed.slice(3)}</h2>`
      );
    } else if (trimmed.startsWith('# ')) {
      closeLists();
      out.push(
        `<h1 style="margin:14px 0 8px 0;font-size:1.38em;font-weight:700;">${trimmed.slice(2)}</h1>`
      );
    } else if (trimmed.startsWith('&gt; ')) {
      closeLists();
      out.push(
        `<blockquote style="margin:8px 0;padding:8px 12px;border-left:3px solid #0F52BA;background:#F1F5F9;color:#475569;border-radius:0 8px 8px 0;">${trimmed.slice(5)}</blockquote>`
      );
    } else if (trimmed === '---') {
      closeLists();
      out.push('<hr style="border:none;border-top:1px solid #CBD5E1;margin:14px 0;">');
    } else {
      closeLists();
      out.push(`${line}<br>`);
    }
  }
  closeLists();
  return out.join('');
}

export function buildStyledHtmlEmail(params: {
  rawBody: string;
  signature?: string | null;
  font: MailFontOption;
  fontSizePx: number;
  textColorHex: string;
  highlightColorHex?: string;
  alignment?: MailTextAlignment;
  lineHeight?: string;
}): string {
  const safeColor = /^#[0-9A-Fa-f]{6}$/.test(params.textColorHex)
    ? params.textColorHex
    : '#1E293B';
  const safeHighlight =
    !params.highlightColorHex ||
    params.highlightColorHex === 'transparent' ||
    /^#[0-9A-Fa-f]{6}$/.test(params.highlightColorHex)
      ? params.highlightColorHex ?? 'transparent'
      : 'transparent';
  const safeSize = Math.max(12, Math.min(24, params.fontSizePx));
  const parsedLh = Number.parseFloat(params.lineHeight ?? '1.55');
  const safeLineHeight = Number.isFinite(parsedLh)
    ? Math.max(1.1, Math.min(2.2, parsedLh)).toString()
    : '1.55';
  const alignCss =
    params.alignment === 'CENTER' ? 'center' : params.alignment === 'RIGHT' ? 'right' : 'left';
  const fontCss = MAIL_FONT_FAMILIES[params.font].cssFamily;

  const trimmedBody = params.rawBody.trimEnd();
  const bodyHtml = RICH_HTML_DETECTOR.test(trimmedBody)
    ? sanitizeWysiwygHtml(trimmedBody)
    : convertInlineMarkupToHtml(trimmedBody);

  const sigHtml =
    params.signature && params.signature.trim().length > 0
      ? `<div style="margin-top:22px;padding-top:12px;border-top:1px solid #CBD5E1;color:#64748B;font-size:${Math.max(11, safeSize - 1)}px;text-align:left;">${escapeHtmlExceptAllowedTags(params.signature.trim()).replace(/\n/g, '<br>')}</div>`
      : '';

  const bgSpan =
    safeHighlight !== 'transparent'
      ? `background-color:${safeHighlight};padding:4px 6px;border-radius:6px;`
      : '';

  return [
    '<!DOCTYPE html>',
    '<html>',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">',
    '<style>p{margin:0 0 8px 0;} p:last-child{margin-bottom:0;}</style></head>',
    `<body style="margin:0;padding:12px;font-family:${fontCss};font-size:${safeSize}px;line-height:${safeLineHeight};color:${safeColor};text-align:${alignCss};">`,
    `<div style="${bgSpan}">${bodyHtml}</div>`,
    sigHtml,
    '</body>',
    '</html>',
  ].join('\n');
}
