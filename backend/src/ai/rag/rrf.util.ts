import { RetrievedChunk } from './embedding-chunk.repository';

/** RRF damping constant; 60 is the value from the original Cormack et al. paper. */
const RRF_K = 60;

/**
 * Reciprocal Rank Fusion (M6, FR-AI-3.3 re-ranking). Merges several ranked
 * result lists (here: semantic + keyword) into one, scoring each item by the sum
 * of `1 / (K + rank)` across the lists it appears in. Rank-based, so it fuses
 * the two halves without needing their raw scores to be on the same scale. Items
 * are deduped by chunk id.
 */
export function reciprocalRankFusion(
  lists: RetrievedChunk[][],
  k: number = RRF_K,
): RetrievedChunk[] {
  const byId = new Map<string, RetrievedChunk>();
  const fused = new Map<string, number>();

  for (const list of lists) {
    list.forEach((chunk, index) => {
      byId.set(chunk.id, chunk);
      const contribution = 1 / (k + index + 1); // rank is 1-based
      fused.set(chunk.id, (fused.get(chunk.id) ?? 0) + contribution);
    });
  }

  return [...fused.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, score]) => ({ ...(byId.get(id) as RetrievedChunk), score }));
}
