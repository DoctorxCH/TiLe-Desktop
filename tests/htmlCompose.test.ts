import { describe, expect, it } from 'vitest';
import { buildStyledHtmlEmail, stripFormattingToPlain } from '../src/shared/htmlCompose';

describe('htmlCompose', () => {
  it('strips HTML tags and anchor markup cleanly to plain text', () => {
    expect(
      stripFormattingToPlain('<b>Hello</b> <a href="https://example.com">Link</a><br>Done')
    ).toBe('Hello Link (https://example.com)\nDone');
  });

  it('builds sanitized styled HTML email with signature divider', () => {
    const html = buildStyledHtmlEmail({
      rawBody: 'Hello <b>Team</b>!<br>- Point 1<script>alert(1)</script>',
      signature: 'Best regards\nTiLe Desktop',
      font: 'SANS',
      fontSizePx: 15,
      textColorHex: '#1E293B',
      highlightColorHex: 'transparent',
      alignment: 'LEFT',
      lineHeight: '1.55',
    });
    expect(html).toContain('<b>Team</b>');
    expect(html).toContain('Point 1');
    expect(html).toContain('Best regards<br>TiLe Desktop');
    expect(html).not.toContain('<script>');
  });
});
