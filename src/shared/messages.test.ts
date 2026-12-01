import { describe, expect, it } from 'vitest';
import { sameDocumentUrl } from './messages';

describe('sameDocumentUrl', () => {
  it('ignores the #fragment', () => {
    expect(sameDocumentUrl('https://a.test/x#one', 'https://a.test/x#two')).toBe(true);
    expect(sameDocumentUrl('https://a.test/x', 'https://a.test/x#top')).toBe(true);
  });

  it('treats a different path or query as a different view', () => {
    expect(sameDocumentUrl('https://a.test/x', 'https://a.test/y')).toBe(false);
    expect(sameDocumentUrl('https://a.test/x?p=1', 'https://a.test/x?p=2')).toBe(false);
  });
});
