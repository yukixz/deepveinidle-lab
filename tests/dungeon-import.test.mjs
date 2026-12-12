import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../src/upstream.js';
import { createDungeonJob, normalizeDungeon } from '../src/pages/dungeon/dungeon-model.js';
import { importDungeonParty } from '../src/pages/dungeon/dungeon-import.js';
import { captureHarness, flushCapture as flush } from './helpers/capture-harness.mjs';
import { dungeonPartyFixture } from './helpers/dungeon-party.mjs';

const partyKey = 'dvi-dungeon-party-v1',
  roleKey = 'dvi-character-snapshot-v2';
const url = 'wss://deepveinidle.com/ws';
const importedState = (...args) => importDungeonParty(...args).state;

test('party frames preserve full raw members and cards, and remain isolated from ordinary role capture', async () => {
  const { player, group, cards } = dungeonPartyFixture();
  const h = captureHarness(),
    socket = new h.page.WebSocket(url);
  socket.receive([{ t: 'welcome', you: player }], 100);
  await flush();
  socket.receive(
    [
      { t: 'depthsGroup', v: group.value },
      { t: 'depthsSim', cards: cards.value },
    ],
    101,
  );
  await flush();
  const saved = h.storage.get(partyKey);
  assert.deepEqual(saved.group.value, group.value);
  assert.deepEqual(saved.cards.value, cards.value);
  assert.deepEqual(saved.groupAtCards, saved.group);
  assert.deepEqual(saved.player, JSON.parse(JSON.stringify(player)));
  assert.equal(h.writes.filter((write) => write.key === roleKey).length, 1);
  assert.equal(h.storage.get(roleKey).group, undefined);
  assert.equal(saved.group.tick, 101);

  const next = new h.page.WebSocket(url);
  next.receive([{ t: 'welcome', you: { ...player, id: 99 } }]);
  socket.receive([{ t: 'depthsSim', cards: cards.value }]);
  await flush();
  assert.equal(h.storage.get(partyKey).closed, true);
  assert.equal(h.storage.get(roleKey).player.id, 99);
  assert.throws(() => importDungeonParty(normalizeDungeon(), h.storage.get(partyKey)), /noDungeonParty/);
});

test('separate group messages retain the card association and closing clears only the matching session', async () => {
  const { player, group, cards } = dungeonPartyFixture();
  const h = captureHarness(),
    socket = new h.page.WebSocket(url);
  socket.receive(
    [
      { t: 'welcome', you: player },
      { t: 'depthsGroup', v: group.value },
    ],
    100,
  );
  socket.receive([{ t: 'depthsSim', cards: cards.value }], 101);
  const changed = { ...group.value, level: 11 };
  socket.receive([{ t: 'depthsGroup', v: changed }], 102);
  await flush();
  const saved = h.storage.get(partyKey);
  assert.deepEqual(saved.group.value, changed);
  assert.deepEqual(saved.groupAtCards.value, group.value);
  const { state, warnings } = importDungeonParty(normalizeDungeon(), saved);
  assert.deepEqual(warnings, ['incompleteDungeonParty']);
  assert.equal(state.members[0].build.levels.melee, 70);
  assert.ok(state.members[2].missing.includes('build.levels.melee'));
  h.storage.set(partyKey, { session: 'another tab' });
  socket.dispatchEvent(new Event('close'));
  await flush();
  assert.deepEqual(h.storage.get(partyKey), { session: 'another tab' });
});

test('dungeon import maps chosen equipment, mastery, supplies and unlimited consumables into editable slots', () => {
  const current = normalizeDungeon({ zone: 2, runs: 25 });
  const { state, warnings } = importDungeonParty(current, dungeonPartyFixture());
  assert.deepEqual(warnings, []);
  assert.equal(state.zone, 2);
  assert.equal(state.runs, 25);
  const names = ['Own fighter', '<远程 & 盟友>', '队友三', '铁匠', 'VeryLongCharacterNameForNarrowView'];
  assert.deepEqual(
    state.members.map(({ name }) => name),
    names,
  );
  assert.deepEqual(
    normalizeDungeon(JSON.parse(JSON.stringify(state))).members.map(({ name }) => name),
    names,
  );
  assert.ok(normalizeDungeon().members.every(({ name }) => name === undefined));
  assert.deepEqual(
    state.members.map((member) => member.path ?? member.role),
    ['front', 'back', 'back', 'smith', 'quartermaster'],
  );
  const [own, ally, second, smith, chef] = state.members;
  assert.equal(own.build.levels.melee, 70);
  assert.deepEqual(own.build.gear.weapon, { id: 110, tier: 2, plus: 4 });
  assert.equal(own.build.masteries.hp, 8);
  assert.equal(own.build.eatAt, 75);
  assert.equal(own.build.meals, 2);
  assert.equal(own.build.brews.warrior, 2);
  assert.equal(own.supply[1], 3);
  assert.equal(own.supply[2], -1);
  assert.equal(own.dust, 'sunder');
  assert.equal(ally.build.gear.weapon.id, 110);
  assert.equal(ally.food, null);
  assert.equal(second.build.brews.haste, 2);
  assert.equal(second.build.house.post, 5);
  assert.equal(second.build.manual.perks.pockets, 2);
  assert.equal(smith.build.levels.smithing, 90);
  assert.equal(chef.build.gear.pan.id, 360);
  assert.equal(JSON.stringify(state).includes('test-party-code'), false);
  const { members } = createDungeonJob(state);
  assert.equal(members[0].p.bank[game.withRarity(222, 2)], 10000);
  assert.equal(members[0].p.bank[game.withRarity(64, 2)], 10000);
  assert.equal(members[2].p.bank[game.withRarity(227, 2)], 10000);
  assert.deepEqual(members[2].p.brews, { fed: Number.MAX_SAFE_INTEGER, rooted: Number.MAX_SAFE_INTEGER });

  const noStock = dungeonPartyFixture();
  noStock.player.depths.food = { foodItemId: game.withRarity(64, 3), eatAt: 0.75 };
  noStock.player.depths.dust = 'sunder';
  const picks = noStock.group.value.members[1].picks;
  noStock.player.depths.supplies = [picks.supply];
  noStock.group.value.members[1].picks = { ...picks, food: null, supply: null, dust: null };
  noStock.groupAtCards = structuredClone(noStock.group);
  const [configured] = importedState(current, noStock).members;
  assert.deepEqual(configured.food, { id: 64, tier: 3 });
  assert.equal(configured.supply[1], 3);
  assert.equal(configured.dust, 'sunder');
  const cleared = dungeonPartyFixture();
  cleared.player.depths.dust = null;
  const [ownWithoutDust] = importedState(current, cleared).members;
  assert.equal(ownWithoutDust.dust, null);
  assert.ok(!ownWithoutDust.missing.includes('dust'));
});

test('imports door potions and food rules, and marks camp buffs that the card cannot confirm', () => {
  const snapshot = dungeonPartyFixture(),
    { player } = snapshot;
  const rareWarrior = game.withRarity(222, 4);
  const [ward, balm, tonic] = game.dungeonZones.map(({ potion }) => potion);
  player.bank = { [rareWarrior]: 2, [balm]: 1, [tonic]: 1 };
  player.pack = [{ itemId: ward, qty: 1 }];
  player.doorChanged = [rareWarrior, tonic];
  player.foodKeepFree = 4;
  player.depths.food = { foodMaxTier: 3 };
  const smith = snapshot.cards.value.find(({ id }) => id === 15).card;
  smith.gear.earring = game.encode(game.earringIds.warden, 5);
  smith.lifts.keepFree = 0;
  smith.brews = [
    { kind: 'hunter', item: game.withRarity(221, 3), left: 4 },
    { kind: 'blessing', left: 7 },
  ];
  const smithPicks = snapshot.group.value.members.find(({ id }) => id === 15).picks;
  smithPicks.dust = 'culling';
  snapshot.groupAtCards = structuredClone(snapshot.group);
  const [own, ally, , camp, chef] = importedState(normalizeDungeon(), snapshot).members;
  assert.equal(own.build.brews.warrior, 4);
  assert.deepEqual(own.zonePotion, { 1: true, 2: true, 3: false });
  assert.equal(own.foodKeepFree, 4);
  assert.equal(own.foodMaxTier, 3);
  assert.ok(!own.missing.some((path) => path.startsWith('zonePotion.')));
  assert.ok(ally.missing.includes('foodMaxTier'));
  assert.ok(ally.missing.includes('foodKeepFree'));
  assert.equal(camp.foodKeepFree, 0);
  assert.equal(camp.build.gear.earring.id, game.earringIds.warden);
  assert.equal(camp.build.brews.hunter, 3);
  assert.equal(camp.build.blessing, true);
  assert.equal(camp.dust, 'culling');
  assert.ok(!camp.missing.includes('dust'));
  assert.ok(!camp.missing.includes('build.blessing'));
  assert.ok(chef.missing.includes('build.brews.hunter'));
  assert.ok(chef.missing.includes('build.blessing'));
  assert.ok(chef.missing.includes('dust'));
  smithPicks.dust = null;
  snapshot.groupAtCards = structuredClone(snapshot.group);
  const cleared = importedState(normalizeDungeon(), snapshot).members[3];
  assert.equal(cleared.dust, null);
  assert.ok(!cleared.missing.includes('dust'));
});

test('imports explicit food buff states and marks unshared states', () => {
  const snapshot = dungeonPartyFixture(),
    { player } = snapshot;
  player.brews.fed = player.lastTick + 10;
  player.brews.rooted = player.lastTick;
  const allyCard = snapshot.cards.value.find(({ id }) => id === 12).card;
  allyCard.brews = [
    { kind: 'fed', left: 0 },
    { kind: 'rooted', left: 3 },
  ];
  const [own, ally, unshared] = importedState(normalizeDungeon(), snapshot).members;
  assert.deepEqual([own.build.fed, own.build.rooted], [true, false]);
  assert.deepEqual([ally.build.fed, ally.build.rooted], [false, true]);
  assert.ok(!own.missing?.includes('build.fed'));
  assert.ok(!ally.missing?.includes('build.rooted'));
  assert.ok(unshared.missing.includes('build.fed'));
  assert.ok(unshared.missing.includes('build.rooted'));
});

test('marks unavailable settings without marking known zero, disabled or empty game settings', () => {
  const snapshot = dungeonPartyFixture();
  snapshot.player.house.altar = 37;
  snapshot.player.houseFurniture.target = { cell: 1, slot: 0 };
  const noFood = snapshot.group.value.members.find(({ id }) => id === 12);
  Object.assign(noFood.picks, { supply: null, dust: null });
  snapshot.cards.value.find(({ id }) => id === 12).card.brews = [];
  snapshot.groupAtCards = structuredClone(snapshot.group);
  const state = importedState(normalizeDungeon(), snapshot);
  const [own, ally, second, smith, chef] = state.members;
  const marked = (member, field) => member.missing.includes(field);
  assert.equal(marked(own, 'build.house.altar'), false);
  assert.equal(own.build.house.altar, 0);
  assert.equal(marked(own, 'build.house.target'), true);
  assert.equal(marked(own, 'build.brews.warrior'), false);
  assert.equal(marked(ally, 'food.id'), false);
  assert.equal(marked(ally, 'build.eatAt'), false);
  assert.equal(marked(ally, 'build.gear.ring.id'), false);
  assert.equal(marked(ally, 'build.brews.warrior'), false);
  assert.equal(marked(ally, 'dust'), false);
  assert.equal(marked(ally, 'supply.1'), false);
  assert.equal(marked(ally, 'supply.2'), true);
  assert.equal(marked(ally, 'zonePotion.1'), true);
  assert.equal(marked(second, 'build.house.post'), false);
  assert.equal(marked(second, 'build.house.altar'), true);
  assert.equal(marked(smith, 'build.house.altar'), false);
  assert.equal(marked(smith, 'build.house.forge'), true);
  assert.equal(marked(smith, 'build.house.shrine'), false);
  assert.equal(marked(smith, 'build.masteries.craft'), false);
  assert.equal(marked(smith, 'build.perks.pockets'), false);
  assert.equal(marked(smith, 'build.perks.quick'), true);
  assert.equal(marked(smith, 'build.levels.smithing'), false);
  assert.equal(marked(smith, 'build.levels.herblore'), true);
  assert.equal(marked(smith, 'build.gear.mortar.id'), true);
  assert.equal(marked(chef, 'build.house.shrine'), true);
  assert.deepEqual(normalizeDungeon(JSON.parse(JSON.stringify(state))), state);
  const withoutMarks = { ...state, members: state.members.map(({ missing, ...member }) => member) };
  assert.deepEqual(createDungeonJob(state), createDungeonJob(withoutMarks));
});

test('retains 1232 food thresholds through party import, storage and Worker input', () => {
  const current = normalizeDungeon(),
    snapshot = dungeonPartyFixture();
  const own = snapshot.group.value.members.find(({ id }) => id === snapshot.player.id);
  const ally = snapshot.group.value.members.find(({ id }) => id === 13);
  own.picks.eatAt = 0.75;
  snapshot.player.depths.food = { eatAt: 0.55, foodItemId: 64 };
  ally.picks.eatAt = 0.9;
  snapshot.groupAtCards = structuredClone(snapshot.group);
  const restored = normalizeDungeon(JSON.parse(JSON.stringify(importedState(current, snapshot))));
  assert.equal(restored.members[0].build.eatAt, 55);
  assert.equal(restored.members[2].build.eatAt, 90);
  const { members } = createDungeonJob(restored);
  assert.equal(members[0].p.depths.food.eatAt, 0.55);
  assert.equal(members[2].p.depths.food.eatAt, 0.9);

  snapshot.player.depths.food.eatAt = 0;
  assert.equal(importedState(current, snapshot).members[0].food, null);
});

test('imports the local skiller mastery page and matching route data from 1232 cards', () => {
  const snapshot = dungeonPartyFixture();
  const own = snapshot.group.value.members.find(({ id }) => id === snapshot.player.id);
  const smith = snapshot.group.value.members.find(({ id }) => id === 15);
  Object.assign(own, { role: 'camp', picks: { food: null } });
  Object.assign(smith, { role: 'front' });
  const fighter = snapshot.cards.value.find(({ id }) => id === 15);
  fighter.card = { levels: [40, 30, 20, 40, 50], gear: { weapon: 110 } };
  const ally = snapshot.cards.value.find(({ id }) => id === 14);
  snapshot.group.value.members.find(({ id }) => id === 14).picks.eatAt = 0;
  ally.card.path = 'smith';
  ally.card.camp = { gather: 86, make: 93 };
  ally.paths = { quartermaster: { gather: 84, make: 91 }, thief: { gather: 0, make: 99 } };
  Object.assign(snapshot.player, {
    ironman: true,
    depthsSkillerPagePick: 'depths3',
    masteryDepthsMore: { depths3: { craft: 16, rare: 8 } },
  });
  snapshot.player.depths.campPath = 'alchemist';
  snapshot.player.depths.food = { eatAt: 0, foodItemId: game.withRarity(67, 2) };
  snapshot.player.skills.woodcutting = game.levelXp(88);
  snapshot.groupAtCards = structuredClone(snapshot.group);
  const state = importedState(normalizeDungeon(), snapshot);
  const { members } = state;
  assert.equal(members[3].path, 'alchemist');
  assert.deepEqual(members[3].build.masteries, { craft: 16, rare: 8 });
  assert.deepEqual(members[3].food, { id: 67, tier: 2 });
  assert.deepEqual(members[4].food, { id: 64, tier: 0 });
  assert.equal(members[4].build.levels.fishing, 84);
  assert.equal(members[4].build.levels.cooking, 91);
  assert.equal(members[4].build.levels.thieving, 1);
  members[3].path = 'carpenter';
  members[4].path = 'smith';
  const job = createDungeonJob(normalizeDungeon(JSON.parse(JSON.stringify(state))));
  assert.equal(job.members[3].p.bank[game.withRarity(67, 2)], 10000);
  assert.equal(game.level(job.members[3].p.skills.woodcutting), 88);
  assert.equal(game.level(job.members[4].p.skills.smithing), 93);
});

test('hidden teammates retain equipment and import their visible skills and picks', () => {
  const snapshot = dungeonPartyFixture();
  const current = importedState(normalizeDungeon(), snapshot);
  current.members[2].build.gear.weapon.plus = 4;
  const { card } = snapshot.cards.value.find(({ id }) => id === 13);
  assert.equal(card.gear.weapon, 110);
  Object.assign(card, { hidden: true, levels: [85, undefined, 30, 45, 55] });
  const { state, warnings } = importDungeonParty(current, snapshot);
  assert.deepEqual(warnings, ['hiddenDungeonMember']);
  const { build, food, missing } = state.members[2];
  assert.equal(build.levels.melee, 85);
  assert.equal(build.levels.ranged, 30);
  assert.equal(build.gear.weapon.plus, 4);
  assert.equal(food.id, 64);
  assert.ok(missing.includes('build.levels.ranged'));
  assert.ok(missing.includes('build.gear.weapon.id'));
  assert.equal(current.members[2].build.levels.melee, 40);
});

test('changed members use current picks and only still-matching cards', () => {
  const snapshot = dungeonPartyFixture();
  const current = importedState(normalizeDungeon(), snapshot);
  const smith = snapshot.group.value.members.find(({ id }) => id === 15);
  smith.picks.food = 64;
  snapshot.cards.value.find(({ id }) => id === 15).card.camp.make = 109;
  snapshot.cards.value.find(({ id }) => id === 13).card.levels[0] = 82;
  const { state, warnings } = importDungeonParty(current, snapshot);
  assert.deepEqual(warnings, ['incompleteDungeonParty']);
  assert.equal(state.members[2].build.levels.melee, 82);
  assert.equal(state.members[3].build.levels.smithing, 90);
  assert.equal(state.members[3].food.id, 64);
  assert.ok(state.members[3].missing.includes('build.levels.smithing'));
});

test('missing cards and unsupported lineups preserve unfilled slots and prefer the own character on overflow', () => {
  const snapshot = dungeonPartyFixture();
  const current = importedState(normalizeDungeon(), snapshot);
  snapshot.group.value.members = snapshot.group.value.members.filter(({ id }) => id !== 15);
  snapshot.group.value.members.unshift({
    id: 16,
    name: 'Extra fighter',
    role: 'front',
    picks: { food: null },
  });
  snapshot.group.value.members.push({ id: 17, name: 'Extra reserve', role: 'back', picks: { food: null } });
  snapshot.group.value.members.push(snapshot.group.value.members.splice(1, 1)[0]);
  snapshot.cards.value = snapshot.cards.value.filter(({ id }) => id !== 13);
  const { state, warnings } = importDungeonParty(current, snapshot);
  assert.deepEqual(new Set(warnings), new Set(['wrongDungeonLineup', 'incompleteDungeonParty']));
  assert.ok(state.members.slice(0, 3).some(({ name }) => name === 'Own fighter'));
  assert.deepEqual(state.members[3], current.members[3]);
  assert.equal(state.members[4].build.levels.cooking, 75);
});

test('retains a duplicate or unsupported route warning and imports independently readable levels', () => {
  const snapshot = dungeonPartyFixture();
  const current = importedState(normalizeDungeon(), snapshot);
  const chef = snapshot.group.value.members.find(({ id }) => id === 14);
  const { card, paths } = snapshot.cards.value.find(({ id }) => id === 14);
  assert.equal(paths, undefined);
  chef.path = 'smith';
  card.path = 'smith';
  card.camp = { gather: 66 };
  snapshot.groupAtCards = structuredClone(snapshot.group);
  let result = importDungeonParty(current, snapshot);
  assert.deepEqual(result.warnings, ['wrongDungeonLineup']);
  assert.equal(result.state.members[4].path, 'smith');
  assert.equal(result.state.members[4].build.levels.mining, 66);
  assert.ok(result.state.members[4].missing.includes('build.levels.smithing'));
  chef.path = 'unknown';
  snapshot.groupAtCards = structuredClone(snapshot.group);
  result = importDungeonParty(current, snapshot);
  assert.equal(result.state.members[4].path, 'quartermaster');
  assert.ok(result.state.members[4].missing.includes('path'));
  assert.equal(result.state.members[4].build.levels.fishing, 65);
});

test('malformed snapshots still reject without changing the current state', () => {
  const current = normalizeDungeon(),
    before = structuredClone(current);
  const snapshot = dungeonPartyFixture();
  snapshot.cards.value.push(snapshot.cards.value[0]);
  assert.throws(() => importDungeonParty(current, snapshot), /invalidDungeonParty/);
  assert.deepEqual(current, before);
});
