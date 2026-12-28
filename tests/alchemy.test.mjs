import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../src/upstream.js';
import { START_TICK, simulationTick } from '../src/shared/combat/simulation.js';
import {
  normalizeAlchemy,
  alchemyPlayer,
  calculateAlchemy,
  importAlchemy,
  valueAlchemy,
  products,
} from '../src/pages/alchemy/model.js';
import { defaults, selectRows } from '../src/pages/alchemy/results.js';

const base = normalizeAlchemy({ levels: { alchemy: 110 } });
const { rows } = calculateAlchemy(base);
test('alchemy matches native eligibility by product, level and bank locks', () => {
  assert.deepEqual(
    products.map((p) => rows.filter((r) => r.product === p && !r.reason).length),
    [1377, 465, 1377],
  );
  for (const level of [1, 15, 30, 110]) {
    const state = normalizeAlchemy({ levels: { alchemy: level }, bankLocked: [1] });
    const p = alchemyPlayer(state);
    for (const r of calculateAlchemy(state).rows) {
      assert.equal(
        !r.reason,
        level >= game.alchemyRules.config.productLevel[r.product] &&
          !game.alchemyRules.eligibility(p, r.product, r.id),
      );
      assert.ok(
        Number.isFinite(r.count) &&
          r.count > 0 &&
          r.count <= (game.alchemyRules.config.maxPerTick * 3600000) / game.tickMs,
      );
    }
  }
  const copper = rows[0];
  assert.equal(copper.id, 1);
  assert.equal(copper.unit, 0.8);
  assert.equal(copper.chance * copper.amount, 0.02);
});
test('alchemy pricing preserves unknown values, free materials and independent targets', () => {
  const options = rows.filter((r) => r.id === 1);
  const priced = valueAlchemy(options, (id, group) => ({
    price: group === 'materials' ? 1 : 2,
    fallback: id === game.alchemyRules.output('boss'),
  }));
  const [house, boss] = priced;
  assert.equal(house.profit, 2 * (house.essence + house.clean) - house.count);
  assert.equal(boss.profit, null);
  assert.equal(valueAlchemy(options, () => ({ price: 0 }))[0].margin, null);
  const select = (f) => selectRows(priced, { ...defaults(), ...f }, null, -1, 'zh').selected;
  assert.equal(select({ profitable: true }).length, 2);
  assert.equal(select({ products: [] }).length, 0);
  assert.equal(select({ tiers: [] }).length, 0);
  assert.equal(select({ products: ['boss'] })[0].profit, null);
});
test('alchemy imports skill-bound mastery, equipment, laboratory and lock list', () => {
  const player = alchemyPlayer(base);
  player.bankLocked = [1];
  player.masteryPage = 1;
  player.masterySkills = { alchemy: 2 };
  player.masteryAway = { 2: { rare: 10, craft: 20 } };
  player.equipment.flask = 770;
  player.house.lab = 10;
  player.houseFurniture.lab = { slot: 0, cell: 0 };
  const snapshot = { version: 2, capturedAt: Date.now(), player };
  const { state } = importAlchemy(normalizeAlchemy(), snapshot);
  assert.equal(state.levels.alchemy, 110);
  assert.equal(state.masteries.rare, 10);
  assert.equal(state.gear.flask.id, 770);
  assert.equal(state.house.lab, 10);
  const result = calculateAlchemy(state);
  assert.equal(result.rows[0].reason, 'locked');
  assert.ok(result.rows[1].threshold < rows[1].threshold);
  assert.ok(result.rows[1].chance > rows[1].chance);
  player.bankLocked = ['bad'];
  assert.throws(() => importAlchemy(state, snapshot), /invalidSnapshot/);
});
test('full packs match native work, travel, XP and output over repeated trips', () => {
  for (const [product, config] of [
    ['house', {}],
    [
      'boss',
      {
        gear: { mount: { id: 328, tier: 3 }, flask: { id: 771, tier: 2 } },
        masteries: { craft: 20, move: 10, xp: 20 },
        perks: { quick: 3, pockets: 4 },
        house: { lab: 20 },
      },
    ],
    ['enhance', { brews: { swift: 2, elixir: 3 } }],
  ]) {
    const state = normalizeAlchemy({ ...base, ...config });
    const row = calculateAlchemy(state).rows.find((r) => r.id === 1 && r.product === product);
    const p = alchemyPlayer(state),
      context = { ...game.createContext(game.world, 0), hypothetical: true, windows: [] };
    p.homeBank = 1;
    let player;
    game.predict(p, context, (x) => {
      player = x;
      return false;
    });
    player.bank[1] = 100000;
    assert.ok(game.alchemyRules.start(player, context, product, [{ id: 1, qty: null }], null));
    let first = 0,
      items = 0,
      xp = 0,
      amount = 0,
      end = 0;
    const packs = 100;
    for (let i = 1; i < 10000; i++) {
      const events = [];
      simulationTick(player, context, START_TICK + i, events);
      for (const e of events)
        if (e.kind === 'dissolved') {
          first ||= i;
          items += e.items;
          xp += e.xp;
          amount += e.amount;
        }
      if (items === packs * row.batch) {
        end = i;
        break;
      }
    }
    assert.ok(end > 0);
    assert.equal(end - first + 1, Math.ceil(items * row.work) + (packs - 1) * row.trip);
    assert.equal(xp, Math.floor(items * row.unitXp));
    assert.equal(amount, Math.floor(items * row.unit));
  }
  const stacked = rows.find((r) => r.stackable);
  assert.equal(stacked.overhead, 0);
});
