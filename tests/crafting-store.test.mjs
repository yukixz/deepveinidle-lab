import test from 'node:test';
import assert from 'node:assert/strict';
import {
  craftingDefaults,
  craftingStorageKey,
  normalizeCrafting,
} from '../src/shared/work/crafting-model.js';
import {
  loadCraftingConfig,
  saveCraftingConfig,
  resetCraftingConfig,
} from '../src/shared/work/crafting-store.js';
const memory = (entries) => {
  const data = new Map(entries);
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
};
test('loads the configuration format written by the published version', () => {
  const build = { ...craftingDefaults(), skill: 'smithing', simulationHours: 6, weeklyXp: 35.25 };
  const source = JSON.stringify({ version: 1, build });
  const storage = memory([
    [craftingStorageKey, source],
    ['dvi-crafting-orders-v1', 'older data'],
  ]);
  assert.deepEqual(loadCraftingConfig(storage), build);
  assert.equal(storage.getItem(craftingStorageKey), source);
  assert.equal(storage.getItem('dvi-crafting-orders-v1'), 'older data');
});
test('corruption and storage errors fail explicitly without overwriting the source', () => {
  for (const saved of [
    'broken',
    'null',
    '[]',
    JSON.stringify({ version: 1, build: null }),
    JSON.stringify({ version: 2, build: craftingDefaults() }),
  ]) {
    const storage = memory([[craftingStorageKey, saved]]);
    assert.throws(() => loadCraftingConfig(storage));
    assert.equal(storage.getItem(craftingStorageKey), saved);
  }
  const storage = memory([]);
  storage.setItem = () => {
    throw Error('quota');
  };
  assert.throws(() => saveCraftingConfig(storage, craftingDefaults()), /quota/);
});
test('normalization ignores removed fields, reset clears only the active configuration', () => {
  const raw = {
    ...craftingDefaults(),
    plans: { 'retired:0': Number.MAX_SAFE_INTEGER },
    owned: { bad: 1 },
    tiers: { bad: 4 },
    period: 'hour',
    upgradeMigration: true,
  };
  assert.deepEqual(normalizeCrafting(raw), craftingDefaults());
  const storage = memory([
    ['other', 'preserved'],
    ['dvi-crafting-v1', 'legacy'],
  ]);
  assert.deepEqual(loadCraftingConfig(storage), craftingDefaults());
  saveCraftingConfig(storage, raw);
  resetCraftingConfig(storage);
  assert.deepEqual(
    [...storage.data],
    [
      ['other', 'preserved'],
      ['dvi-crafting-v1', 'legacy'],
    ],
  );
});
