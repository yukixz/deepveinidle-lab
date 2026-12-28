import { questlessOffline, questlessTick } from '../scripts/native-questless.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../src/upstream.js';
import { START_TICK } from '../src/shared/combat/simulation.js';
import {
  craftingDefaults,
  craftingTiers,
  normalizeCrafting,
  craftingJobs,
  craftingRooms,
  craftingSkills,
  craftingMaterials,
  priceItems,
  craftingPlayer,
  craftingJobStats,
  craftingStats,
  importCrafting,
} from '../src/shared/work/crafting-model.js';
import {
  createCraftingScenario,
  simulateCrafting,
  MAX_CRAFT_TICKS,
} from '../src/shared/work/crafting-simulation.js';
import { combatHot, combatHotWindows } from '../src/shared/combat/combat-hot.js';
import { setItemPrice, priceDefaults } from '../src/shared/prices/item-prices.js';

const first = (skill) => craftingJobs.find((j) => j.skill === skill);
function nativeResult(s, job, tier, count) {
  const { player, context } = createCraftingScenario(s, job, tier, count),
    xp = player.skills[job.skill];
  const report = questlessOffline(game, player, context, START_TICK + 60000);
  return { player, report, xp: player.skills[job.skill] - xp };
}
test('six crafting skills, normalization and independent tools', () => {
  assert.deepEqual(
    craftingSkills.map((s) => craftingJobs.filter((j) => j.skill === s).length),
    [8, 74, 43, 8, 85, 1],
  );
  const d = craftingDefaults();
  const s = normalizeCrafting({
    ...d,
    skill: 'smithing',
    levels: { smithing: 50 },
    gear: { hammer: { id: 365, tier: 3, plus: 5 } },
  });
  const p = craftingPlayer(s).player;
  assert.equal(p.skills.smithing, game.levelXp(50));
  assert.equal(p.equipment.hammer, game.encode(game.withRarity(365, 3), 5));
  assert.equal(p.eatAt, 0);
  assert.deepEqual(p.bank, {});
  assert.ok(craftingStats(s).speedBonus > 0);
  assert.equal(d.levels.cooking, 1);
});

test('quality mapping keeps non-quality ingredients unchanged and uses original recipe outputs', () => {
  const job = craftingJobs.find((j) =>
    game.recipeInputs(j, 4).some((i, n) => i.itemId === j.inputs[n].itemId),
  );
  assert.ok(job);
  const mapped = craftingMaterials(job, 4, 3);
  for (const input of game.recipeInputs(job, 4)) assert.equal(mapped[input.itemId], input.qty * 3);
  for (const j of craftingJobs.filter((j) => !j.upgrade))
    for (const tier of craftingTiers(j)) {
      assert.equal(game.craftingOutput(j, tier), game.withRarity(j.output.itemId, tier));
      assert.ok(game.item(game.craftingOutput(j, tier)));
      assert.deepEqual(
        craftingMaterials(j, tier, 2),
        Object.fromEntries(game.craftingInputs(j, tier).map((i) => [i.itemId, i.qty * 2])),
      );
    }
});
test('materials and valuation enforce quantity and money bounds', () => {
  const coal = craftingJobs.find((j) => j.inputs?.some((i) => i.qty > 1));
  assert.throws(() => craftingMaterials(coal, 0, Number.MAX_SAFE_INTEGER), /quantityOverflow/);
  assert.throws(() => priceItems({ 1: Number.MAX_SAFE_INTEGER + 1 }, {}), /quantityOverflow/);
  assert.throws(
    () => priceItems({ 1: 2 }, setItemPrice(priceDefaults(), 1, Number.MAX_SAFE_INTEGER).prices),
    /priceOverflow/,
  );
});
for (const skill of craftingSkills)
  test(`${skill}: count-limited engine matches independent original offline XP, products, burning and banking`, () => {
    const s = craftingDefaults();
    s.skill = skill;
    if (skill === 'alchemy') s.levels.alchemy = 70;
    s.hotSetting = 'off';
    s.brews.elixir = 2;
    s.masteries.xp = 40;
    s.masteries.craft = 10;
    s.perks.quick = 5;
    s.house = {
      ...s.house,
      [{
        cooking: 'range',
        smithing: 'forge',
        fletching: 'fletchrack',
        herblore: 'herbrack',
        crafting: 'loom',
        alchemy: 'lab',
      }[skill]]: 5,
    };
    const job = first(skill),
      actual = simulateCrafting(s, job, 2, 500),
      native = nativeResult(s, job, 2, 500);
    assert.equal(
      Object.values(actual.activityTicks).reduce((a, b) => a + b, 0),
      actual.elapsedTicks,
    );
    assert.equal(actual.extraTicks + actual.activityTicks.working, actual.elapsedTicks);
    assert.equal(actual.activityTicks.walking, actual.movingTicks);
    assert.ok(actual.extraTicks >= actual.movingTicks);
    assert.equal(actual.complete, true);
    assert.equal(actual.completed, 500);
    assert.equal(actual.success + actual.burnt, 500);
    assert.equal(actual.xp, native.xp);
    assert.deepEqual(actual.sampleItems, native.report.itemsGained);
    assert.equal(actual.deposits, native.report.deposits);
    assert.equal(actual.burnt, native.report.burnt);
    assert.equal(actual.endLevel, game.level(native.player.skills[skill]));
    assert.equal(actual.elapsedTicks, native.player.lastStop.tick - START_TICK - 1);
    assert.deepEqual(actual.consumed, craftingMaterials(job, 2, 500));
    assert.ok(actual.endLevel > actual.startLevel);
    if (skill === 'cooking') assert.ok(actual.burnt > 0);
    if (skill === 'fletching' || skill === 'crafting') assert.ok(actual.deposits > 0);
  });
test('every supported crafting recipe and rarity completes at unlocked level with original offline agreement', () => {
  const s = craftingDefaults();
  s.hotSetting = 'off';
  for (const k of craftingSkills) s.levels[k] = game.maxLevel;
  for (const job of craftingJobs.filter((j) => !j.upgrade))
    for (const tier of craftingTiers(job)) {
      const actual = simulateCrafting(s, job, tier, 3),
        native = nativeResult(s, job, tier, 3);
      assert.equal(actual.complete, true, `${job.id}:${tier}`);
      assert.equal(actual.completed, 3);
      assert.equal(actual.xp, native.xp, `${job.id}:${tier} XP`);
      assert.deepEqual(actual.sampleItems, native.report.itemsGained, `${job.id}:${tier} products`);
    }
});
test('burns award no XP; safe cooking levels remove burns; per-craft rounding precedes summation', () => {
  const s = craftingDefaults();
  s.hotSetting = 'off';
  const j = first('cooking'),
    r = simulateCrafting(s, j, 1, 10);
  assert.equal(r.xp, r.success * 6);
  assert.equal(r.burnt, 5);
  assert.equal(r.consumed[1020], 10);
  s.levels.cooking = 26;
  assert.equal(simulateCrafting(s, j, 4, 100).burnt, 0);
  s.guildXp = 10;
  const smith = simulateCrafting(s, first('smithing'), 0, 10);
  assert.equal(smith.xp, 70);
});
test('automatic depot ignores legacy settings and preserves time limits and input checks', () => {
  const s = craftingDefaults();
  s.hotSetting = 'off';
  s.levels.smithing = 30;
  const job = first('smithing'),
    legacy = { ...s, homeBank: game.world.banks.at(-1).id };
  const scenario = createCraftingScenario(s, job, 0, 20);
  const fromLegacy = createCraftingScenario(legacy, job, 0, 20);
  assert.equal(fromLegacy.site.id, scenario.site.id);
  assert.equal(fromLegacy.bank.id, game.homeBank(scenario.context, scenario.site).id);
  assert.equal(fromLegacy.player.homeBank, scenario.bank.id);
  const r = simulateCrafting(s, first('smithing'), 0, 100, { maxTicks: 200 });
  assert.equal(r.complete, false);
  assert.equal(r.error, 'timeLimit');
  assert.equal(r.elapsedTicks, 200);
  assert.ok(r.completed < 100);
  assert.throws(() => simulateCrafting(s, first('smithing'), 0, 0), /invalidQuantity/);
  assert.throws(
    () => simulateCrafting(s, first('smithing'), 0, 1, { maxTicks: MAX_CRAFT_TICKS + 1 }),
    /invalidDuration/,
  );
  s.levels.smithing = 1;
  assert.throws(
    () =>
      simulateCrafting(
        s,
        craftingJobs.find((j) => j.skill === 'smithing' && j.levelReq > 1),
        0,
        10,
      ),
    /levelTooLow/,
  );
});
test('current-time hot windows are mapped to the crafting skill and change no material quantities', () => {
  const s = craftingDefaults();
  s.skill = 'smithing';
  s.hotSetting = 'current';
  const now = Date.UTC(2026, 9, 12, 8),
    job = first('smithing'),
    scenario = createCraftingScenario(s, job, 0, 10, { now, maxTicks: 6000 });
  const expected = combatHotWindows(combatHot(now, 1, 'smithing'));
  for (const window of expected)
    assert.ok(scenario.context.windows.some((w) => JSON.stringify(w) === JSON.stringify(window)));
  assert.deepEqual(scenario.materials, { 1: 10, 2: 10 });
});
test('character import uses shared protocol and retains failures and independent settings', () => {
  const s = craftingDefaults();
  const p = craftingPlayer(s).player;
  p.skills.alchemy = game.levelXp(90);
  p.equipment.flask = game.withRarity(774, 2);
  p.skills.cooking = game.levelXp(40) + 7;
  p.equipment.pan = game.withRarity(360, 2);
  p.house.range = 8;
  p.houseFurniture.range = { cell: 0, slot: 0 };
  p.house.lab = 12;
  p.houseFurniture.lab = { cell: 0, slot: 1 };
  p.brews.elixir = p.lastTick + 100;
  p.brewTier.elixir = 2;
  p.homeBank = 2;
  const snapshot = { version: 2, capturedAt: Date.now(), player: p, worldTick: p.lastTick, worldBuffs: [] },
    result = importCrafting(s, snapshot);
  assert.equal(result.state.levels.alchemy, 90);
  assert.deepEqual(result.state.gear.flask, { id: 774, tier: 2, plus: 0 });
  assert.equal(result.state.levels.cooking, 40);
  assert.equal(result.state.gear.pan.id, 360);
  assert.equal(result.state.gear.pan.tier, 2);
  assert.equal(result.state.house.range, 8);
  assert.equal(result.state.house.lab, 12);
  delete p.houseFurniture.lab;
  assert.equal(importCrafting(result.state, snapshot).state.house.lab, 0);
  assert.equal(result.state.brews.elixir, 2);
  assert.equal(result.state.hotSetting, 'current');
  assert.ok(!Object.hasOwn(result.state, 'homeBank'));
  assert.equal(result.state.workXp.cooking, game.levelXp(40) + 7);
  assert.equal(craftingPlayer(result.state).player.skills.cooking, game.levelXp(40));
  assert.equal(
    normalizeCrafting({ ...result.state, levels: { ...result.state.levels, cooking: 41 } }).workXp.cooking,
    undefined,
  );
  delete p.skills.smithing;
  const partial = importCrafting(result.state, snapshot);
  assert.ok(partial.warnings.includes('skills.smithing'));
  assert.equal(partial.state.levels.smithing, result.state.levels.smithing);
  assert.throws(() => importCrafting(s, { ...snapshot, version: 1 }), /invalidSnapshot/);
});

test('24-hour rates include native XP, products and consumption over the selected time window', async () => {
  const { simulateCraftingWindow } = await import('../src/shared/work/crafting-simulation.js');
  const s = craftingDefaults();
  s.hotSetting = 'off';
  const job = first('cooking'),
    ticks = (24 * 3600000) / game.tickMs;
  const result = simulateCraftingWindow(s, job, 0);
  const { player, context } = createCraftingScenario(s, job, 0, ticks, { maxTicks: ticks });
  const xp = player.skills[job.skill],
    events = [];
  for (let i = 1; i <= ticks; i++) questlessTick(game, player, context, START_TICK + i, events);
  assert.equal(result.complete, true);
  assert.equal(result.error, null);
  assert.equal(result.elapsedTicks, ticks);
  assert.equal(result.xp, player.skills[job.skill] - xp);
  assert.equal(result.completed, events.filter((e) => ['produced', 'burnt'].includes(e.kind)).length);
  assert.deepEqual(result.consumed, craftingMaterials(job, 0, result.completed));
});

test('starting work details use native recipe chances and deterministic upgrade durations', () => {
  const state = craftingDefaults();
  for (const skill of craftingSkills) state.levels[skill] = 110;
  const { player } = craftingPlayer(state);
  for (const job of craftingJobs) {
    const stats = craftingJobStats(state, job);
    if (job.upgrade) {
      assert.equal(stats.chance, null);
      const result = simulateCrafting(state, job, 0, 1);
      assert.ok(Math.abs(stats.seconds - (result.workingTicks * game.tickMs) / 1000) < 1e-9);
    } else {
      assert.equal(stats.chance, game.workChance(job, player));
      assert.equal(stats.seconds, game.tickMs / 1000 / stats.chance);
    }
  }
});

test('alchemy only offers keys with tier-specific unlocks, bank inputs and flask speed', () => {
  const job = first('alchemy');
  assert.deepEqual(craftingTiers(job), [0, 1, 2, 3, 4]);
  const state = normalizeCrafting({ skill: 'alchemy', levels: { crafting: 75 }, hotSetting: 'off' });
  assert.equal(state.levels.alchemy, 1);
  assert.equal(state.gear.flask.id, 0);
  for (const [tier, [level, id, qty]] of [
    [50, 779, 600],
    [60, 779, 1000],
    [70, 778, 1000],
    [80, 764, 2000],
    [90, 764, 4000],
  ].entries()) {
    state.levels.alchemy = level - 1;
    assert.throws(() => createCraftingScenario(state, job, tier, 1), /levelTooLow/);
    state.levels.alchemy = level;
    const r = simulateCrafting(state, job, tier, 2);
    assert.deepEqual(r.consumed, { [game.withRarity(992, tier)]: 2, [id]: qty * 2 });
    assert.equal(r.items[game.withRarity(909, tier)], 2);
    assert.equal(r.deposits, 0);
  }
  assert.equal(craftingRooms.length, 6);
  assert.ok(craftingRooms.some((r) => r.id === 'lab'));
  const legacy = normalizeCrafting({ skill: 'alchemy', levels: { crafting: 75 }, hotSetting: 'off' });
  assert.equal(legacy.house.lab, 0);
  assert.equal(
    normalizeCrafting({ house: { lab: game.houseLevelLimit + 10 } }).house.lab,
    game.houseLevelLimit,
  );
  const seconds = craftingJobStats(state, job).seconds;
  const baseline = simulateCrafting(state, job, 4, 2);
  state.house.lab = 50;
  assert.equal(craftingJobStats(state, job).seconds, seconds);
  assert.deepEqual(simulateCrafting(state, job, 4, 2), baseline);
  state.gear.flask = { id: 774, tier: 2, plus: 0 };
  assert.ok(craftingJobStats(state, job).seconds < seconds);
  assert.ok(craftingStats(state).speedBonus > 0);
});
