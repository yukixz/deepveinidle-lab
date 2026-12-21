import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../src/upstream.js';
import { checkClientVersion, validateUpstream } from '../scripts/validate-upstream.mjs';

test('client version must come from the first changelog entry', () => {
  const source = '[{version:"1.2.3",date:"2026-01-02",title:"Deep Vein 1.2.3"},{version:"1.2.2"}]';
  checkClientVersion(source, '1.2.3');
  assert.throws(() => checkClientVersion(source, '1.2.2'), /version mismatch/);
  assert.throws(() => checkClientVersion('', '1.2.3'), /Missing client changelog/);
});

test('the reviewed client and Worker rules meet generation checks', () => {
  validateUpstream(game);
});

test('catalog checks reject wrong tables, duplicate identifiers and broken item references', () => {
  const invalid = (fields, reason) => assert.throws(() => validateUpstream({ ...game, ...fields }), reason);
  invalid({ monsters: game.items }, /Invalid monsters/);
  invalid({ items: [game.items[0], game.items[0]] }, /Duplicate items ID/);
  invalid({ equipment: [{ ...game.equipment[0], itemId: -1 }] }, /Invalid equipment/);
  invalid({ recipes: [{ ...game.recipes[0], output: { itemId: -1, qty: 1 } }] }, /Invalid recipes/);
});

test('fixed vectors distinguish callable mappings with the wrong semantics', () => {
  assert.throws(() => validateUpstream({ ...game, enhanceChance: () => 0.5 }), /enhanceChance/);
  assert.throws(() => validateUpstream({ ...game, itemTier: game.itemEnhancement }), /itemTier/);
  assert.throws(
    () => validateUpstream({ ...game, upgradeMaterials: () => ({ named: [] }) }),
    /upgradeMaterials/,
  );
});

test('group and Worker mappings are checked independently of main exports', () => {
  const work = { ...game.bossWorkTimeGame, levelXp: game.level };
  assert.throws(() => validateUpstream({ ...game, bossWorkTimeGame: work }), /bossWorkTimeGame.levelXp/);
  const rules = { ...game.dungeonConfigRules, wardRecovery: game.dungeonConfigRules.tonicDamageTaken };
  assert.throws(
    () => validateUpstream({ ...game, dungeonConfigRules: rules }),
    /dungeonConfigRules.wardRecovery/,
  );
});
