/**
 * Split text into overlapping, word-aligned chunks for embedding (M6, FR-AI-3.1).
 * Overlap keeps a sentence that straddles a boundary retrievable from either
 * chunk. Chunks never cut mid-word; very long single words are hard-split so one
 * pathological token can't exceed the window.
 */
export interface ChunkOptions {
  /** Target max characters per chunk. */
  maxChars?: number;
  /** Characters of trailing context repeated at the start of the next chunk. */
  overlap?: number;
}

export function chunkText(text: string, opts: ChunkOptions = {}): string[] {
  const maxChars = opts.maxChars ?? 1200;
  const overlap = Math.min(opts.overlap ?? 150, Math.floor(maxChars / 2));

  const normalised = text.replace(/\s+/g, ' ').trim();
  if (!normalised) return [];
  if (normalised.length <= maxChars) return [normalised];

  const words = normalised.split(' ');
  const chunks: string[] = [];
  let current = '';

  for (const word of words) {
    const piece = current ? `${current} ${word}` : word;
    if (piece.length <= maxChars) {
      current = piece;
      continue;
    }
    if (current) chunks.push(current);
    // Start the next chunk with an overlap tail of the previous one.
    const tail = current.slice(-overlap);
    current = tail ? `${tail.trimStart()} ${word}` : word;
    // A single word longer than the window: hard-split it.
    while (current.length > maxChars) {
      chunks.push(current.slice(0, maxChars));
      current = current.slice(maxChars);
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
