import assert from 'node:assert/strict';
import test from 'node:test';
import { withRarity } from '../src/upstream.js';
import { sortedItems } from '../src/shared/prices/detail-order.js';

test('明细沿用行情分类顺序，同物品按稀有度降序，无分类置后', () => {
  const keys = [4, 3, 2, 1, 0].map((tier) => withRarity(909, tier));
  const ids = [1, ...keys, 992, 207, 397, 700];
  const items = Object.fromEntries(ids.toReversed().map((id, i) => [id, i]));
  assert.deepEqual(
    sortedItems(items).map(([id]) => Number(id)),
    ids,
  );
});
