import { openPriceSettings } from '../helpers/simulation-settings.mjs';
import { selectLanguage } from '../helpers/sidebar.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { browserPath } from '../../scripts/release-common.mjs';
import { levelXp, maxLevel } from '../../src/upstream.js';
import { craftingDefaults, craftingJobs, craftingMaterials } from '../../src/shared/work/crafting-model.js';
import { translatedItemName } from '../../src/core/i18n.js';
import { compactNumber } from '../../src/utils/number-format.js';
import { priceDefaults } from '../../src/shared/prices/item-prices.js';
const directory = path.resolve(process.argv[2] ?? '.test-artifacts/crafting-table');
await fs.mkdir(directory, { recursive: true });
let base = process.argv[3],
  server,
  browser,
  page;
const results = { cases: [], errors: [] };
try {
  if (!base) {
    const socket = net.createServer();
    socket.listen(0, '127.0.0.1');
    await once(socket, 'listening');
    const port = socket.address().port;
    await new Promise((r) => socket.close(r));
    server = spawn(process.execPath, ['scripts/serve.mjs'], {
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await once(server.stdout, 'data');
    base = `http://127.0.0.1:${port}`;
  }
  browser = await chromium.launch({ headless: true, executablePath: await browserPath() });
  const prices = priceDefaults();
  prices.preferences.autoImport = false;
  prices.quotes[1225] = { avg7d: { value: 5000, capturedAt: Date.now() } };
  const build = craftingDefaults();
  build.simulationHours = 1;
  build.brews.swift = 1;
  build.hotSetting = 'off';
  build.levels.cooking = 20;
  build.workXp.cooking = levelXp(20) + 5;
  build.levels.crafting = 110;
  build.levels.smithing = 110;
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(
    ({ build, prices }) => {
      if (!localStorage.getItem('trim-initialized')) {
        localStorage.setItem('trim-initialized', '1');
        localStorage.setItem('dvi-crafting-config-v1', JSON.stringify({ version: 1, build }));
        localStorage.setItem('dvi-item-prices-v1', JSON.stringify(prices));
      }
      window.runs = [];
      const Original = Worker;
      window.Worker = class extends Original {
        constructor(url, options) {
          super(url, options);
          if (String(url).includes('crafting-worker')) {
            this.run = { results: [] };
            window.runs.push(this.run);
            window.craftWorker = this;
            this.addEventListener('message', ({ data }) => {
              if (data.result) this.run.results.push(data.result);
              if (data.done) this.run.done = true;
            });
          }
        }
        postMessage(data, ...rest) {
          if (this.run) {
            this.run.input = data;
            if (window.holdCraft) return;
          }
          return super.postMessage(data, ...rest);
        }
      };
      document.addEventListener('dvi-character-request', (event) => {
        const r = JSON.parse(event.detail);
        document.dispatchEvent(
          new CustomEvent('dvi-character-response', {
            detail: JSON.stringify({ source: 'dvi-character-script', id: r.id, version: '2.4', ready: true }),
          }),
        );
      });
    },
    { build, prices },
  );
  page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => results.errors.push(e.message));
  const ready = () =>
    page.waitForFunction(() => document.querySelector('.craft-progress')?.classList.contains('is-idle'));
  const row = (key) =>
    page.locator('.craft-table tbody tr').filter({ has: page.locator(`[id="craft-${key}-recipe"]`) });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('dvi-crafting-config-v1')));
  await page.goto(base + '/craft');
  await ready();
  assert.equal((await saved()).build.simulationHours, 1);
  assert.equal(
    await page
      .locator(
        '#craft-orders-panel,#craft-filled,#craft-refresh-inventory,[data-craft-count],[data-character-update="inventory"]',
      )
      .count(),
    0,
  );
  assert.equal(await page.locator('.craft-table th').count(), 9);
  assert.equal(
    await page
      .locator('.craft-table tbody tr')
      .evaluateAll((rows) => rows.every((r) => r.cells.length === 9)),
    true,
  );
  const run = await page.evaluate(() => window.runs[0]);
  const result = run.results.find((r) => r.key === '61:0');
  assert.ok(result);
  assert.equal(
    await row('61:0').locator('td').nth(1).locator('summary').innerText(),
    compactNumber(result.xp * 24) ?? (result.xp * 24).toLocaleString('zh-CN', { maximumFractionDigits: 2 }),
  );
  assert.equal(
    await row('61:0').locator('td').nth(3).locator('summary').innerText(),
    ((result.extraTicks / result.elapsedTicks) * 100).toLocaleString('zh-CN', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }) + '%',
  );
  results.cases.push(
    'published build loads; no removed controls; nine columns; real Worker daily XP and extra time',
  );
  assert.equal(await page.locator('.craft-table th').last().innerText(), '操作');
  assert.ok((await page.locator('.craft-table [data-work-upgrade]:disabled').count()) > 0);
  const upgradeButton = row('61:0').locator('[data-work-upgrade]');
  await upgradeButton.click();
  const upgrade = page.getByRole('dialog', { name: '升级计算' });
  const currentLevel = upgrade.locator('[data-upgrade-current-level]'),
    currentXp = upgrade.locator('[data-upgrade-current-xp]');
  const targetLevel = upgrade.locator('[data-upgrade-target-level]'),
    upgradeCount = upgrade.locator('[data-upgrade-value="count"]');
  assert.equal(await currentLevel.inputValue(), '20');
  assert.equal(await currentXp.inputValue(), String(levelXp(20) + 5));
  assert.equal(await targetLevel.inputValue(), '25');
  const actions = Math.ceil(((levelXp(25) - levelXp(20) - 5) * result.completed) / result.xp);
  assert.equal(await upgradeCount.innerText(), actions.toLocaleString('zh-CN'));
  assert.equal(
    await upgrade.locator('[data-upgrade-value="cost"]').innerText(),
    ((5000 / result.completed) * actions).toLocaleString('zh-CN', { maximumFractionDigits: 2 }),
  );
  assert.equal(await targetLevel.getAttribute('type'), 'number');
  const materials = upgrade.locator('[data-upgrade-materials]');
  assert.deepEqual(await materials.locator('dt').allTextContents(), [
    `${translatedItemName(20, 'zh')} · 普通`,
    `${translatedItemName(1225, 'zh')} · 罕见`,
  ]);
  assert.deepEqual(await materials.locator('dd').allTextContents(), [
    actions.toLocaleString('zh-CN'),
    Math.ceil(actions / result.completed).toLocaleString('zh-CN'),
  ]);
  assert.doesNotMatch(await upgrade.innerText(), /按本轮模拟平均值估算，耗时包含移动、回仓等开销/);
  const targetXp = upgrade.locator('[data-upgrade-target-xp]');
  for (const invalid of ['', '20', '21.5', String(maxLevel + 1)]) {
    await targetLevel.fill(invalid);
    assert.equal(await targetLevel.getAttribute('aria-invalid'), 'true');
    assert.equal(await targetXp.inputValue(), '');
    assert.equal(await upgradeCount.innerText(), '—');
    assert.equal(await materials.innerText(), '—');
  }
  await targetLevel.fill('21');
  assert.equal(await targetLevel.getAttribute('aria-invalid'), 'false');
  assert.equal(await targetXp.inputValue(), levelXp(21).toLocaleString('zh-CN'));
  await targetLevel.press('ArrowUp');
  assert.equal(await targetLevel.inputValue(), '22');
  assert.equal(await targetXp.inputValue(), levelXp(22).toLocaleString('zh-CN'));
  assert.equal(await materials.locator('dd').first().innerText(), await upgradeCount.innerText());
  await currentXp.fill('0');
  assert.equal(await currentXp.getAttribute('aria-invalid'), 'true');
  assert.equal(await upgradeCount.innerText(), '—');
  await currentLevel.fill(String(maxLevel));
  assert.equal(await currentXp.inputValue(), String(levelXp(maxLevel)));
  assert.equal(await targetLevel.inputValue(), String(maxLevel));
  assert.equal(await upgradeCount.innerText(), '0');
  assert.equal(await materials.innerText(), '无需材料');
  await upgrade.getByRole('button', { name: '关闭' }).click();
  await upgrade.waitFor({ state: 'hidden' });
  assert.equal((await saved()).build.workXp.cooking, levelXp(20) + 5);
  results.cases.push(
    'upgrade calculator fills saved XP, defaults to the next multiple of five, validates target and XP, updates material quantities, and handles max level',
  );
  await row('61:0').locator('td').nth(3).locator('summary').click();
  await row('61:0').locator('td').nth(4).locator('summary').click();
  const profit = page.locator('[id="craft-61:0-profit"]');
  await profit.locator('summary').press('Enter');
  assert.match(await profit.locator('summary').innerText(), /-120\.00K/);
  await page.locator('[data-craft-sort="xp"]').click();
  assert.equal(await page.locator('[id="craft-61:0-timing"]').getAttribute('open'), '');
  for (const width of [1440, 390, 320])
    for (const language of ['zh', 'en']) {
      await page.setViewportSize({ width, height: 1000 });
      await selectLanguage(page, language);
      await ready();
      assert.equal(await page.locator('.craft-table th').count(), 9);
      assert.match(await profit.locator('.result-item').innerText(), /5\.00K\s*× 24 = 120\.00K$/);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.ok(
        await page.locator('.craft-toolbar').evaluate((toolbar) => {
          const [group, rarity, search] = toolbar.children;
          const precedes = (a, b) => a.bottom <= b.top || a.right <= b.left;
          return (
            group.id === 'craft-group' &&
            rarity.matches('.craft-rarity-filters') &&
            search.querySelector('#craft-search') &&
            precedes(group.getBoundingClientRect(), rarity.getBoundingClientRect()) &&
            precedes(rarity.getBoundingClientRect(), search.getBoundingClientRect())
          );
        }),
      );
      await page.locator('#craft-group').press('Tab');
      assert.equal(await page.locator(':focus').getAttribute('data-craft-rarity'), '0');
      await page.locator('[data-craft-rarity="4"]').press('Tab');
      assert.equal(await page.locator(':focus').getAttribute('id'), 'craft-search');
      assert.match(
        await page.locator('[id="craft-61:0-completed"]').innerText(),
        language === 'zh' ? /每刻完成概率/ : /Completion chance per tick/,
      );
      assert.doesNotMatch(
        await page.locator('[id="craft-61:0-timing"]').innerText(),
        /随机种子|Random seed|坐标/,
      );
      await upgradeButton.click();
      const localizedUpgrade = page.getByRole('dialog', {
        name: language === 'zh' ? '升级计算' : 'Level-up calculator',
      });
      assert.equal(
        await localizedUpgrade.locator('[data-upgrade-current-xp]').inputValue(),
        String(levelXp(20) + 5),
      );
      assert.ok(
        await localizedUpgrade.evaluate((el) => {
          const card = (key) =>
            el.querySelector(`[data-upgrade-value="${key}"]`).parentElement.getBoundingClientRect();
          const sameRow = (prefix) => {
            const [time, cost, profit] = ['time', 'cost', 'profit'].map((key) => card(prefix + key));
            return (
              time.top === cost.top &&
              cost.top === profit.top &&
              time.right < cost.left &&
              cost.right < profit.left
            );
          };
          return (
            el.scrollWidth <= el.clientWidth &&
            el.getBoundingClientRect().width < innerWidth &&
            sameRow('unit-') &&
            sameRow('') &&
            card('count').bottom < card('time').top
          );
        }),
      );
      await page.keyboard.press('Escape');
      await localizedUpgrade.waitFor({ state: 'hidden' });
      await page.locator('.craft-recipe-heading').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(directory, `${language}-${width}.png`) });
    }
  results.cases.push(
    'Chinese/English desktop, 390px and 320px layout, category/rarity/search order, tab order, sort, retained work details, and calculator layout',
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await selectLanguage(page, 'zh');
  const cost = row('61:0').locator('td').nth(5).locator('details');
  await cost.locator('summary').click();
  const count = await page.evaluate(() => window.runs.length);
  await openPriceSettings(page, 'craft');
  await page.locator('#craft-section [data-open-global-prices]').click();
  const priceSearch = page.locator('#price-search');
  await priceSearch.fill('Shrimp');
  await priceSearch.blur();
  const globalPrice = page.locator('[data-price-value="20"]');
  await globalPrice.fill('1250');
  await globalPrice.blur();
  await page.keyboard.press('Escape');
  assert.match(await cost.locator('.result-item').innerText(), /1\.25K/);
  const materialSource = page.locator('[data-page-prices="craft"] [data-page-price="materials"]');
  await materialSource.selectOption('none');
  assert.doesNotMatch(await cost.locator('.result-item').innerText(), /1\.25K/);
  await materialSource.selectOption('avg7d');
  const consumableSource = page.locator('[data-page-prices="craft"] [data-page-price="consumables"]');
  await consumableSource.selectOption('none');
  assert.equal(await profit.getAttribute('open'), '');
  const materialOnly = compactNumber(-1250 * result.completed * 24);
  assert.ok((await profit.locator('summary').innerText()).endsWith(materialOnly));
  assert.match(await cost.locator('.result-item').innerText(), /1\.25K/);
  assert.equal(await cost.getAttribute('open'), '');
  assert.equal(await page.evaluate(() => window.runs.length), count);
  await page.locator('[data-craft-field="brews.swift"]').selectOption('-1');
  await page.locator('[data-craft-skill="crafting"]').click();
  await page.selectOption('#craft-group', 'Fireworks');
  await ready();
  const fireworksJob = craftingJobs.find((job) => job.id === 420);
  await row('420:0').locator('[data-work-upgrade]').click();
  const fireworks = page.getByRole('dialog', { name: '升级计算' });
  const fireworksCount = Number(
    (await fireworks.locator('[data-upgrade-value="count"]').innerText()).replaceAll(',', ''),
  );
  const fireworksMaterials = fireworks.locator('[data-upgrade-materials]');
  assert.ok(fireworksCount > 0);
  const required = Object.entries(craftingMaterials(fireworksJob, 0, fireworksCount));
  assert.deepEqual(
    await fireworksMaterials.locator('dt').allTextContents(),
    required.map(([id]) => `${translatedItemName(Number(id), 'zh')} · 普通`),
  );
  assert.deepEqual(
    await fireworksMaterials.locator('dd').allTextContents(),
    required.map(([, qty]) => qty.toLocaleString('zh-CN')),
  );
  await page.keyboard.press('Escape');
  await fireworks.waitFor({ state: 'hidden' });
  const powder = page.locator('.craft-table .result-item').filter({ hasText: '烟花火药' }).first();
  await powder.locator('xpath=ancestor::details').evaluate((e) => (e.open = true));
  assert.equal(await powder.locator('[aria-label="缺价"]').count(), 1);
  await openPriceSettings(page, 'craft');
  const missing = page.locator('[data-page-prices="craft"] [data-page-price="missing"]');
  const powderRuns = await page.evaluate(() => window.runs.length);
  for (const mode of ['vendorPrice', 'none']) {
    await missing.selectOption(mode);
    assert.equal(await powder.locator('[aria-label="缺价"]').count(), 0);
  }
  await missing.selectOption('warn');
  assert.equal(await powder.locator('[aria-label="缺价"]').count(), 1);
  assert.equal(await page.evaluate(() => window.runs.length), powderRuns);
  await page.evaluate(async () => {
    const { setPrice } = await import('/src/shared/prices/price-service.js');
    setPrice(700, 50);
  });
  await page.reload();
  await page.selectOption('#craft-group', 'Fireworks');
  await ready();
  await powder.locator('xpath=ancestor::details').evaluate((e) => (e.open = true));
  assert.match(await powder.locator('span').first().innerText(), / 50$/);
  assert.equal(await powder.locator('[aria-label="缺价"]').count(), 0);
  assert.equal(await page.locator('.craft-table tbody input').count(), 0);
  results.cases.push(
    'read-only material prices, global price changes without new simulation, and multi-material recipe totals and existing powder prices survive reload',
  );
  // Delayed Worker repaint must preserve the focused search control.
  const previousRuns = await page.evaluate(() => {
    window.holdCraft = true;
    return window.runs.length;
  });
  await page.locator('#craft-rerun').click();
  await page.waitForFunction((n) => window.runs.length > n && window.runs.at(-1)?.input, previousRuns);
  await page.locator('#craft-search').focus();
  await page.evaluate(() => {
    window.focusedSearch = document.activeElement;
    window.craftWorker.onmessage({ data: { progress: { completed: 1, total: 5 } } });
  });
  await page.waitForFunction(() => document.querySelector('.craft-progress').textContent.includes('1/5'));
  assert.ok(await page.evaluate(() => document.activeElement === window.focusedSearch));
  await page.evaluate(() => {
    const w = window.craftWorker;
    for (const p of w.run.input.recipes)
      w.onmessage({ data: { jobError: { key: p.key, message: 'invalidRoute' } } });
    w.onmessage({ data: { done: true } });
  });
  await ready();
  assert.match(await page.locator('.craft-table tbody').innerText(), /无法建立制造路线/);
  assert.equal(
    await page
      .locator('.craft-table tbody tr')
      .evaluateAll((rows) => rows.every((r) => r.cells.length === 9)),
    true,
  );
  results.cases.push('pending and failed nine-column rows; progress preserves exact focused search node');
  await page.locator('#craft-search').fill('no-such-item');
  assert.equal(await page.locator('.empty-results').getAttribute('colspan'), '9');
  await page.evaluate(() => (window.holdCraft = false));
  await page.locator('#craft-character-panel .character-settings summary').click();
  await page.locator('#craft-reset').click();
  await ready();
  assert.deepEqual((await saved()).build, {
    ...craftingDefaults(),
    simulationHours: build.simulationHours,
    hotSetting: build.hotSetting,
  });
  await context.close();
  const bad = await browser.newContext();
  await bad.addInitScript(() => localStorage.setItem('dvi-crafting-config-v1', 'broken'));
  const badPage = await bad.newPage();
  await badPage.goto(base + '/craft');
  assert.equal(await badPage.locator('#craft-reset-storage').count(), 1);
  assert.equal(await badPage.evaluate(() => localStorage.getItem('dvi-crafting-config-v1')), 'broken');
  badPage.once('dialog', (d) => d.accept());
  await badPage.locator('#craft-reset-storage').click();
  assert.equal(await badPage.locator('#craft-reset-storage').count(), 0);
  await bad.close();
  results.cases.push(
    'empty results, configuration reset, corrupted storage protection and explicit storage reset',
  );
  assert.deepEqual(results.errors, []);
} catch (error) {
  results.errors.push(error.stack ?? String(error));
  if (page) await page.screenshot({ path: path.join(directory, 'failure.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server?.kill();
  await fs.writeFile(path.join(directory, 'results.json'), JSON.stringify(results, null, 2) + '\n');
}
console.log(JSON.stringify(results, null, 2));
