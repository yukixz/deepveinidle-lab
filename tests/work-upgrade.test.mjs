import test from 'node:test';
import assert from 'node:assert/strict';
import { maxLevel, tickMs } from '../src/upstream.js';
import { defaultUpgradeLevel, estimateWorkUpgrade } from '../src/components/work-upgrade.js';

const run = { completed: 3, xp: 10, elapsedTicks: 30, cost: 15, profit: -6 };

test('upgrade target defaults to the next multiple of five, up to the level cap', () => {
  assert.equal(defaultUpgradeLevel(1), 5);
  assert.equal(defaultUpgradeLevel(5), 10);
  assert.equal(defaultUpgradeLevel(240), maxLevel);
  assert.equal(defaultUpgradeLevel(maxLevel), maxLevel);
});

test('upgrade totals use unrounded averages, whole actions and signed profits', () => {
  const unitTime = (10 * tickMs) / 1000;
  assert.deepEqual(estimateWorkUpgrade(run, 11, 22), {
    perAction: [unitTime, 5, -2],
    count: 4,
    totals: [4 * unitTime, 20, -8],
    overflow: false,
  });
  // 65 / (13 / 3) lies just above 15 in binary floating point.
  assert.equal(estimateWorkUpgrade({ ...run, xp: 13 }, 0, 65).count, 15);
});

test('zero XP, completed targets and range errors stay distinct', () => {
  const noActions = { ...run, completed: 0, xp: 0 };
  assert.deepEqual(estimateWorkUpgrade(noActions, 0, 1), {
    perAction: [null, null, null],
    count: null,
    totals: [null, null, null],
  });
  assert.equal(estimateWorkUpgrade({ ...run, xp: 0 }, 0, 1).count, null);
  assert.deepEqual(estimateWorkUpgrade(noActions, 1, 1).totals, [0, 0, 0]);
  const tooMany = estimateWorkUpgrade({ ...run, xp: 1 }, 0, Number.MAX_SAFE_INTEGER);
  assert.equal(tooMany.count, null);
  assert.equal(tooMany.overflow, true);
  const tooExpensive = estimateWorkUpgrade({ ...run, cost: Number.MAX_SAFE_INTEGER }, 0, 11);
  assert.equal(tooExpensive.count, 4);
  assert.equal(tooExpensive.totals[1], null);
  assert.equal(tooExpensive.totals[2], -8);
  assert.equal(tooExpensive.overflow, true);
});
