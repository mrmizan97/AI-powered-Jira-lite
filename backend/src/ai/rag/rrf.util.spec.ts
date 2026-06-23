import { RetrievedChunk } from './embedding-chunk.repository';
import { reciprocalRankFusion } from './rrf.util';

function chunk(id: string): RetrievedChunk {
  return {
    id,
    sourceType: 'issue',
    sourceId: id,
    content: id,
    metadata: null,
    score: 0,
  };
}

describe('reciprocalRankFusion', () => {
  it('ranks an item appearing high in both lists above single-list items', () => {
    const semantic = [chunk('a'), chunk('b'), chunk('c')];
    const keyword = [chunk('a'), chunk('d')];
    const fused = reciprocalRankFusion([semantic, keyword]);
    // 'a' is rank 1 in both lists — it must win.
    expect(fused[0].id).toBe('a');
  });

  it('dedupes by id and unions across lists', () => {
    const fused = reciprocalRankFusion([
      [chunk('a'), chunk('b')],
      [chunk('b'), chunk('c')],
    ]);
    expect(new Set(fused.map((c) => c.id))).toEqual(new Set(['a', 'b', 'c']));
  });

  it('handles empty lists', () => {
    expect(reciprocalRankFusion([[], []])).toEqual([]);
  });
});
