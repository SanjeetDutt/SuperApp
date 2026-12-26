import { describe, expect, it } from 'vitest';
import {
  collapseWhitespace,
  normalizeHtml,
  normalizeToText,
  removeComments,
  removeVolatileAttributes,
} from '../src/content/normalizer';

const smartDefaults = { ignoreDatesAndTimes: true, ignoreSelectors: [] as string[] };

describe('normalizer', () => {
  it('removes script, style, noscript and iframe blocks', () => {
    const html = '<div>Hi<script>var a=1;</script><style>.a{}</style><noscript>x</noscript><iframe src="a"></iframe></div>';
    expect(normalizeHtml(html)).toBe('<div>Hi</div>');
  });

  it('removes comments', () => {
    expect(removeComments('<p>a</p><!-- ts: 123 --><p>b</p>')).toBe('<p>a</p><p>b</p>');
  });

  it('removes volatile attributes but keeps similarly named ones', () => {
    const html = '<script></script><div nonce="abc" data-reactid="5" data-nonce="keep" class="x">t</div>';
    expect(removeVolatileAttributes(html)).toBe('<script></script><div data-nonce="keep" class="x">t</div>');
  });

  it('removes csrf meta tags', () => {
    expect(normalizeHtml('<meta name="csrf-token" content="zzz"><p>a</p>')).toBe('<p>a</p>');
  });

  it('collapses whitespace between tags and inside text', () => {
    expect(collapseWhitespace('<p>  a \n  b </p>\n  <p>c</p>')).toBe('<p> a b </p><p>c</p>');
  });

  it('produces identical output when only noise differs', () => {
    const a = '<html><body><script nonce="1">x</script><h1>News</h1></body></html>';
    const b = '<html><body><script nonce="2">y</script><h1>News</h1></body></html>';
    expect(normalizeHtml(a)).toBe(normalizeHtml(b));
  });

  it('produces different output when visible content differs', () => {
    expect(normalizeHtml('<h1>News</h1>')).not.toBe(normalizeHtml('<h1>Breaking</h1>'));
  });
});

describe('normalizeToText', () => {
  it('ignores CSS class hashes, data attributes, scripts, and head metadata', () => {
    const a =
      '<html><head><title>Site v1</title></head><body><div class="css-111" data-v="1"><h1>Top Stories</h1><p>Hello world</p></div><script>const t=1;</script></body></html>';
    const b =
      '<html><head><title>Site v2</title></head><body><div class="css-999" data-v="2"><h1>Top Stories</h1><p>Hello world</p></div><script>const t=2;</script></body></html>';
    expect(normalizeToText(a, smartDefaults)).toBe('Top Stories\nHello world');
    expect(normalizeToText(a, smartDefaults)).toBe(normalizeToText(b, smartDefaults));
  });

  it('scrubs <time> elements and date/time strings when enabled', () => {
    const a = '<div><time datetime="2026-12-18">Dec 18, 2026</time><p>Updated 5 minutes ago at 4:15 PM IST</p></div>';
    const b = '<div><time datetime="2026-12-19">Dec 19, 2026</time><p>Updated 2 hours ago at 9:30 AM IST</p></div>';
    expect(normalizeToText(a, smartDefaults)).toBe(normalizeToText(b, smartDefaults));
  });

  it('preserves dates and times when ignoreDatesAndTimes is false', () => {
    const a = '<p>Updated Dec 18, 2026</p>';
    const b = '<p>Updated Dec 19, 2026</p>';
    expect(normalizeToText(a, { ignoreDatesAndTimes: false, ignoreSelectors: [] })).not.toBe(
      normalizeToText(b, { ignoreDatesAndTimes: false, ignoreSelectors: [] }),
    );
  });

  it('strips elements matching ignoreSelectors', () => {
    const html = '<main><div class="clock">16:15</div><h1>Headline</h1><footer>Copyright</footer></main>';
    expect(
      normalizeToText(html, { ignoreDatesAndTimes: true, ignoreSelectors: ['.clock', 'footer'] }),
    ).toBe('Headline');
  });

  it('returns empty string when only non-content tags exist', () => {
    expect(normalizeToText('<script>console.log(1)</script><style>body{}</style>', smartDefaults)).toBe('');
  });
});
