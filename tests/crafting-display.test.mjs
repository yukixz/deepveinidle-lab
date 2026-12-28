import {
  detail as renderDetail,
  detailLine,
  detailGroup,
  dailyItemLine,
} from '../src/components/result-details.js';
import { sortedItems } from '../src/shared/prices/detail-order.js';
import { gameIcon } from '../src/components/game-icon.js';
import { moduleBody } from './helpers/module-body.mjs';
import { escapeHtml as esc } from '../src/utils/html.js';
import { createDetailsState } from '../src/components/details-state.js';
import { workUpgradeCell } from '../src/components/work-upgrade.js';
import { timingDetails } from '../src/components/activity-timing.js';
import { characterBonusNote } from '../src/components/character-bonus-fields.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as game from '../src/upstream.js';
import * as model from '../src/shared/work/crafting-model.js';
import * as store from '../src/shared/work/crafting-store.js';
import { valuationPrice } from '../src/shared/prices/item-prices.js';
import {
  compactNumber,
  formatDropQuantity,
  formatOneDecimal,
  formatUnitPrice,
} from '../src/utils/number-format.js';
const source = fs.readFileSync(
  new URL('../src/pages/crafting/crafting-controls.js', import.meta.url),
  'utf8',
);
function page(language = 'zh') {
  const context = vm.createContext({
    esc,
    gameIcon,
    createDetailsState,
    renderDetail,
    detailLine,
    detailGroup,
    dailyItemLine,
    sortedItems,
    timingDetails,
    workUpgradeCell,
    compactNumber,
    formatDropQuantity,
    formatOneDecimal,
    formatUnitPrice,
    registerCharacterUpdates: () => ({ read() {} }),
    ...model,
    ...store,
    game,
    valuationPrice,
    pageValuation: (page, prices) => (id) => valuationPrice(id, prices),
    localStorage: {
      getItem() {
        return null;
      },
      removeItem() {},
    },
    translatedName: (n) => n,
    translatedItemName: (id) => String(id),
    getSnapshot: () => ({ getItem: () => ({ price: null, vendorPrice: 0 }) }),
    subscribe() {},
  });
  vm.runInContext(moduleBody(source).replaceAll('import.meta.url', "'http://localhost/'"), context);
  assert.deepEqual(Array.from(vm.runInContext('selectedTiers', context)), [0]);
  vm.runInContext(
    `language=${JSON.stringify(language)};state.levels.cooking=100;[1,2,3,4].forEach(t=>selectedTiers.add(t));`,
    context,
  );
  return context;
}
test('all five rarities appear independently, with XP and profit first and no quantity input', () => {
  for (const lang of ['zh', 'en']) {
    const p = page(lang),
      rows = vm.runInContext('visibleJobs()', p);
    assert.equal(rows.length, 40);
    assert.deepEqual(
      Array.from(rows.slice(0, 5), (r) => r.tier),
      [0, 1, 2, 3, 4],
    );
    const headers = vm.runInContext('headers()', p);
    assert.equal((headers.match(/<th /g) || []).length, 9);
    const row = vm.runInContext('recipeRow(visibleJobs()[0])', p);
    assert.equal((row.match(/class="game-icon"/g) || []).length, 1);
    assert.match(row.split('</td>')[0], /class="game-icon"/);
    assert.equal((row.match(/<td[ >]/g) || []).length, 9);
    assert.doesNotMatch(row, /<select/);
    assert.ok(
      headers.indexOf(lang === 'zh' ? '经验/天' : 'XP/day') <
        headers.indexOf(lang === 'zh' ? '材料成本/天' : 'Material cost/day'),
    );
    assert.match(
      row,
      lang === 'zh'
        ? /<\/strong> <span class="item-rarity" data-rarity="0">普通/
        : /<\/strong> <span class="item-rarity" data-rarity="0">Normal/,
    );
    assert.match(headers, /data-craft-sort="levelReq"/);
  }
});

test('rarity filter defaults to normal and combines with search', () => {
  const p = page();
  vm.runInContext('selectedTiers.clear();selectedTiers.add(0)', p);
  // Use the actual upstream recipe name to avoid translation assumptions.
  vm.runInContext('query=craftingJobs.find(j=>j.id===61).name', p);
  assert.equal(vm.runInContext('visibleJobs().length', p), 1);
  assert.equal(vm.runInContext('visibleJobs()[0].tier', p), 0);
  vm.runInContext('selectedTiers.add(2)', p);
  assert.deepEqual(Array.from(vm.runInContext('visibleJobs().map(p=>p.tier)', p)), [0, 2]);
  const html = vm.runInContext('rarityFilters()', p);
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 2);
  vm.runInContext('selectedTiers.clear()', p);
  assert.equal(vm.runInContext('visibleJobs().length', p), 0);
});

test('calculation status keeps its layout slot when idle, running and failed', () => {
  const p = page(),
    status = {
      classList: {
        toggle(name, value) {
          assert.equal(name, 'is-idle');
          status.idle = value;
        },
      },
    };
  p.document = {
    querySelector(selector) {
      assert.equal(selector, '#craft-results .craft-progress');
      return status;
    },
  };
  const paint = () => vm.runInContext('paintCraftingProgress()', p);
  paint();
  assert.equal(status.idle, true);
  vm.runInContext('running=true;progress={completed:1,total:5}', p);
  paint();
  assert.match(status.textContent, /1\/5/);
  assert.equal(status.title, status.textContent);
  assert.equal(status.idle, false);
  vm.runInContext("running=false;workerError='workerFailed'", p);
  paint();
  assert.equal(status.idle, false);
  assert.match(source, /craft-recipe-heading.*craft-progress/);
  assert.doesNotMatch(source, /<p class="table-note gather-progress"/);
});

test('recipe cost and value details show read-only prices', () => {
  const p = page();
  vm.runInContext(
    `getSnapshot=()=>({getItem:id=>({price:id===20?2500:1250,vendorPrice:0})});
 const recipe=visibleJobs()[0];
 rateCache.set(recipe.key,{signature:signature(recipe),result:{completed:1,xp:999.25,items:{60:1},consumed:{20:1}}});`,
    p,
  );
  const row = vm.runInContext('recipeRow(visibleJobs()[0])', p);
  assert.doesNotMatch(row, /<input/);
  assert.match(row, /-cost/);
  assert.match(row, /-value/);
  assert.match(row, /<summary>999\.25<\/summary>/);
  assert.match(row, /<td class="column-highlight">-1\.25K<\/td>/);
  assert.match(row, /-cost"><summary>2\.50K<\/summary>/);
  assert.match(row, /-value"><summary>1\.25K<\/summary>/);
  assert.match(
    row,
    /20 · 普通<\/span> <span class="item-price">2\.50K<\/span><\/span><span>× 1 = 2\.50K<\/span>/,
  );
  assert.match(
    row,
    /60 · 普通<\/span> <span class="item-price">1\.25K<\/span><\/span><span>× 1 = 1\.25K<\/span>/,
  );
});

test('craft profit charges potions separately from recipe inputs and scales the breakdown to a day', () => {
  const p = page();
  p.pageValuation = () => (id, group) => ({
    price: { products: 100, materials: 10, consumables: 3 }[group],
    fallback: false,
  });
  const row = vm.runInContext(
    `state.simulationHours=2;
     const recipe=visibleJobs()[0], result={completed:4,xp:16,items:{60:3.5,70:0.5},consumed:{20:4},potionItems:{225:2}};
     rateCache.set(recipe.key,{signature:signature(recipe),result});
     recipeRow(recipe)`,
    p,
  );
  const values = vm.runInContext('valuedRate(result, recipeValuation())', p);
  assert.equal(values.cost, 46);
  assert.equal(values.profit, 354);
  assert.match(row, /-value"><summary>4\.20K<\/summary>/);
  assert.match(row, /-extras"><summary>600<\/summary>/);
  assert.match(row, /70 · 普通<\/span> <span class="item-price">100<\/span><\/span><span>× 6 = 600<\/span>/);
  assert.match(
    row,
    /60 · 普通<\/span> <span class="item-price">100<\/span><\/span><span>× 42 = 4\.20K<\/span>/,
  );
  assert.match(row, /20 · 普通<\/span> <span class="item-price">10<\/span><\/span><span>× 48 = 480<\/span>/);
  assert.match(row, /-profit"><summary>4\.25K<\/summary>/);
  assert.match(row, /消耗品\/天<\/span><span>72<\/span>/);
  assert.match(row, /225 · 普通<\/span> <span class="item-price">3<\/span><\/span><span>× 24 = 72<\/span>/);
  assert.match(row, /-cost"><summary>480<\/summary>/);
});

test('upgrades stay in the nine-column table without extra recipe notes and display daily simulation results', () => {
  for (const lang of ['zh', 'en']) {
    const p = page(lang);
    vm.runInContext("state.skill='smithing';query='Colossus blade';state.levels.smithing=99", p);
    const recipes = vm.runInContext('visibleJobs()', p);
    assert.equal(recipes.length, 5);
    vm.runInContext(
      `const recipe=visibleJobs()[0];rateCache.set(recipe.key,{signature:signature(recipe),result:{completed:12,xp:22800,items:{350:12},consumed:{114:12}}});`,
      p,
    );
    const row = vm.runInContext('recipeRow(visibleJobs()[0])', p);
    assert.equal((row.match(/<td[ >]/g) || []).length, 9);
    assert.doesNotMatch(row, /即时升级 · 底装 \+0|Instant upgrade · base \+0|gear-stats/);
    assert.match(row, /<summary>22\.80K<\/summary>/);
    assert.match(row, lang === 'zh' ? /平均单次经验/ : /Average XP per action/);
  }
});

test('daily craft count rounds for display while sorting retains raw counts', () => {
  const p = page();
  vm.runInContext(
    `const recipe=visibleJobs()[0];rateCache.set(recipe.key,{signature:signature(recipe),result:{completed:241.6,xp:480,items:{40:240},consumed:{20:240}}});`,
    p,
  );
  const row = vm.runInContext('recipeRow(visibleJobs()[0])', p);
  assert.ok(row.match(/<td[^>]*>.*?<\/td>/g)[4].includes('<summary>242</summary>'));
  assert.equal(vm.runInContext('rateFor(visibleJobs()[0]).result.completed', p), 241.6);
});

test('valuation errors preserve all nine cells, highlighted XP/profit and plain recipe name', () => {
  const p = page();
  vm.runInContext(
    `const recipe=visibleJobs()[0];
    rateCache.set(recipe.key,{signature:signature(recipe),result:{completed:1,items:{60:1},consumed:{20:1}}});
    priceItems=()=>{throw Error('priceOverflow')}`,
    p,
  );
  const row = vm.runInContext('recipeRow(visibleJobs()[0])', p);
  assert.equal((row.match(/<td[ >]/g) || []).length, 9);
  assert.match(row, /金额超出安全计算范围/);
  assert.equal((row.match(/class="column-highlight"/g) || []).length, 2);
});

test('XP details use unrounded run totals, include burnt attempts and handle zero completed actions', () => {
  const p = page();
  vm.runInContext(
    `const recipe=visibleJobs()[0];rateCache.set(recipe.key,{signature:signature(recipe),result:{completed:4,success:3,burnt:1,xp:15,items:{},consumed:{}}});`,
    p,
  );
  const row = vm.runInContext('recipeRow(visibleJobs()[0])', p);
  assert.match(row, /id="craft-61:0-xp"/);
  assert.match(row, /平均单次经验<\/span><span>3\.8<\/span>/);
  vm.runInContext('rateFor(visibleJobs()[0]).result.completed=0;rateFor(visibleJobs()[0]).result.xp=0', p);
  assert.match(vm.runInContext('recipeRow(visibleJobs()[0])', p), /单次经验<\/span><span>—<\/span>/);
});

test('rate tasks follow category and rarity while search remains a display filter', () => {
  const p = page();
  vm.runInContext('state.levels.cooking=1;selectedTiers.clear();selectedTiers.add(0)', p);
  assert.equal(vm.runInContext('pendingRecipes().length', p), 1);
  vm.runInContext("query='no-such-item'", p);
  assert.equal(vm.runInContext('visibleJobs().length', p), 0);
  assert.equal(vm.runInContext('pendingRecipes().length', p), 1);
  vm.runInContext('query=craftingJobs.find(j=>j.id===61).name;selectedTiers.add(2)', p);
  assert.deepEqual(Array.from(vm.runInContext('pendingRecipes().map(p=>p.key)', p)), ['61:0', '61:2']);
  vm.runInContext("group='missing'", p);
  assert.equal(vm.runInContext('pendingRecipes().length', p), 0);
  vm.runInContext("group='';query='';selectedTiers.clear()", p);
  assert.equal(vm.runInContext('pendingRecipes().length', p), 0);
  vm.runInContext(
    'selectedTiers.add(4);query=craftingJobs.find(j=>j.id===61).name;const recipe=visibleJobs()[0];rateCache.set(recipe.key,{signature:signature(recipe),result:{completed:10}})',
    p,
  );
  assert.equal(vm.runInContext('pendingRecipes().length', p), 0);
});

test('movement share uses unrounded elapsed ticks, handles zero time and sorts numerically', () => {
  for (const lang of ['zh', 'en']) {
    const p = page(lang);
    vm.runInContext(
      `selectedTiers.clear();selectedTiers.add(0);selectedTiers.add(1);const recipes=visibleJobs().slice(0,2);recipes.forEach((recipe,i)=>rateCache.set(recipe.key,{signature:signature(recipe),result:{completed:4,xp:15,items:{},consumed:{},extraTicks:i?1:2,elapsedTicks:i?3:6}}));`,
      p,
    );
    const cell = () => vm.runInContext('recipeRow(visibleJobs()[0])', p).match(/<td[^>]*>.*?<\/td>/g)[3];
    assert.match(cell(), /<summary>33\.3%<\/summary>/);
    const headings = vm.runInContext('headers()', p);
    assert.ok(
      headings.indexOf('data-craft-sort="movingRatio"') < headings.indexOf('data-craft-sort="completed"'),
    );
    vm.runInContext('state.simulationHours=1', p);
    // Refresh signatures after changing duration; percentages must not scale to a day.
    vm.runInContext('recipes.forEach(recipe=>rateCache.get(recipe.key).signature=signature(recipe))', p);
    assert.match(cell(), /<summary>33\.3%<\/summary>/);
    vm.runInContext('rateFor(recipes[0]).result.extraTicks=0', p);
    assert.match(cell(), /<summary>0\.0%<\/summary>/);
    vm.runInContext("sort='movingRatio';direction='desc'", p);
    assert.equal(vm.runInContext('sortedJobs()[0].tier', p), 1);
    vm.runInContext("direction='asc'", p);
    assert.equal(vm.runInContext('sortedJobs()[0].tier', p), 0);
    vm.runInContext('rateFor(recipes[0]).result.elapsedTicks=0', p);
    assert.equal(cell(), '<td>—</td>');
    assert.equal(vm.runInContext('sortedJobs()[0].tier', p), 1);
    vm.runInContext('rateCache.clear()', p);
    assert.equal(cell(), lang === 'zh' ? '<td>计算中…</td>' : '<td>Calculating…</td>');
  }
});

test('recipe cache signature tracks earring and lab room for alchemy only', () => {
  const p = page();
  vm.runInContext(
    "state.skill='alchemy';state.levels.alchemy=50;selectedTiers.clear();selectedTiers.add(0);",
    p,
  );
  const base = vm.runInContext('signature(visibleJobs()[0])', p);
  vm.runInContext('state.gear.earring={id:993,tier:2,plus:0};', p);
  assert.notEqual(vm.runInContext('signature(visibleJobs()[0])', p), base);
  const withEarring = vm.runInContext('signature(visibleJobs()[0])', p);
  vm.runInContext('state.house.forge=10;', p);
  assert.equal(vm.runInContext('signature(visibleJobs()[0])', p), withEarring);
  vm.runInContext('state.house.lab=10;', p);
  assert.notEqual(vm.runInContext('signature(visibleJobs()[0])', p), withEarring);
});

test('alchemy lab note uses dissolving speed on crafting and alchemy speed on dungeon', () => {
  assert.equal(characterBonusNote('craft', 'house.lab', 7, 'zh'), '溶解速度 +7.0%（不加速钥匙）');
  assert.equal(
    characterBonusNote('craft', 'house.lab', 7, 'en'),
    'Dissolving speed +7.0% (does not speed keys)',
  );
  assert.equal(characterBonusNote('dungeon', 'house.lab', 7, 'zh'), '炼金速度 +7.0%');
  assert.equal(characterBonusNote('dungeon', 'house.lab', 7, 'en'), 'Alchemy speed +7.0%');
});
