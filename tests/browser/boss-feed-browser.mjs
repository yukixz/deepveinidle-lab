import { chooseItem } from '../helpers/character-item.mjs';
import { openPriceSettings } from '../helpers/simulation-settings.mjs';
import { clickMenu, selectLanguage } from '../helpers/sidebar.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { browserPath } from '../../scripts/release-common.mjs';
import { priceDefaults, priceStorageKey } from '../../src/shared/prices/item-prices.js';
import { marketPricesUrl } from '../../src/shared/prices/market-import.js';
import { levelXp } from '../../src/upstream.js';

const directory = process.argv[2] ?? '.test-artifacts/boss-feed';
await fs.mkdir(directory, { recursive: true });
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let browser;
try {
  const base = await Promise.race([
    once(server.stdout, 'data').then(([data]) => String(data).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]),
    once(server, 'exit').then(([code]) => {
      throw Error('Local server exited: ' + code);
    }),
  ]);
  assert.ok(base);
  browser = await chromium.launch({ executablePath: await browserPath(), headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  const prices = priceDefaults();
  prices.preferences.autoImport = false;
  const otherBossLevels = [
    [1, 'fishing', 'cooking', 91, 92],
    [2, 'woodcutting', 'fletching', 93, 94],
    [3, 'farming', 'herblore', 95, 96],
    [4, 'thieving', 'crafting', 97, 98],
  ];
  const levels = [
    ['mining', 105],
    ['smithing', 105],
    ...otherBossLevels.flatMap(([, first, second, firstLevel, secondLevel]) => [
      [first, firstLevel],
      [second, secondLevel],
    ]),
  ];
  const imported = {
    version: 2,
    capturedAt: Date.now(),
    worldTick: 20,
    worldBuffsVersion: 1,
    worldBuffs: [{ fromTick: 19, toTick: 21, xpMult: 1.12 }],
    player: {
      id: 1,
      name: 'BrowserTest',
      lastTick: 20,
      skills: Object.fromEntries(levels.map(([skill, level]) => [skill, levelXp(level)])),
      masteryPage: 1,
      masterySkills: { mining: 1, smithing: 2, fishing: 1, cooking: 2 },
      masteries: { gather: 4, craft: 12 },
      masteryAway: { 2: { craft: 19 } },
      equipment: {},
      brews: {},
      house: {},
      houseFurniture: {},
      perks: {},
      guildBonus: 0.05,
      bossMarks: [],
    },
  };
  await context.addInitScript(
    ({ prices, key, imported }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(prices));
      window.bossFeedReads = 0;
      document.addEventListener('dvi-character-request', (event) => {
        const request = JSON.parse(event.detail);
        if (request.action === 'read') window.bossFeedReads++;
        const response = {
          id: request.id,
          source: 'dvi-character-script',
          version: '2.4',
          ready: true,
          snapshot: request.action === 'read' ? imported : undefined,
        };
        document.dispatchEvent(
          new CustomEvent('dvi-character-response', { detail: JSON.stringify(response) }),
        );
      });
    },
    { prices, key: priceStorageKey, imported },
  );
  let requests = 0;
  await context.route(marketPricesUrl, async (route) => {
    requests++;
    if (requests === 3) return route.fulfill({ status: 503, body: 'Unavailable' });
    await route.fulfill({
      json: {
        game: 'Deep Vein Idle',
        generatedAt: new Date().toISOString(),
        refreshSeconds: 60,
        items: {
          5: { lowestSell: 770, avg7d: 770, sellQty: 1000000 },
          225: { lowestSell: null, avg7d: 5000, sellQty: 0 },
          1005: { lowestSell: 750, avg7d: requests === 2 ? 650 : 500, sellQty: requests === 2 ? 91 : 81 },
          1008: { lowestSell: 630, highestBuy: 420, avg7d: 500, sellQty: 20 },
          2005: { lowestSell: requests === 2 ? null : 1200, avg7d: null, sellQty: requests === 2 ? 0 : 7 },
          2008: { lowestSell: 8500, avg7d: requests === 2 ? 9600 : 8500, sellQty: 42000 },
          2044: { lowestSell: 16000, highestBuy: 15000, avg7d: 15500, sellQty: 20 },
          3005: { lowestSell: null, avg7d: 4200, sellQty: 0 },
        },
      },
    });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const find = (name) => page.locator('#boss-feed-' + name);
  const bossButton = (id) => find('picker').locator(`button[value="${id}"]`);
  const selectedBoss = () => find('picker').locator('button[aria-pressed="true"]').getAttribute('value');
  const rows = page.locator('[data-boss-feed-row]');
  const row = (key) => rows.and(page.locator(`[data-boss-feed-row="${key}"]`));
  const coin = (key) => row(key).locator('td').nth(3);
  const textIs = (locator, text) =>
    page.waitForFunction(
      ({ selector, text }) => document.querySelector(selector)?.textContent.includes(text),
      { selector: locator, text },
    );
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('dvi-boss-feed-v1')));
  const options = (id) => find(id).locator('option').allTextContents();
  const pressed = (id) =>
    find(id)
      .locator('button[aria-pressed="true"]')
      .evaluateAll((buttons) => buttons.map((button) => button.value));
  const toggle = (id, value) => find(id).locator(`button[value="${value}"]`).click();
  async function updateMarket(status = '已刷新') {
    await openPriceSettings(page, 'boss-feed');
    await page.click('[data-page-prices="boss-feed"] [data-open-global-prices]');
    await page.click('#price-import');
    await textIs('#price-status', status);
    await page.keyboard.press('Escape');
    await page.locator('#item-prices-dialog').waitFor({ state: 'hidden' });
    await find('prices-title').press('Escape');
  }
  await page.goto(base + '/craft');
  assert.equal(
    await page.evaluate(() => {
      document.querySelector('#boss-feed-nav').click();
      return Boolean(document.querySelector('#boss-feed-comparison-title'));
    }),
    true,
    'Boss feeding content mounts during the navigation click',
  );
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('.section-nav')) return;
      window.bossFeedMountedWithNavigation = Boolean(document.querySelector('#boss-feed-comparison-title'));
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.goto(base + '/boss-feed/');
  assert.equal(
    await page.evaluate(() => window.bossFeedMountedWithNavigation),
    true,
    'Direct navigation mounts boss feeding content with the navigation',
  );
  assert.equal(await page.locator('#boss-feed-nav').textContent(), '技能首领');
  assert.deepEqual(
    await page.locator('.section-nav a').evaluateAll((links) => links.map((link) => link.dataset.section)),
    ['combat', 'gather', 'craft', 'enhance', 'mastery', 'dungeon', 'boss-feed', 'forecast'],
  );
  assert.equal(await find('section').locator('h1').textContent(), '技能首领投喂');
  assert.equal(await find('character-title').textContent(), '角色配置');
  assert.equal(await find('section').locator('.page-heading #boss-feed-boss-badge').count(), 1);
  assert.equal(await find('boss-badge').textContent(), '熔炉之心');
  assert.equal(await find('picker').locator('button').count(), 5);
  assert.equal(await selectedBoss(), '0');
  const icons = await find('picker')
    .locator('button svg')
    .evaluateAll((nodes) => nodes.map((node) => node.innerHTML));
  assert.equal(new Set(icons).size, 5);
  assert.equal(await find('section').locator('.page-heading .eyebrow').textContent(), 'SKILLING BOSSES');
  assert.equal(await find('comparison-title').textContent(), '投喂物品性价比');
  assert.equal(await find('fuel-title').textContent(), '经验炉火燃料性价比');
  assert.equal(
    await find('fuel-ranking').evaluate((node) => node.previousElementSibling?.id),
    'boss-feed-comparison',
  );
  const fuelRows = find('fuel-ranking').locator('tbody tr');
  const inStock = find('fuel-in-stock');
  const uncommonCoal = fuelRows.and(page.locator('[data-boss-fuel-item="1005"]'));
  assert.equal(await inStock.isChecked(), true);
  assert.ok(await fuelRows.locator('.empty-results').isVisible());
  await inStock.uncheck();
  assert.equal(await fuelRows.count(), 5);
  assert.equal(await fuelRows.locator('th .game-icon').count(), 5);
  assert.equal(await find('fuel-pagination').isVisible(), false);
  assert.equal(await find('box-basis').textContent(), '每100箱');
  assert.equal(
    await find('character-panel')
      .locator('.character-import-tools button + .character-settings .character-update-options')
      .count(),
    1,
  );
  assert.equal(await find('section').locator('[data-script-indicator]').count(), 0);
  await page.waitForFunction(() => document.querySelector('#sidebar-script [data-connection-state="ready"]'));
  assert.equal(await find('reset').textContent(), '清空配置');
  assert.equal(await find('storage').textContent(), '● 技能首领配置独立保存在此浏览器');
  assert.ok(await find('picker').evaluate((node) => !node.closest('#boss-feed-character-panel')));
  assert.equal(await find('simulation-title').count(), 0);
  assert.equal(await find('simulation-panel').count(), 0);
  assert.ok(await page.getByLabel('时间金币参数（M 金币／天）', { exact: true }).isVisible());
  assert.equal(await find('daily-profit-note').textContent(), '用于将时间成本换算成金币成本');
  assert.equal(await find('daily-profit').inputValue(), '0');
  assert.equal(await find('skill').inputValue(), '');
  assert.equal(await find('skill').evaluate((node) => node.nextElementSibling?.id), 'boss-feed-category');
  assert.deepEqual(await options('skill'), ['全部技能', '采矿', '锻造']);
  assert.deepEqual(await options('category'), ['全部分类', '矿石', '金属锭', '煤', '首领精华']);
  assert.deepEqual(await pressed('quality'), ['0', '1']);
  assert.deepEqual(await find('strategy').locator('option').allTextContents(), [
    '直购+自制',
    '仅直购',
    '仅自制',
  ]);
  assert.equal(await find('strategy').inputValue(), 'both');
  assert.equal(await page.getByLabel('市场卖单量 >', { exact: true }).count(), 1);
  for (const id of ['eligible', 'fire', 'charge-craft-time']) assert.equal(await find(id).isChecked(), true);
  assert.equal(await rows.count(), 0);
  assert.equal(requests, 0);
  await find('import').click();
  await textIs('#boss-feed-import-status', '已导入');
  const importWarning = find('import-status').locator('[data-import-problem]');
  assert.match(await importWarning.textContent(), /以下配置未导入，请检查：镐、锤/);
  await selectLanguage(page, 'en');
  assert.match(await importWarning.textContent(), /Some settings were not imported\. Check: Pickaxe, Hammer/);
  await selectLanguage(page, 'zh');
  for (const [id, , , firstLevel, secondLevel] of otherBossLevels) {
    await bossButton(id).click();
    assert.match(await find('import-status').textContent(), /已导入 · 精通第 1 页 · 快照时间：.*秒前/);
    assert.deepEqual(
      await find('character-skills')
        .locator('input')
        .evaluateAll((inputs) => inputs.map((input) => input.valueAsNumber)),
      [firstLevel, secondLevel],
    );
  }
  assert.equal(await page.evaluate(() => window.bossFeedReads), 1);
  await bossButton(0).click();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );

  const pageLabel = find('page-label');
  const first = find('first-page');
  const previous = find('previous-page');
  const next = find('next-page');
  const last = find('last-page');
  const rowKeys = () =>
    rows.evaluateAll((elements) => elements.map((element) => element.dataset.bossFeedRow));
  await pageLabel.waitFor({ state: 'visible' });
  assert.match(await pageLabel.textContent(), /^第 1 \/ \d+ 页$/);
  const pageCount = Number((await pageLabel.textContent()).match(/\/ (\d+)/)[1]);
  const firstPage = await rowKeys();
  assert.equal(firstPage.length, 10);
  assert.equal(await first.count(), 1);
  assert.equal(await first.isDisabled(), true);
  assert.equal(await previous.isDisabled(), true);
  await next.click();
  assert.equal(await pageLabel.textContent(), `第 2 / ${pageCount} 页`);
  const secondPage = await rowKeys();
  assert.equal(secondPage.length, 10);
  assert.equal(new Set([...firstPage, ...secondPage]).size, 20);
  await previous.click();
  assert.deepEqual(await rowKeys(), firstPage);
  await last.click();
  assert.equal(await pageLabel.textContent(), `第 ${pageCount} / ${pageCount} 页`);
  assert.equal(await next.isDisabled(), true);
  assert.equal(await last.isDisabled(), true);
  assert.ok((await rows.count()) > 0 && (await rows.count()) <= 10);
  await first.click();
  assert.deepEqual(await rowKeys(), firstPage);
  await last.click();
  await page.locator('[data-boss-feed-sort="quantity"]').click();
  assert.equal(await pageLabel.textContent(), `第 1 / ${pageCount} 页`);
  const quantities = (await rows.locator('td:nth-child(4)').allTextContents()).map((text) =>
    Number(text.replaceAll(',', '')),
  );
  const lastQuantityOnFirstPage = quantities.at(-1);
  await next.click();
  const firstQuantityOnSecondPage = Number(
    (await rows.first().locator('td:nth-child(4)').textContent()).replaceAll(',', ''),
  );
  assert.ok(lastQuantityOnFirstPage <= firstQuantityOnSecondPage);
  await find('category').selectOption('ore');
  assert.match(await pageLabel.textContent(), /^第 1 \/ \d+ 页$/);
  await find('skill').selectOption('mining');
  assert.equal(await find('category').inputValue(), 'ore');
  assert.deepEqual(await options('category'), ['全部分类', '矿石', '煤']);
  await find('skill').selectOption('smithing');
  assert.equal(await find('category').inputValue(), '');
  assert.deepEqual(await options('category'), ['全部分类', '金属锭']);
  assert.deepEqual([...new Set(await rows.locator('td:nth-child(2)').allTextContents())], ['锻造']);
  await find('skill').selectOption('');
  await find('category').selectOption('essence');
  await row('778:buy').waitFor();
  assert.equal(await row('778:buy').locator('td').first().textContent(), '任一栏');
  await row('778:buy').locator('button').click();
  assert.match(await page.locator('[id="boss-feed-detail-778:buy"]').textContent(), /按.+栏持续投喂估算/);
  await find('category').selectOption('');
  const potionPanel = find('character-potions');
  await potionPanel.evaluate((el) => (el.open = true));
  const tonic = potionPanel.locator('select:not(.character-rarity)');
  assert.deepEqual(await tonic.locator('option').allTextContents(), ['饲首者补剂·未启用', '饲首者补剂·启用']);
  await tonic.selectOption('0');
  assert.equal((await state()).character.brews.bosskeeper, 0);
  await tonic.selectOption('-1');
  assert.equal((await state()).character.brews.bosskeeper, -1);
  await potionPanel.locator('summary').click();
  await find('search').fill('meteoric');
  assert.deepEqual(
    new Set(await rows.locator('td:nth-child(2)').allTextContents()),
    new Set(['采矿', '锻造']),
  );
  const goldSort = page.locator('[data-boss-feed-sort="totalGold"]');
  await goldSort.click();

  await updateMarket();
  await textIs('[data-boss-fuel-item="1005"] .column-highlight', '384.62K');
  assert.equal(await fuelRows.first().getAttribute('data-boss-fuel-item'), '1005');
  assert.deepEqual(await uncommonCoal.locator('td').allTextContents(), ['384.62K', '81']);
  await inStock.press('Space');
  assert.deepEqual(await fuelRows.locator('td:last-child').allTextContents(), ['81', '1,000,000', '7']);
  assert.equal(await fuelRows.last().locator('.column-highlight').textContent(), '—');
  await find('search').fill('meteoric');
  await row('1008:buy').waitFor();
  assert.deepEqual((await rowKeys()).slice(0, 2), ['1008:buy', '1044:craft']);
  assert.match(await coin('8:buy').textContent(), /⚠\s*0/);
  await goldSort.press('Enter');
  assert.deepEqual((await rowKeys()).slice(0, 2), ['1044:craft', '1008:buy']);
  await goldSort.press('Space');
  const preserved = await page.evaluate(async () => {
    const original = document.querySelector('[data-boss-feed-row="1008:buy"]');
    const { setPrice } = await import('/src/shared/prices/price-service.js');
    setPrice(741, 123);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return original.isConnected;
  });
  assert.equal(preserved, true);
  const importedCost = await coin('1008:buy').textContent();
  assert.notEqual(importedCost, '—');
  await openPriceSettings(page, 'boss-feed');
  await page.click('[data-page-prices="boss-feed"] [data-open-global-prices]');
  await page.locator('#price-search').fill('1008');
  await page.locator('#price-search').blur();
  const price = page.locator('[data-price-value="1008"]');
  assert.equal(await price.inputValue(), '');
  await price.fill('900');
  assert.equal(await page.locator('[data-price-lock="1008"]').isChecked(), true);
  await page.keyboard.press('Escape');
  await page.waitForFunction(
    (previous) =>
      document.querySelector('[data-boss-feed-row="1008:buy"] .column-highlight')?.textContent !== previous,
    importedCost,
  );
  const manuallyPriced = await coin('1008:buy').textContent();
  assert.notEqual(manuallyPriced, '—');
  assert.equal(requests, 1);

  const materialSource = find('prices-panel').getByLabel('材料', { exact: true });
  const consumableSource = find('prices-panel').getByLabel('消耗品', { exact: true });
  const missing = find('prices-panel').getByLabel('缺价时', { exact: true });
  assert.equal(await materialSource.inputValue(), 'avg7d');
  assert.deepEqual(
    await materialSource.locator('option').evaluateAll((rows) => rows.map((row) => row.value)),
    ['avg7d', 'sellPrice', 'buyPrice', 'vendorPrice', 'none'],
  );
  await materialSource.selectOption('none');
  await consumableSource.selectOption('sellPrice');
  await missing.selectOption('vendorPrice');
  await page.waitForFunction(
    () => document.querySelector('[data-boss-feed-row="1008:buy"] .column-highlight')?.textContent === '0',
  );
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.getItem('dvi-page-prices-boss-feed')).materials),
    'none',
  );
  await find('prices-title').press('Escape');
  assert.ok(await materialSource.isHidden());
  await bossButton(1).click();
  await find('fire').uncheck();
  await find('search').fill('other boss');
  await bossButton(0).click();
  await find('daily-profit').fill('12.5');
  await find('fire').uncheck();
  await find('charge-craft-time').uncheck();
  await find('skill').selectOption('smithing');
  await find('category').selectOption('bars');
  await find('strategy').selectOption('craft');
  await find('eligible').uncheck();
  assert.equal(await rows.locator('.boss-expand .game-icon').count(), await rows.count());
  await find('search').fill('test reset');
  await find('supply').fill('321');
  await toggle('quality', '2');
  await page.locator('[data-boss-feed-sort="quantity"]').click();
  const beforeReset = await state();
  const pricesBeforeReset = await page.evaluate((key) => localStorage.getItem(key), priceStorageKey);
  await find('feeding-defaults').click();
  assert.equal(await inStock.isChecked(), true);
  assert.equal(await find('daily-profit').inputValue(), '0');
  assert.equal(await find('fire').isChecked(), true);
  assert.equal(await find('charge-craft-time').isChecked(), true);
  beforeReset.dailyProfit = 0;
  beforeReset.bossSettings[beforeReset.bossId].fire = true;
  beforeReset.bossSettings[beforeReset.bossId].chargeCraftTime = true;
  beforeReset.bossSettings[beforeReset.bossId].filters = {
    search: '',
    qualities: ['0', '1'],
    strategy: 'both',
    skill: '',
    category: '',
    minimumSupply: null,
    eligibleOnly: true,
  };
  assert.deepEqual(await state(), beforeReset);
  for (const id of ['search', 'skill', 'category', 'supply']) assert.equal(await find(id).inputValue(), '');
  assert.equal(await find('strategy').inputValue(), 'both');
  assert.equal(await find('eligible').isChecked(), true);
  assert.deepEqual(await pressed('quality'), ['0', '1']);
  await page.locator('th[aria-sort="ascending"] [data-boss-feed-sort="totalGold"]').waitFor();
  assert.equal(await materialSource.inputValue(), 'avg7d');
  assert.equal(await consumableSource.inputValue(), 'avg7d');
  assert.equal(await missing.inputValue(), 'warn');
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.getItem('dvi-page-prices-boss-feed')).materials),
    'avg7d',
  );
  await openPriceSettings(page, 'boss-feed');
  await materialSource.selectOption('none');
  await find('prices-defaults').click();
  assert.equal(await materialSource.inputValue(), 'avg7d');
  assert.deepEqual(await state(), beforeReset);
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), priceStorageKey), pricesBeforeReset);
  await find('prices-title').press('Escape');
  await page.waitForFunction(
    (value) =>
      document.querySelector('[data-boss-feed-row="1008:buy"] .column-highlight')?.textContent === value,
    manuallyPriced,
  );
  await bossButton(1).click();
  assert.equal(await find('fire').isChecked(), false);
  assert.equal(await find('search').inputValue(), 'other boss');
  await find('fire').check();
  await find('search').fill('');
  await bossButton(0).click();

  await find('search').fill('meteoric');
  await toggle('quality', '2');
  await row('2044:buy').waitFor();
  await find('strategy').selectOption('craft');
  await row('2044:buy').waitFor({ state: 'hidden' });
  await row('2044:craft').waitFor();
  await find('strategy').selectOption('buy');
  await row('2044:craft').waitFor({ state: 'hidden' });
  await row('2044:buy').waitFor();
  await find('strategy').selectOption('both');
  await find('supply').fill('20');
  await row('2044:buy').waitFor({ state: 'hidden' });
  await row('2044:craft').waitFor();
  await row('2044:craft').locator('button').click();
  const details = page.locator('[id="boss-feed-detail-2044:craft"]');
  assert.match(await details.innerText(), /42,000/);
  assert.match(await details.innerText(), /收入损失/);
  const costWithoutPotion = await coin('2044:craft').textContent();
  await page.evaluate(async () => {
    const { setPrice } = await import('/src/shared/prices/price-service.js');
    setPrice(1223, 100_000);
  });
  const elixirSelect = potionPanel.getByLabel('矿脉灵药');
  await potionPanel.evaluate((el) => (el.open = true));
  await elixirSelect.selectOption('1');
  const potionCost = details
    .locator('dl > div')
    .filter({ has: page.getByText('其中药水成本', { exact: true }) })
    .locator('dd');
  await potionCost.filter({ hasText: /^[1-9]/ }).waitFor();
  const potionLine = details.getByRole('row').filter({ hasText: '矿脉灵药' });
  assert.match(await potionLine.textContent(), /100\.00K/);
  assert.notEqual(await coin('2044:craft').textContent(), costWithoutPotion);
  await elixirSelect.selectOption('-1');
  await potionCost.filter({ hasText: /^0$/ }).waitFor();
  assert.equal(await coin('2044:craft').textContent(), costWithoutPotion);
  const swift = potionPanel.getByLabel('疾行药剂');
  const swiftPrice = details.getByRole('row').filter({ hasText: '疾行药剂' }).locator('td').nth(1);
  await openPriceSettings(page, 'boss-feed');
  await materialSource.selectOption('sellPrice');
  await find('prices-title').press('Escape');
  await swift.selectOption('0');
  await swiftPrice.filter({ hasText: '5.00K' }).waitFor();
  await openPriceSettings(page, 'boss-feed');
  await consumableSource.selectOption('sellPrice');
  await swiftPrice.filter({ hasText: /⚠\s*0/ }).waitFor();
  const craftGold = coin('2044:craft');
  assert.match(await craftGold.textContent(), /⚠\s*[1-9]/);
  await missing.selectOption('none');
  await swiftPrice.filter({ hasText: /^0$/ }).waitFor();
  assert.equal(await craftGold.textContent(), costWithoutPotion);
  await find('prices-defaults').click();
  await swiftPrice.filter({ hasText: '5.00K' }).waitFor();
  await find('prices-title').press('Escape');
  await swift.selectOption('-1');
  await potionPanel.locator('summary').click();
  await bossButton(1).focus();
  await page.keyboard.press('Enter');
  assert.equal(await selectedBoss(), '1');
  assert.equal(await find('boss-badge').textContent(), '海妖');
  await textIs('#boss-feed-fuel-title', '鱼饵大桶燃料性价比');
  assert.equal(await inStock.isChecked(), true);
  await inStock.uncheck();
  assert.equal(await fuelRows.count(), 10);
  const firstFuel = await fuelRows.first().getAttribute('data-boss-fuel-item');
  await find('fuel-next-page').click();
  assert.equal(await find('fuel-page-label').textContent(), '第 2 / 4 页');
  assert.notEqual(await fuelRows.first().getAttribute('data-boss-fuel-item'), firstFuel);
  await inStock.check();
  assert.equal(await find('fuel-pagination').isVisible(), false);
  assert.ok(await fuelRows.locator('.empty-results').isVisible());
  await inStock.uncheck();
  assert.equal(await find('fuel-page-label').textContent(), '第 1 / 4 页');
  assert.equal(
    await find('character-masteries').getByRole('spinbutton', { name: '制作速度' }).inputValue(),
    '12',
  );
  const cookingSpeed = find('attributes')
    .getByRole('group', { name: '烹饪', exact: true })
    .locator('.stat')
    .filter({ hasText: '制造速度加成' });
  assert.equal(await cookingSpeed.locator('strong').textContent(), '+6.0%');
  assert.equal(await page.evaluate(() => window.bossFeedReads), 1);
  assert.equal(await find('search').inputValue(), '');
  assert.deepEqual(await pressed('quality'), ['0', '1']);
  await bossButton(0).click();
  assert.equal(await find('search').inputValue(), 'meteoric');
  assert.equal(await find('supply').inputValue(), '20');
  assert.deepEqual(await pressed('quality'), ['0', '1', '2']);

  const craftCost = await coin('2044:craft').textContent();
  await updateMarket();
  assert.equal(requests, 2);
  await textIs('[data-boss-fuel-item="1005"] .column-highlight', '500.00K');
  assert.deepEqual(await uncommonCoal.locator('td').allTextContents(), ['500.00K', '91']);
  assert.equal(await fuelRows.count(), 2);
  await page.waitForFunction(
    (previous) =>
      document.querySelector('[data-boss-feed-row="2044:craft"] .column-highlight')?.textContent !== previous,
    craftCost,
  );
  const refreshedCost = await coin('2044:craft').textContent();
  await updateMarket('返回错误');
  assert.equal(requests, 3);
  assert.equal(await coin('2044:craft').textContent(), refreshedCost);
  await find('supply').fill('');
  assert.equal(await coin('1008:buy').textContent(), manuallyPriced);
  await find('supply').fill('20');
  await find('daily-profit').fill('12.5');
  await find('strategy').selectOption('craft');
  await find('skill').selectOption('smithing');
  await find('category').selectOption('bars');
  await bossButton(1).click();
  assert.equal(await find('daily-profit').inputValue(), '12.5');
  assert.equal(await find('strategy').inputValue(), 'both');
  assert.deepEqual(await options('skill'), ['全部技能', '钓鱼', '烹饪']);
  assert.equal(await find('skill').inputValue(), '');
  await bossButton(0).click();
  assert.equal(await find('daily-profit').inputValue(), '12.5');
  assert.equal(await find('strategy').inputValue(), 'craft');
  assert.equal(await find('skill').inputValue(), 'smithing');
  assert.equal(await find('category').inputValue(), 'bars');

  await page.reload();
  await find('comparison').waitFor();
  assert.equal(await inStock.isChecked(), true);
  assert.equal(await find('daily-profit').inputValue(), '12.5');
  assert.equal(await find('strategy').inputValue(), 'craft');
  assert.equal(await find('supply').inputValue(), '20');
  assert.equal(await find('skill').inputValue(), 'smithing');
  assert.equal(await find('category').inputValue(), 'bars');
  assert.equal((await state()).bossSettings[0].filters.minimumSupply, 20);
  await find('import').click();
  await textIs('#boss-feed-import-status', '已导入');
  assert.deepEqual((await state()).character.masteries, { xp: 0, move: 0, gather: 4, craft: 12 });
  assert.equal((await state()).character.worldXp, 0.12);
  assert.equal((await state()).character.id, undefined);
  const auto = page.locator('[data-character-page="boss-feed"]');
  await find('character-panel').locator('.character-settings summary').click();
  await auto.check();
  const miningLevel = find('character-skills').locator('input').first();
  await miningLevel.fill('104');
  await miningLevel.blur();
  const masteries = find('character-masteries');
  await masteries.evaluate((el) => (el.open = true));
  assert.equal(await masteries.locator('input').count(), 4);
  const sharedXp = masteries.locator('input').first();
  assert.equal(await sharedXp.getAttribute('step'), '1');
  await sharedXp.fill('15');
  assert.equal(await masteries.locator('.micro').first().textContent(), '当前加成 +7.5%');
  await sharedXp.blur();
  assert.equal((await state()).character.masteries.xp, 15);
  await bossButton(1).click();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(() =>
    JSON.parse(localStorage.getItem('dvi-boss-feed-v1')).character.measuredSkills.includes('fishing'),
  );
  assert.equal((await state()).character.levels.mining, 104);
  assert.equal((await state()).character.masteries.craft, 12);
  assert.equal((await state()).character.masteries.xp, 15);

  await clickMenu(page, '#craft-nav');
  await page.goBack();
  await find('comparison').waitFor({ state: 'visible' });
  assert.equal(await selectedBoss(), '1');
  await find('character-panel').locator('.character-settings summary').click();
  await find('reset').click();
  assert.equal((await state()).character.levels.fishing, 1);
  assert.equal((await state()).character.levels.mining, 104);
  assert.deepEqual((await state()).character.masteries, { xp: 0, move: 0, gather: 0, craft: 0 });
  assert.equal((await state()).character.capturedAt, null);
  assert.ok(!(await state()).character.measuredSkills.includes('fishing'));
  assert.equal((await state()).bossSettings[0].filters.minimumSupply, 20);
  assert.equal(await selectedBoss(), '1');
  assert.equal(await auto.isChecked(), true);
  assert.equal(await find('import-status').textContent(), '');
  await find('character-panel').locator('.character-settings summary').click();
  await auto.uncheck();
  await page.reload();
  await find('comparison').waitFor();
  assert.equal(await inStock.isChecked(), false);
  assert.equal(await find('character').locator('input').first().inputValue(), '1');
  const fieldsHaveNotes = await find('character')
    .locator('.gear-row input,.gear-row select,.character-field-grid [aria-describedby]')
    .evaluateAll((fields) =>
      fields.every((field) =>
        document.getElementById(field.getAttribute('aria-describedby'))?.textContent.trim(),
      ),
    );
  assert.equal(fieldsHaveNotes, true);
  const perks = find('character-perks');
  assert.equal(await page.locator('#boss-feed-character-panel details.config-detail:not([open])').count(), 0);
  assert.deepEqual(await perks.locator('.micro').allTextContents(), ['背包容量 +0 格', '采集与制造速度 +0%']);
  const perkRows = await perks
    .locator('.number-field')
    .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().top));
  assert.ok(perkRows[1] > perkRows[0]);
  for (const [name, note] of [
    ['大口袋', '背包容量 +2 格'],
    ['快手', '采集与制造速度 +1.0%'],
  ]) {
    const input = perks.getByRole('spinbutton', { name, exact: true });
    await input.fill('2');
    assert.equal(
      await input.evaluate(
        (node) => document.getElementById(node.getAttribute('aria-describedby')).textContent,
      ),
      note,
    );
    await input.fill('0');
  }
  await perks.locator('summary').click();
  const worldXp = find('character-other').getByRole('spinbutton', { name: '世界增益经验 (%)', exact: true });
  assert.equal(await worldXp.getAttribute('aria-describedby'), null);
  await find('character-other').locator('summary').click();
  assert.equal(await selectedBoss(), '1');
  await find('eligible').uncheck();
  for (const width of [1440, 390, 320])
    for (const language of ['zh', 'en']) {
      await page.setViewportSize({ width, height: 950 });
      await selectLanguage(page, language);
      await find('character-title')
        .filter({ hasText: language === 'zh' ? '角色配置' : 'Character build' })
        .waitFor();
      await checkCharacterLayout(language);
      const attributesLabel = language === 'zh' ? '生效属性' : 'Effective stats';
      assert.equal(
        await find('section').getByRole('heading', { name: attributesLabel, exact: true }).count(),
        0,
      );
      assert.equal(
        await find('section').getByRole('group', { name: attributesLabel, exact: true }).count(),
        1,
      );
      assert.equal(
        await find('attributes').evaluate((node) => node.previousElementSibling?.id),
        'boss-feed-picker',
      );
      assert.equal(
        await find('attributes')
          .getByText(language === 'zh' ? '背包格数' : 'Backpack slots', { exact: true })
          .count(),
        0,
      );
      assert.equal(await find('boss-badge').textContent(), language === 'zh' ? '海妖' : 'Kraken');
      assert.equal(
        await find('comparison-title').textContent(),
        language === 'zh' ? '投喂物品性价比' : 'Feeding item value',
      );
      assert.equal(
        await find('fuel-page-label').textContent(),
        language === 'zh' ? '第 1 / 4 页' : 'Page 1 of 4',
      );
      assert.equal(
        await find('fuel-title').textContent(),
        language === 'zh' ? '鱼饵大桶燃料性价比' : 'Chum Barrel Fuel Cost',
      );
      const stockLabel = language === 'zh' ? '只看有货' : 'In stock only';
      assert.ok(await find('fuel-ranking').getByRole('checkbox', { name: stockLabel }).isVisible());
      assert.equal(await find('box-basis').textContent(), language === 'zh' ? '每100箱' : 'Per 100 chests');
      const methodNote = find('method-note');
      assert.equal(
        await methodNote.evaluate((node) => node.previousElementSibling?.id),
        'boss-feed-pagination',
      );
      assert.match(
        await methodNote.textContent(),
        language === 'zh'
          ? /自制只计算一层配方，金币成本包含采购额/
          : /Self-crafting covers one recipe layer\. Coin cost includes purchases/,
      );
      assert.match(await pageLabel.textContent(), language === 'zh' ? /^第 1 \/ \d+ 页$/ : /^Page 1 of \d+$/);
      assert.equal(await next.textContent(), language === 'zh' ? '下一页' : 'Next');
      assert.equal(await first.textContent(), language === 'zh' ? '首页' : 'First');
      assert.equal(await last.textContent(), language === 'zh' ? '末页' : 'Last');
      assert.equal(await next.isVisible(), true);
      assert.deepEqual(
        await options('skill'),
        language === 'zh' ? ['全部技能', '钓鱼', '烹饪'] : ['All skills', 'Fishing', 'Cooking'],
      );
      assert.equal(
        await find('character-panel')
          .locator('.character-import-tools button + .character-settings .character-update-options')
          .count(),
        1,
      );
      const attributes = await find('attributes').evaluate((node) => ({
        groups: [...node.querySelectorAll('.stats')].map((group) => group.querySelectorAll('.stat').length),
        rowTops: [
          ...new Set([...node.querySelectorAll('.stat')].map((card) => card.getBoundingClientRect().top)),
        ],
        scrollWidth: node.scrollWidth - node.clientWidth,
        levels: [...node.querySelectorAll('.stat.primary strong')].map((value) => value.textContent.trim()),
        headingSize: getComputedStyle(document.getElementById('boss-feed-page-title')).fontSize,
        gatheringHeadingSize: getComputedStyle(document.querySelector('#gather-page-title')).fontSize,
        values: [...node.querySelectorAll('.stat strong')].map((value) =>
          parseFloat(getComputedStyle(value).fontSize),
        ),
      }));
      assert.deepEqual(attributes.groups, [4, 4]);
      for (const [skillName, label] of language === 'zh'
        ? [
            ['钓鱼', '采集速度加成'],
            ['烹饪', '制造速度加成'],
          ]
        : [
            ['Fishing', 'Gather speed bonus'],
            ['Cooking', 'Craft speed bonus'],
          ]) {
        const speed = find('attributes')
          .getByRole('group', { name: skillName, exact: true })
          .locator('.stat')
          .filter({ hasText: label });
        assert.equal(await speed.locator('strong').textContent(), '0%');
        const movement = find('attributes')
          .getByRole('group', { name: skillName, exact: true })
          .locator('.stat')
          .filter({ hasText: language === 'zh' ? '移动速度' : 'Movement speed' });
        assert.match(await movement.locator('strong').textContent(), /^\d[\d,]*%$/);
      }
      assert.equal(attributes.rowTops.length, width > 740 ? 2 : 4);
      assert.equal(attributes.scrollWidth, 0);
      const pagination = await pageLabel.evaluate((label) => {
        const nav = label.parentElement;
        const navBounds = nav.getBoundingClientRect();
        const bounds = [...nav.children].map((control) => control.getBoundingClientRect());
        const range = document.createRange();
        range.selectNodeContents(label);
        return {
          lines: range.getClientRects().length,
          buttonWidths: [...nav.querySelectorAll('button')].map(
            (button) => button.getBoundingClientRect().width,
          ),
          centerOffset: (bounds[0].left + bounds.at(-1).right - navBounds.left - navBounds.right) / 2,
          centers: bounds.map((box) => box.top + box.height / 2),
        };
      });
      assert.equal(pagination.lines, 1, JSON.stringify(pagination));
      assert.ok(
        pagination.buttonWidths.every((width) => width <= 80),
        JSON.stringify(pagination),
      );
      assert.ok(Math.abs(pagination.centerOffset) < 1, JSON.stringify(pagination));
      assert.ok(
        Math.max(...pagination.centers) - Math.min(...pagination.centers) < 1,
        JSON.stringify(pagination),
      );
      assert.deepEqual(attributes.levels, ['1', '1']);
      assert.equal(attributes.headingSize, attributes.gatheringHeadingSize);
      assert.ok(attributes.values.every((size) => size >= 22));
      await page.waitForFunction(() =>
        document.querySelector('#boss-feed-content [data-scroll-column$="-information"]'),
      );
      const layout = await find('section').evaluate((section) => {
        const right = section.querySelector('[data-scroll-column$="-information"]');
        const table = section.querySelector('.table-scroll');
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          single: !section.querySelector('[data-scroll-column$="-config"]'),
          scroll: getComputedStyle(right).overflowY,
          tableScroll: table.scrollWidth > table.clientWidth,
        };
      });
      assert.ok(layout.overflow <= 0, JSON.stringify({ width, language, layout }));
      const feedingOptions = await find('eligible').evaluate((input) => {
        const row = input.closest('.boss-filter-row');
        const bounds = row.getBoundingClientRect();
        return [...row.querySelectorAll('input,button')].slice(1).map((control) => {
          const box = (control.closest('label') ?? control).getBoundingClientRect();
          return { id: control.id, left: box.left, top: box.top, fits: box.right <= bounds.right + 1 };
        });
      });
      assert.deepEqual(
        feedingOptions.map((control) => control.id),
        ['eligible', 'fire', 'charge-craft-time', 'daily-profit'].map((id) => 'boss-feed-' + id),
      );
      assert.ok(
        await find('feeding-defaults').evaluate((button) => {
          const heading = button.closest('.result-panel-heading');
          const price = heading.querySelector('#boss-feed-prices-title').getBoundingClientRect();
          const reset = button.getBoundingClientRect();
          const right =
            heading.getBoundingClientRect().right - parseFloat(getComputedStyle(heading).paddingRight);
          return price.right <= reset.left && Math.abs(reset.right - right) < 2;
        }),
      );
      assert.ok(
        feedingOptions.every(({ left, top, fits }, index) => {
          const previous = feedingOptions[index - 1];
          return fits && (!previous || top > previous.top + 8 || left > previous.left);
        }),
        JSON.stringify({ width, language, feedingOptions }),
      );
      assert.equal(layout.single, true);
      assert.equal(layout.scroll === 'auto', width > 740);
      if (width <= 740) assert.equal(layout.tableScroll, true);
      else {
        const firstRow = await find('skill').evaluate((select) =>
          [
            select.previousElementSibling,
            select,
            select.nextElementSibling,
            document.getElementById('boss-feed-quality'),
          ].map((control) => {
            const box = control.getBoundingClientRect();
            return box.top + box.height / 2;
          }),
        );
        assert.ok(
          Math.max(...firstRow) - Math.min(...firstRow) < 2,
          JSON.stringify({ width, language, firstRow }),
        );
        const centers = await find('strategy').evaluate((select) =>
          [select, ...['supply', 'eligible'].map((id) => document.getElementById('boss-feed-' + id))].map(
            (control) => {
              const box = control.getBoundingClientRect();
              return box.top + box.height / 2;
            },
          ),
        );
        assert.ok(
          Math.max(...centers) - Math.min(...centers) < 2,
          JSON.stringify({ width, language, centers }),
        );
      }
      await page.screenshot({ path: `${directory}/${language}-${width}.png` });
      await find('attributes').screenshot({ path: `${directory}/${language}-${width}-attributes.png` });
      await find('comparison')
        .locator('.boss-filters')
        .screenshot({ path: `${directory}/${language}-${width}-filters.png` });
      await find('fuel-ranking')
        .locator('.enemies-heading')
        .screenshot({ path: `${directory}/${language}-${width}-fuel.png` });
    }
  for (const language of ['zh', 'en']) {
    await page.setViewportSize({ width: 740, height: 950 });
    await selectLanguage(page, language);
    await checkCharacterLayout(language);
  }

  async function checkCharacterLayout(language) {
    const skills = find('character-skills');
    assert.equal(await skills.locator('button').count(), 0);
    assert.deepEqual(
      await skills.locator('.character-skill-label').allTextContents(),
      language === 'zh' ? ['钓鱼', '烹饪'] : ['Fishing', 'Cooking'],
    );
    assert.equal(await skills.locator('.character-skill-label.selected').count(), 2);
    assert.equal(await skills.locator('.character-skill-label .game-icon[aria-hidden="true"]').count(), 2);
    assert.equal(
      await skills.evaluate(
        (el) => el.nextElementSibling.getBoundingClientRect().top - el.getBoundingClientRect().bottom,
      ),
      7,
    );
    assert.deepEqual(
      await find('character-tools').locator('.gear-name > span').allTextContents(),
      language === 'zh' ? ['鱼竿', '平底锅'] : ['Fishing rod', 'Pan'],
    );
    assert.deepEqual(
      await find('character-equipment').locator('.gear-name > span').allTextContents(),
      language === 'zh'
        ? ['坐骑', '副手', '头部', '胸部', '护腿', '耳环']
        : ['Mount', 'Off-hand', 'Head', 'Body', 'Legs', 'Earring'],
    );
    assert.deepEqual(
      await find('character-home').locator('.micro').allTextContents(),
      language === 'zh' ? ['采集速度 +0%', '制造速度 +0%'] : ['Gather speed +0%', 'Craft speed +0%'],
    );
    assert.deepEqual(
      await find('character-masteries').locator('label > span').allTextContents(),
      language === 'zh'
        ? ['经验获取', '采集速度', '制作速度', '移动速度']
        : ['XP gain', 'Gather speed', 'Craft speed', 'Move speed'],
    );
    await checkGearLayout(find('character-tools'));
    await checkGearLayout(find('character-equipment'));
    assert.equal(await find('character-equipment').locator('[role=combobox]').count(), 6);
  }
  await bossButton(3).click();
  await find('character-equipment').evaluate((el) => (el.open = true));
  const offHand = find('character-equipment')
    .locator('.gear-name')
    .filter({ has: page.getByText('Off-hand', { exact: true }) });
  await chooseItem(offHand.locator('input'), 726);
  await page.setViewportSize({ width: 390, height: 950 });
  async function showCharacterNotes() {
    const settings = page.locator('.character-build:visible .character-settings');
    const notes = settings.locator('[data-character-notes]');
    if (!(await notes.isChecked())) {
      await settings.locator('summary').click();
      await notes.check();
      await settings.locator('summary').click();
    }
  }
  async function checkGearLayout(equipment) {
    await showCharacterNotes();
    const rows = await equipment.locator('.gear-row').evaluateAll((elements) =>
      elements.map((row) => {
        const bounds = (selector) => row.querySelector(selector).getBoundingClientRect().toJSON();
        return {
          row: row.getBoundingClientRect().toJSON(),
          label: bounds('.gear-name span'),
          item: bounds('.gear-name input'),
          enhance: bounds('.enhance'),
          note: bounds('.gear-stats'),
        };
      }),
    );
    assert.ok(rows.length > 0);
    for (const { row, label, item, enhance, note } of rows) {
      assert.ok(label.right <= item.left && item.right <= enhance.left);
      assert.ok(label.top < item.bottom && label.bottom > item.top && Math.abs(item.top - enhance.top) < 1);
      assert.ok(
        note.top >= Math.max(label.bottom, item.bottom, enhance.bottom) && enhance.right <= row.right + 0.1,
      );
    }
  }
  await checkGearLayout(find('character-equipment'));
  assert.match(await offHand.locator('..').locator('.gear-stats').textContent(), /Farming \+3\.0%/);
  const potions = find('character-potions');
  await potions.evaluate((el) => (el.open = true));
  const elixir = potions.locator('label').filter({ hasText: 'Elixir of the vein' });
  await elixir.locator('select').selectOption('2');
  assert.equal(await elixir.locator('..').locator('.micro').textContent(), 'All XP +16%');
  const gatherMastery = find('character-masteries').getByRole('spinbutton', {
    name: 'Gather speed',
    exact: true,
  });
  await find('character-masteries').evaluate((el) => (el.open = true));
  await gatherMastery.fill('4');
  await gatherMastery.blur();
  const farmingCards = find('attributes')
    .getByRole('group', { name: 'Farming', exact: true })
    .locator('.stat');
  assert.equal(await farmingCards.count(), 5);
  assert.equal(
    await farmingCards.filter({ hasText: 'Gather speed bonus' }).locator('strong').textContent(),
    '+5.1%',
  );
  assert.equal(
    await farmingCards.filter({ hasText: 'Craft speed bonus' }).locator('strong').textContent(),
    '+2.0%',
  );
  assert.equal(
    await farmingCards.evaluateAll(
      (cards) => new Set(cards.map((card) => card.getBoundingClientRect().top)).size,
    ),
    3,
  );
  const home = find('character-home');
  await home.evaluate((el) => (el.open = true));
  await home.locator('input').first().fill('5');
  assert.equal(await home.locator('.micro').first().textContent(), 'Gather speed +5.0%');
  await home.locator('input').first().blur();
  for (const [label, name] of [
    ['Head', 'Blightward hat'],
    ['Body', 'Blightward coat'],
    ['Legs', 'Blightward trousers'],
  ]) {
    const clothing = find('character-equipment')
      .locator('.gear-name')
      .filter({ has: page.getByText(label, { exact: true }) });
    await clothing.locator('input').click();
    await clothing.locator('[data-tier="0"][role=option]').filter({ hasText: name }).click();
    assert.equal(
      await clothing.locator('..').locator('.gear-stats').textContent(),
      'Piece XP +4.0% · Piece feeding contribution +4.0%',
    );
  }
  const bossOutfit = find('character-equipment').locator('.character-outfit-effect');
  assert.equal(await bossOutfit.textContent(), 'Outfit effects · XP +16% · Feeding contribution +16%');
  const block = await bossOutfit.evaluate((element) => {
    const slots = element.previousElementSibling.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const badge = getComputedStyle(document.getElementById('boss-feed-boss-badge'));
    const matchesBadge = ['backgroundColor', 'borderTopColor', 'color'].every(
      (property) => style[property] === badge[property],
    );
    return { matchesBadge, below: box.top >= slots.bottom, fullWidth: box.width === slots.width };
  });
  assert.deepEqual(block, { matchesBadge: true, below: true, fullWidth: true });
  await bossButton(0).click();
  assert.equal(await bossOutfit.isVisible(), false);
  await bossButton(3).click();
  const offHandMods = offHand.locator('..').locator('.gear-mods');
  await chooseItem(offHand.locator('input'), 726, 1);
  assert.match(await offHand.locator('input').getAttribute('title'), /·Uncommon$/);
  await offHandMods.locator('input').fill('2');
  await offHandMods.locator('input').blur();
  assert.equal((await state()).character.equipment.shield, 21726);
  for (const [section, skill, other] of [
    ['gather', 'mining', 'fishing'],
    ['craft', 'smithing', 'cooking'],
  ]) {
    await clickMenu(page, '#' + section + '-nav');
    await page.locator(`[data-${section}-skill="${skill}"]`).click();
    const equipment = page.locator(`#${section}-equipment`);
    await equipment.evaluate((node) => {
      node.open = true;
    });
    await checkGearLayout(equipment);
    for (const [slot, id] of [
      ['helmet', '741'],
      ['body', '742'],
      ['legs', '743'],
    ]) {
      const item = equipment.locator(`[data-${section}-field="gear.${slot}.id"]`);
      await chooseItem(item, id);
      assert.equal(
        await item.locator('xpath=ancestor::div[contains(@class,"gear-row")]/small').textContent(),
        'Piece XP +4.0%',
      );
    }
    const outfit = equipment.locator('.character-outfit-effect');
    assert.equal(
      await outfit.textContent(),
      `Outfit effects · ${section === 'gather' ? 'Mining' : 'Smithing'} XP +16%`,
    );
    await page.locator(`[data-${section}-skill="${other}"]`).click();
    assert.equal(await outfit.isVisible(), false);
    const potionField = page.locator(
      `[data-${section}-field="brews.${section === 'gather' ? 'hunter' : 'elixir'}"]`,
    );
    await page.locator(`#${section}-potions`).evaluate((node) => {
      node.open = true;
    });
    assert.equal(
      await potionField.evaluate((el) => el.offsetHeight),
      page.viewportSize().width <= 480 ? 32 : 28,
    );
    await potionField.selectOption('1');
    assert.match(await potionField.locator('option:checked').textContent(), /·Uncommon$/);
    assert.equal(
      await potionField.locator('xpath=../following-sibling::p[1]').textContent(),
      section === 'gather' ? 'Rarity and rare finds +32%' : 'All XP +13%',
    );
  }
  await clickMenu(page, '#combat-nav');
  const combatEquipment = page.locator('#equipment-settings');
  await combatEquipment.evaluate((node) => {
    node.open = true;
  });
  await checkGearLayout(combatEquipment);
  await page.locator('[data-preset="melee"]').click();
  const combatOutfit = combatEquipment.locator('.character-outfit-effect');
  assert.equal(await combatOutfit.isVisible(), false);
  for (const [slot, id] of [
    ['helmet', '853'],
    ['body', '854'],
    ['legs', '855'],
    ['weapon', '856'],
  ]) {
    await chooseItem(combatEquipment.locator(`[data-path="gear.${slot}.id"]`), id);
    if (slot === 'helmet') assert.equal(await combatOutfit.isVisible(), false);
    if (slot === 'body') assert.equal(await combatOutfit.textContent(), 'Outfit effects · Max hit +5.5%');
  }
  assert.equal(await combatOutfit.textContent(), 'Outfit effects · Max hit +5.5% · Attack speed +3.0%');
  await chooseItem(combatEquipment.locator('[data-path="gear.legs.id"]'), '869');
  assert.equal(await combatOutfit.textContent(), 'Outfit effects · Max hit +5.5% · Attack speed +3.0%');
  await page.locator('#potion-settings').evaluate((node) => {
    node.open = true;
  });
  for (const [kind, tier, description] of [
    ['hunter', '1', 'Rarity and rare finds +32%'],
    ['warrior', '1', 'Accuracy +13 · Max hit +13%'],
    ['elixir', '4', 'All XP +30%'],
    ['abyssal', '2', 'Monster coins +40%'],
    ['swift', '3', 'Movement speed +44%'],
    ['nourish', '1', 'Food healing +33%'],
    ['haste', '2', 'Attack speed +32%'],
  ]) {
    const field = page.locator(`[data-path="brews.${kind}"]`);
    await field.selectOption(tier);
    assert.equal(await field.locator('xpath=../following-sibling::p[1]').textContent(), description);
  }
  await selectLanguage(page, 'zh');
  const warrior = page.locator('[data-path="brews.warrior"]');
  const warriorNote = warrior.locator('xpath=../following-sibling::p[1]');
  assert.equal(await warriorNote.textContent(), '命中 +13 · 最大伤害 +13%');
  await warrior.selectOption('-1');
  assert.equal(await warriorNote.textContent(), '命中 +0 · 最大伤害 +0%');
  for (const [section, selector] of [
    ['combat', '#equipment-settings'],
    ['gather', '#gather-equipment'],
    ['craft', '#craft-equipment'],
    ['boss-feed', '#boss-feed-character-equipment'],
  ]) {
    await clickMenu(page, '#' + section + '-nav');
    const equipment = page.locator(selector);
    await equipment.evaluate((node) => {
      node.open = true;
    });
    await checkGearLayout(equipment);
  }
  async function checkAmuletLuck(equipment, attribute) {
    const field = (part) => equipment.locator(`[${attribute}="gear.amulet.${part}"]`);
    await chooseItem(field('id'), 357, 4);
    await field('plus').fill('20');
    await field('plus').blur();
    const note = await field('id')
      .locator('xpath=ancestor::div[contains(@class,"gear-row")]/small')
      .textContent();
    assert.ok(note.split(' · ').includes('幸运 +990%'), note);
  }
  await clickMenu(page, '#combat-nav');
  await checkAmuletLuck(page.locator('#equipment-settings'), 'data-path');
  await clickMenu(page, '#gather-nav');
  await checkAmuletLuck(page.locator('#gather-equipment'), 'data-gather-field');
  const gearNote = (field) =>
    field.locator('xpath=ancestor::div[contains(@class,"gear-row")]/small').textContent();
  const fieldNote = (field) => field.locator('xpath=../following-sibling::p[1]').textContent();
  const pickaxe = page.locator('[data-gather-field="gear.pickaxe.id"]');
  await chooseItem(pickaxe, 84, 4);
  assert.match(await gearNote(pickaxe), /幸运 \+500%/);
  assert.match(
    await fieldNote(page.locator('[data-gather-field="blessing"]')),
    /经验 \+5\.0% · 品质判定 \+10%/,
  );
  await clickMenu(page, '#craft-nav');
  const hammer = page.locator('[data-craft-field="gear.hammer.id"]');
  await chooseItem(hammer, '699');
  assert.match(await gearNote(hammer), /配方材料免耗概率 1\.0%/);
  assert.match(await fieldNote(page.locator('[data-craft-field="blessing"]')), /经验 \+5\.0%/);
  await clickMenu(page, '#boss-feed-nav');
  assert.match(await find('character-potions').textContent(), /启用时投喂贡献 \+15%/);
  assert.match(await find('character-other').textContent(), /启用时投喂点数 ×1\.10/);
  assert.match(await find('character-other').textContent(), /启用时 经验 \+5\.0%/);
  await clickMenu(page, '#dungeon-nav');
  const dungeonField = (key) => page.locator(`[data-dungeon-field="${key}"]`);
  const dungeonGear = (key) => page.locator(`[data-dungeon-gear="gear.${key}"]`);
  async function checkDungeonFoodLayout() {
    await showCharacterNotes();
    const layout = await page.locator('#dungeon-food').evaluate((food) => {
      const row = food.closest('.character-food-selection');
      const note = row.querySelector('.micro');
      const [r, f, n] = [row, food, note].map((node) => node.getBoundingClientRect());
      return {
        aligned: !row.querySelector('label') && food.hasAttribute('aria-label') && r.width === f.width,
        noteBelow: n.top >= f.bottom && n.left <= f.left && n.right >= f.right,
      };
    });
    assert.deepEqual(layout, { aligned: true, noteBelow: true });
  }
  await page.locator('[data-dungeon-member="0"]').click();
  const fighterEquipment = page.locator('#dungeon-member-0-equipment');
  await checkAmuletLuck(fighterEquipment, 'data-dungeon-gear');
  const fighterOutfit = fighterEquipment.locator('.character-outfit-effect');
  assert.equal(await fighterOutfit.isVisible(), false);
  await page.locator('[data-dungeon-style="melee"]').click();
  await chooseItem(fighterEquipment.locator('[data-dungeon-gear="gear.helmet.id"]'), '853');
  await chooseItem(fighterEquipment.locator('[data-dungeon-gear="gear.body.id"]'), '854');
  assert.equal(await fighterOutfit.textContent(), '套装效果 · 最大伤害 +5.5%');
  await chooseItem(dungeonField('food.id'), 64, 2);
  await checkDungeonFoodLayout();
  await page.setViewportSize({ width: 1440, height: 950 });
  await checkDungeonFoodLayout();
  await page.setViewportSize({ width: 390, height: 950 });
  const fedNote = page.locator('#dungeon-food-fed-note');
  assert.equal(await fedNote.textContent(), '启用时入场伤害 +20%');
  await dungeonField('build.fed').uncheck();
  assert.equal(await fedNote.textContent(), '启用时入场伤害 +20%');
  await dungeonField('build.fed').check();
  assert.equal(await page.locator('#dungeon-food-healing-note').textContent(), '每份恢复 18 点');
  await dungeonField('build.meals').fill('10');
  assert.equal(
    await page.locator('#dungeon-food-healing-note').textContent(),
    '每份基础恢复 18 点 · 按当前配置恢复 22 点',
  );
  await dungeonField('dust').selectOption('drowse');
  assert.match(await fieldNote(dungeonField('dust')), /攻击间隔 \+5(?:\.0)?%/);
  await dungeonField('zonePotion.1').selectOption('1');
  assert.match(await dungeonField('zonePotion.1').locator('option:checked').textContent(), /·启用$/);
  assert.match(await fieldNote(dungeonField('zonePotion.1')), /恢复 10% 最大生命值/);
  assert.match(await fieldNote(dungeonField('zonePotion.2')), /命中倍率 ×1\.1/);
  assert.match(await fieldNote(dungeonField('zonePotion.3')), /基础减伤 10%/);
  await page.locator('[data-dungeon-member="1"]').click();
  await page.locator('[data-dungeon-style="magic"]').click();
  assert.equal(await dungeonField('role').inputValue(), 'back');
  assert.equal(await dungeonField('role').locator('xpath=../following-sibling::*[1][self::p]').count(), 0);
  assert.match(await gearNote(dungeonGear('weapon.id')), /基础攻击间隔/);
  await chooseItem(dungeonGear('earring.id'), '982');
  assert.match(await gearNote(dungeonGear('earring.id')), /地牢闪避 \+/);
  await dungeonField('supply.1').selectOption('4');
  assert.match(await fieldNote(dungeonField('supply.1')), /处决.*低于 42%/);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    const supplies = await dungeonField('supply.1').evaluate((control) => {
      const cell = control.closest('label').parentElement;
      const [signature, dust, ward, balm, tonic] = Array.from(cell.parentElement.children, (node) =>
        node.getBoundingClientRect(),
      );
      const grid = cell.parentElement.getBoundingClientRect();
      return {
        fullRow: signature.width === grid.width && signature.bottom <= dust.top,
        singleColumn: [dust, ward, balm, tonic].every(
          (item, index, items) =>
            item.width === grid.width && (!index || item.top >= items[index - 1].bottom),
        ),
      };
    });
    assert.deepEqual(supplies, { fullRow: true, singleColumn: true }, `Dungeon supplies at ${width}px`);
  }
  await page.setViewportSize({ width: 390, height: 950 });
  await page.locator('[data-dungeon-member="0"]').click();
  await page.locator('[data-dungeon-field="role"]').selectOption('back');
  assert.equal(await fighterOutfit.textContent(), '套装效果 · 最大伤害 +5.5%');
  await page.locator('[data-dungeon-member="4"]').click();
  await chooseItem(dungeonField('food.id'), 64, 2);
  await checkDungeonFoodLayout();
  assert.match(await page.locator('#dungeon-food-healing-note').textContent(), /每份基础恢复 18 HP/);
  const campEquipment = page.locator('#dungeon-member-4-equipment');
  await checkAmuletLuck(campEquipment, 'data-dungeon-gear');
  const campOutfit = campEquipment.locator('.character-outfit-effect');
  await page.locator('[data-dungeon-field="path"]').selectOption('smith');
  await chooseItem(page.locator('#dungeon-member-4-tools [data-dungeon-gear="gear.pickaxe.id"]'), 84, 4);
  assert.match(await gearNote(dungeonGear('pickaxe.id')), /幸运 \+500%/);
  await chooseItem(dungeonGear('shield.id'), '720');
  assert.match(await gearNote(dungeonGear('shield.id')), /采矿速度 \+/);
  await chooseItem(dungeonGear('earring.id'), '984');
  assert.match(await gearNote(dungeonGear('earring.id')), /后勤增益强度 \+/);
  assert.match(await fieldNote(dungeonField('build.blessing')), /品质判定 \+10%/);
  assert.match(await page.locator('#dungeon-bonus-perks-quick').textContent(), /采集与制造速度/);
  await chooseItem(campEquipment.locator('[data-dungeon-gear="gear.helmet.id"]'), '741');
  assert.equal(await campOutfit.textContent(), '套装效果 · 采矿经验 +4.0% · 锻造经验 +4.0%');
  await page.locator('[data-dungeon-field="path"]').selectOption('carpenter');
  assert.equal(await campOutfit.isVisible(), false);
  await selectLanguage(page, 'en');
  await checkDungeonFoodLayout();
  assert.match(await dungeonField('food.id').getAttribute('aria-label'), /·Rare$/);
  assert.deepEqual(errors, []);
  console.log(
    'PASS boss feeding browser: shared market, filters, character import, responsive attributes and work configuration effects',
  );
} finally {
  server.kill();
  await browser?.close();
}
