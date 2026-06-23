import { chunkText } from './chunk.util';

describe('chunkText', () => {
  it('returns nothing for empty/whitespace input', () => {
    expect(chunkText('   \n\t ')).toEqual([]);
  });

  it('keeps short text as a single chunk', () => {
    expect(chunkText('a short issue description')).toEqual([
      'a short issue description',
    ]);
  });

  it('splits long text into multiple word-aligned chunks', () => {
    const text = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ');
    const chunks = chunkText(text, { maxChars: 200, overlap: 20 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(200);
      expect(c).not.toMatch(/^\s|\s$/); // trimmed
    }
  });

  it('hard-splits a single word longer than the window', () => {
    const huge = 'x'.repeat(500);
    const chunks = chunkText(huge, { maxChars: 100, overlap: 10 });
    expect(chunks.every((c) => c.length <= 100)).toBe(true);
    expect(chunks.join('')).toContain('x');
  });
});
