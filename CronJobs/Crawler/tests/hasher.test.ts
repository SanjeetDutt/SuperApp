import { describe, expect, it } from 'vitest';
import { hashContent } from '../src/content/hasher';
import { toNormalizedPage } from '../src/content/pageContent';

describe('hasher', () => {
  it('returns a stable 64 char sha256 hex digest', () => {
    const hash = hashContent('hello');
    expect(hash).toHaveLength(64);
    expect(hash).toBe(hashContent('hello'));
    expect(hash).not.toBe(hashContent('hello!'));
  });

  it('hashes normalized text in smart mode and normalized HTML in strict mode', () => {
    const smartPage = toNormalizedPage('<p>a</p><script>1</script>');
    expect(smartPage.content).toBe('a');
    expect(smartPage.format).toBe('text');
    expect(smartPage.hash).toBe(hashContent('a'));

    const strictPage = toNormalizedPage('<p>a</p><script>1</script>', {
      mode: 'strict',
      ignoreDatesAndTimes: true,
      ignoreSelectors: [],
    });
    expect(strictPage.content).toBe('<p>a</p>');
    expect(strictPage.format).toBe('html');
    expect(strictPage.hash).toBe(hashContent('<p>a</p>'));
  });
});
