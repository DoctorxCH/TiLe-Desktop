import DOMPurify from 'dompurify';

const ALLOWED_TAGS = [
  'a',
  'abbr',
  'b',
  'blockquote',
  'br',
  'caption',
  'code',
  'col',
  'colgroup',
  'dd',
  'del',
  'details',
  'div',
  'dl',
  'dt',
  'em',
  'figcaption',
  'figure',
  'font',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'ins',
  'kbd',
  'li',
  'mark',
  'ol',
  'p',
  'pre',
  'q',
  's',
  'small',
  'span',
  'strike',
  'strong',
  'sub',
  'summary',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
];

const ALLOWED_ATTR = [
  'align',
  'alt',
  'bgcolor',
  'border',
  'cellpadding',
  'cellspacing',
  'class',
  'color',
  'colspan',
  'dir',
  'face',
  'height',
  'href',
  'rel',
  'rowspan',
  'size',
  'src',
  'style',
  'target',
  'title',
  'valign',
  'width',
];

/**
 * Sanitizes untrusted email HTML with DOMPurify and optionally blocks remote HTTP(S) images.
 */
export function sanitizeEmailHtml(
  rawHtml: string,
  options: { blockRemoteImages: boolean }
): { html: string; blockedRemoteImagesCount: number } {
  let blockedCount = 0;

  const cleanDoc = DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM: true,
  });

  if (!cleanDoc) {
    return { html: '', blockedRemoteImagesCount: 0 };
  }

  const anchors = cleanDoc.querySelectorAll('a');
  anchors.forEach((a) => {
    const href = (a.getAttribute('href') || '').trim();
    if (/^javascript:/i.test(href) || /^data:/i.test(href)) {
      a.removeAttribute('href');
    } else if (href) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  });

  const imgs = cleanDoc.querySelectorAll('img');
  imgs.forEach((img) => {
    const src = (img.getAttribute('src') || '').trim();
    const isRemote = /^https?:\/\//i.test(src) || src.startsWith('//');
    if (options.blockRemoteImages && isRemote) {
      blockedCount++;
      img.removeAttribute('src');
      img.setAttribute('data-blocked-img', '1');
      if (!img.getAttribute('alt')) {
        img.setAttribute('alt', '[Blocked remote image]');
      }
      img.style.border = '1px dashed currentColor';
      img.style.padding = '4px 8px';
      img.style.opacity = '0.65';
    }
  });

  return {
    html: cleanDoc.innerHTML,
    blockedRemoteImagesCount: blockedCount,
  };
}
