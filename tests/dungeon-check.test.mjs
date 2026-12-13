import assert from 'node:assert/strict';
import test from 'node:test';
import { checkFields, checkParty } from '../src/pages/dungeon/dungeon-check.js';
import { selectStyle } from '../src/shared/combat/model.js';
import { normalizeDungeon } from '../src/pages/dungeon/dungeon-model.js';
import { characterRarities } from '../src/components/character-build.js';

const labels = {
  text: (zh) => zh,
  name: String,
  itemName: String,
  rarityOptions: () => characterRarities('zh').map((label, id) => [id, label]),
};
const fields = Object.fromEntries(['front', 'back', 'camp'].map((role) => [role, checkFields(role, labels)]));

test('food and potion rules require selected items and accept equal or higher rarity', () => {
  const { members } = normalizeDungeon();
  const m = members[0];
  const rules = { 'front.food.id': m.food.id, 'front.food.tier': 2, 'front.build.brews.warrior': 0 };
  assert.equal(checkParty({ members }, fields, {}).checked, 0);
  m.build.brews.warrior = -1;
  assert.equal(checkParty({ members }, fields, rules).issues.length, 2);
  m.food.tier = 3;
  m.build.brews.warrior = 0;
  assert.deepEqual(checkParty({ members }, fields, rules), { checked: 3, issues: [] });
  m.food = null;
  assert.equal(checkParty({ members }, fields, rules).issues.length, 2);
  m.role = 'back';
  assert.equal(checkParty({ members }, fields, rules).checked, 0);
});

test('checks every matching member, including unread levels and route-specific rooms', () => {
  const { members } = normalizeDungeon();
  const rules = { 'back.build.masteries.hp': 10, 'camp.build.house.linked': 3, 'back.zonePotion.2': true };
  members[4].build.house.forge = 3;
  members[1].build.masteries.hp = 10;
  members[1].missing = ['build.masteries.hp'];
  members[2].zonePotion[2] = true;
  const { checked, issues } = checkParty({ members }, fields, rules);
  assert.equal(checked, 6);
  assert.deepEqual(
    issues.map((i) => i.index),
    [1, 1, 2, 3],
  );
  assert.ok(issues.some((i) => i.pending && i.current === '10'));
  members[3].build.house.forge = 3;
  members[3].path = members[4].path;
  assert.equal(checkParty({ members }, fields, rules).issues.length, 3);
});

test('linked home rules follow weapons and all camp paths, separately from the shrine', () => {
  const { members } = normalizeDungeon();
  const rules = {
    'front.build.house.linked': 5,
    'back.build.house.linked': 10,
    'camp.build.house.linked': 20,
    'camp.build.house.shrine': 2,
  };
  const fighter = members[0];
  fighter.build.house.post = 5;
  assert.equal(checkParty({ members: [fighter] }, fields, rules).issues.length, 0);
  for (const [style, id] of [
    ['ranged', 'target'],
    ['magic', 'altar'],
    ['melee', 'post'],
  ]) {
    fighter.role = 'back';
    fighter.build = selectStyle(fighter.build, style);
    fighter.build.house[id] = 9;
    assert.equal(checkParty({ members: [fighter] }, fields, rules).issues[0].current, '9');
    fighter.build.house[id] = 10;
    assert.equal(checkParty({ members: [fighter] }, fields, rules).issues.length, 0);
  }
  const camp = members[3];
  for (const [path, id] of Object.entries({
    quartermaster: 'range',
    smith: 'forge',
    carpenter: 'fletchrack',
    herbalist: 'herbrack',
    thief: 'loom',
    alchemist: 'lab',
  })) {
    camp.path = path;
    camp.build.house[id] = 19;
    assert.deepEqual(
      checkParty({ members: [camp] }, fields, rules).issues.map((i) => i.current),
      ['19', '0'],
    );
    camp.build.house[id] = 20;
    assert.equal(checkParty({ members: [camp] }, fields, rules).issues.length, 1);
  }
});

test('signature supply follows the active dungeon and displays the generic requirement', () => {
  const state = normalizeDungeon();
  const rules = { 'front.supply': 2 };
  state.members[0].supply[1] = 2;
  assert.equal(checkParty(state, fields, rules).issues.length, 0);
  state.zone = 2;
  const { issues } = checkParty(state, fields, rules);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].label, '招牌技补给');
});
