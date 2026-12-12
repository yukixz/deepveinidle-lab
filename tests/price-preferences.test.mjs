import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../src/upstream.js';
import { priceCategories, isMonsterValuable, itemCategory } from '../src/shared/prices/item-prices.js';

test('primary pricing categories come from the game market with gems only under resources', () => {
  assert.deepEqual(
    priceCategories,
    game.marketCategories.filter((category) => category.key !== 'gems'),
  );
  assert.deepEqual(
    priceCategories.map((c) => c.key),
    ['resources', 'consumables', 'equipment', 'tools', 'valuables'],
  );
  assert.equal(itemCategory(293), 'resources');
  assert.equal(itemCategory(328), 'tools');
  for (const family of game.marketFamilies)
    assert.equal(
      priceCategories.filter((category) => category.families.includes(family.key)).length,
      1,
      family.key,
    );
  for (const id of [1, 1001, 110, 10110]) assert.equal(itemCategory(id), itemCategory(game.baseItemId(id)));
});

test('monster valuables match only dedicated monster drops classified as valuables', () => {
  const ids = [...new Set(game.monsters.map((m) => m.bonus.itemId))];
  assert.equal(ids.length, 13);
  for (const id of ids) {
    assert.equal(itemCategory(id), 'valuables');
    assert.equal(isMonsterValuable(id), true);
  }
  const other = game.items.find(
    (i) => itemCategory(i.id) === 'valuables' && !ids.includes(game.baseItemId(i.id)),
  ).id;
  assert.equal(isMonsterValuable(other), false);
});
