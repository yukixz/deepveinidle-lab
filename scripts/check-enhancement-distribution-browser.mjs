import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { browserPath } from './release-common.mjs';
import {
  calculateEnhancement,
  enhancementDefaults,
  enhancementStorageKey,
} from '../src/shared/enhancement/enhancement.js';
import * as game from '../src/upstream.js';
const directory = path.resolve(process.argv[2] ?? '.test-artifacts/enhancement-distribution');
const base = process.argv[3] ?? 'http://127.0.0.1:4173';
await fs.mkdir(directory, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: await browserPath() });
const errors = [],
  checks = [];
const settings = {
  ...enhancementDefaults(),
  itemId: 110,
  tier: 3,
  target: 7,
  protect: true,
  protectFrom: 2,
  useCore: true,
  coreFrom: 20,
  shardPrice: 100,
  scrollPrice: 200000,
  basePrice: 0,
  basePriceItem: game.encode(game.withRarity(110, 3), 0),
  priceModes: { shardPrice: 'manual', scrollPrice: 'manual', basePrice: 'manual' },
};
const costs = [calculateEnhancement(settings).pricedGold, 940300, 1195500, 1623100],
  q95 = costs.at(-1);
const money = (value) => Math.ceil(value).toLocaleString('en', { maximumFractionDigits: 0 });
const waitForAmount = (page, selector, expected) =>
  page.waitForFunction(
    ({ selector, expected }) => document.querySelector(selector)?.textContent === expected,
    { selector, expected: money(expected) },
  );
const waitForFee = (page, expected) => waitForAmount(page, '#enhance-fee-q95 strong', expected);
try {
  for (const width of [1280, 390])
    for (const language of ['zh', 'en']) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      await context.addInitScript(
        ({ settings, key, language }) => {
          if (localStorage.getItem(key) === null) {
            const old = { ...settings };
            delete old.profitRate;
            delete old.taxRate;
            localStorage.setItem(key, JSON.stringify(old));
          }
          localStorage.setItem('dvi-simulator-v1', JSON.stringify({ language }));
        },
        { settings, key: enhancementStorageKey, language },
      );
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(base + '/enhance');
      await page.waitForFunction(() =>
        /^[0-9,]+$/.test(document.querySelector('#enhance-fee-q95 strong')?.textContent ?? ''),
      );
      assert.deepEqual((await page.locator('.enhance-inputs strong').allTextContents()).slice(-2), [
        '+2',
        '+20',
      ]);
      const itemSearch = page.locator('#enhance-item-search');
      await itemSearch.focus();
      const options = page.locator('#enhance-item-search-list [role="option"]');
      assert.ok((await options.count()) > 0);
      assert.equal(await options.locator('.game-icon[aria-hidden="true"]').count(), await options.count());
      await itemSearch.press('Escape');
      const tax = page.locator('[data-enhance-field="taxRate"]');
      assert.equal(await tax.inputValue(), '3');
      assert.equal(await page.locator('[data-enhance-field="profitRate"]').inputValue(), '10');
      assert.equal(
        await page.locator('#enhance-price-settings h3').textContent(),
        language === 'zh' ? '价格与收费设置' : 'Prices and fees',
      );
      assert.equal(await page.locator('#enhance-fee-q95 strong').textContent(), money(q95 / 0.87));
      await tax.fill('4.5');
      await page.reload();
      assert.equal(await tax.inputValue(), '4.5');
      await page.locator('#enhance-character-panel .character-settings summary').click();
      await page.locator('#enhance-reset').click();
      assert.equal(await tax.inputValue(), '4.5');
      await tax.fill('90');
      assert.match(await page.locator('#enhance-results [role="alert"]').textContent(), /之和|add up/);
      await tax.fill('');
      assert.match(
        await page.locator('#enhance-results [role="alert"]').textContent(),
        /市场税率|Market tax rate/,
      );
      await tax.fill('0');
      await page.locator('[data-enhance-field="profitRate"]').fill('3');
      await waitForFee(page, q95 / 0.97);
      assert.deepEqual(
        await page.locator('.enhance-inputs .stat span').allTextContents(),
        language === 'zh'
          ? ['金币', '虚空碎片', '保护卷轴', '强化精华', '巨像核心', '保护卷轴起始等级', '巨像核心起始等级']
          : [
              'Coins',
              'Voidshard',
              'Protection scrolls',
              'Enhance essence',
              'Colossus cores',
              'Protection scroll starting level',
              'Colossus core starting level',
            ],
      );
      assert.deepEqual(
        await page.locator('#enhance-results h2, #enhance-results h3').allTextContents(),
        language === 'zh'
          ? ['平均强化投入', '收费测算', '逐级成功率与单次费用']
          : ['Average enhancement inputs', 'Fee estimates', 'Step chances and per-attempt costs'],
      );
      const inputLayout = await page.locator('.enhance-inputs').evaluate((el) => ({
        gap: parseFloat(getComputedStyle(el).columnGap),
        cards: [...el.children].map((card) => {
          const r = card.getBoundingClientRect();
          return { top: r.top, width: r.width };
        }),
      }));
      assert.equal(new Set(inputLayout.cards.map((c) => Math.round(c.top))).size, width >= 1200 ? 1 : 4);
      assert.ok(Math.abs(inputLayout.cards[0].width - 2 * inputLayout.cards[1].width - inputLayout.gap) < 1);
      assert.equal(await page.locator('.enhance-fees .stat').count(), 8);
      for (const value of await page.locator('.enhance-fees strong').allTextContents())
        assert.match(value, /^[0-9,]+$/);
      assert.equal(await page.locator('#enhance-q99, #enhance-fee-q99').count(), 0);
      assert.equal(await page.locator('.enhance-costs').count(), 0);
      const profitPrefix = language === 'zh' ? '税后利润：' : 'Profit after tax: ';
      const fees = (basePrice) => costs.map((cost) => money((cost + basePrice) / 0.97));
      const profits = (basePrice) =>
        costs.map((cost) => profitPrefix + money(((cost + basePrice) / 0.97) * 0.03));
      const expectedProfits = profits(0);
      assert.deepEqual(
        await page.locator('.enhance-fees').nth(1).locator('small').allTextContents(),
        expectedProfits,
      );
      assert.deepEqual(
        await page.locator('.enhance-fees').first().locator('strong').allTextContents(),
        costs.map(money),
      );
      assert.equal(
        await page
          .getByRole('heading', {
            name: language === 'zh' ? '平均强化投入' : 'Average enhancement inputs',
            exact: true,
          })
          .count(),
        1,
      );
      assert.equal(
        await page
          .getByRole('heading', { name: language === 'zh' ? '收费测算' : 'Fee estimates', exact: true })
          .count(),
        1,
      );
      assert.ok(
        !/固定强化技能等级估算|Fixed enhancing level estimate/.test(
          await page.locator('#enhance-results').textContent(),
        ),
      );
      assert.ok(await page.locator('#enhance-q95 small').textContent());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: path.join(directory, `${language}-${width}.png`), fullPage: true });
      await page.locator('#enhance-q95').scrollIntoViewIfNeeded();
      await page.screenshot({
        path: path.join(directory, `${language}-${width}-results.png`),
        fullPage: true,
      });
      const profit = page.locator('[data-enhance-field="profitRate"]');
      assert.equal(await profit.inputValue(), '3');
      const baseBox = await tax.boundingBox(),
        profitBox = await profit.boundingBox();
      assert.ok(Math.abs(baseBox.y - profitBox.y) < 1, 'tax and margin share a row');
      const rawCosts = await page.locator('.enhance-fees').first().locator('strong').allTextContents();
      await profit.fill('0');
      await waitForFee(page, q95);
      assert.deepEqual(
        await page.locator('.enhance-fees').nth(1).locator('small').allTextContents(),
        Array(4).fill(profitPrefix + '0'),
      );
      await profit.fill('12.5');
      await waitForFee(page, q95 / 0.875);
      await page.reload();
      await waitForFee(page, q95 / 0.875);
      assert.equal(await profit.inputValue(), '12.5');
      await page.locator('#enhance-character-panel .character-settings summary').click();
      await page.locator('#enhance-reset').click();
      assert.equal(await profit.inputValue(), '12.5');
      await profit.fill('100');
      assert.match(
        await page.locator('#enhance-results [role="alert"]').textContent(),
        /利润率|profit margin/,
      );
      await profit.fill('3');
      await waitForFee(page, q95 / 0.97);
      await page.locator('[data-enhance-field="basePrice"]').fill('100');
      await waitForFee(page, (q95 + 100) / 0.97);
      // Rapid edits must leave the final price reflected in all quantiles.
      await page.locator('[data-enhance-field="basePrice"]').fill('200');
      await page.locator('[data-enhance-field="basePrice"]').fill('300');
      await waitForFee(page, (q95 + 300) / 0.97);
      assert.deepEqual(
        await page.locator('.enhance-fees').first().locator('strong').allTextContents(),
        rawCosts,
      );
      assert.deepEqual(
        await page.locator('.enhance-fees').nth(1).locator('strong').allTextContents(),
        fees(300),
      );
      assert.deepEqual(
        await page.locator('.enhance-fees').nth(1).locator('small').allTextContents(),
        profits(300),
      );
      await page.locator('[data-enhance-field="basePrice"]').fill('1000000000000.1');
      await waitForFee(page, (q95 + 1000000000000.1) / 0.97);
      assert.deepEqual(
        await page.locator('.enhance-fees').nth(1).locator('strong').allTextContents(),
        fees(1000000000000.1),
      );
      assert.deepEqual(
        await page.locator('.enhance-fees').nth(1).locator('small').allTextContents(),
        profits(1000000000000.1),
      );
      await page.locator('[data-enhance-field="basePrice"]').fill('');
      await page.waitForFunction(() =>
        /未完整定价|Incomplete pricing/.test(document.querySelector('#enhance-fee-q95 strong')?.textContent),
      );
      await waitForAmount(page, '#enhance-q95 strong', q95);
      assert.deepEqual(
        await page.locator('.enhance-fees').first().locator('strong').allTextContents(),
        rawCosts,
      );
      assert.deepEqual(
        await page.locator('.enhance-fees').nth(1).locator('small').allTextContents(),
        Array(4).fill(profitPrefix + (language === 'zh' ? '未完整定价' : 'Incomplete pricing')),
      );
      assert.equal(
        await page
          .locator('.enhance-fees')
          .nth(1)
          .locator('.stat')
          .filter({ hasText: /未完整定价|Incomplete pricing/ })
          .count(),
        4,
      );
      await page.locator('[data-enhance-field="basePrice"]').fill('300');
      await page.locator('[data-enhance-field="target"]').fill('20');
      await page.waitForFunction(() =>
        /资源上限|resource limit/.test(document.querySelector('#enhance-fee-q95 strong')?.textContent),
      );
      assert.ok(!/未完整|Incomplete/.test(await page.locator('.enhance-fees .stat').first().textContent()));
      assert.match(await page.locator('#enhance-q95 small').textContent(), /运算量|work limit/);
      await page.locator('[data-enhance-field="shardPrice"]').fill('');
      await page.waitForFunction(() =>
        /未完整定价|Incomplete pricing/.test(document.querySelector('#enhance-fee-q95 strong')?.textContent),
      );
      await profit.fill('12.5');
      await page.locator('#enhance-equipment-reset').click();
      assert.equal(await profit.inputValue(), '10');
      assert.equal(await tax.inputValue(), '3');
      await page.locator('[data-enhance-field="target"]').fill('1');
      await page.locator('[data-enhance-field="shardPrice"]').fill('100.1');
      await page.locator('[data-enhance-field="basePrice"]').fill('0');
      const horseCost = 150000 + 3 * 100.1;
      await waitForFee(page, horseCost / 0.87);
      assert.deepEqual(
        await page.locator('.enhance-fees').first().locator('strong').allTextContents(),
        Array(4).fill(money(horseCost)),
      );
      assert.deepEqual(
        await page.locator('.enhance-fees').nth(1).locator('small').allTextContents(),
        Array(4).fill(profitPrefix + money((horseCost / 0.87) * 0.1)),
      );
      await page.locator('[data-enhance-field="target"]').fill('0');
      await page.locator('[data-enhance-field="basePrice"]').fill('100');
      await page.waitForFunction(
        () => document.querySelector('#enhance-fee-q95 strong')?.textContent === '115',
      );
      assert.deepEqual(
        await page.locator('.enhance-fees').first().locator('strong').allTextContents(),
        Array(4).fill('0'),
      );
      assert.deepEqual(
        await page.locator('.enhance-fees').nth(1).locator('strong').allTextContents(),
        Array(4).fill('115'),
      );
      assert.deepEqual(
        await page.locator('.enhance-fees').nth(1).locator('small').allTextContents(),
        Array(4).fill(profitPrefix + '12'),
      );
      assert.match(
        await page.locator('#enhance-results').textContent(),
        language === 'zh'
          ? /强化成本与底装购置费合计/
          : /combined enhancement cost and base item purchase price/,
      );
      await page.screenshot({
        path: path.join(directory, `${language}-${width}-base-profit.png`),
        fullPage: true,
      });
      checks.push({
        width,
        language,
        passed: true,
        baseEarnsProfit: true,
        reachedTargetBaseProfit: true,
        panelOrder: true,
        inputLayout: true,
        profitMargin: true,
        sameRow: true,
        saveRestore: true,
        resetIsolation: true,
        rawCostsIndependent: true,
        missingBaseIsolated: true,
        eightCards: true,
        profitNotes: true,
        noValuationPanel: true,
        integerAmounts: true,
      });
      if (width === 1280) {
        const high = {
          ...settings,
          itemId: 853,
          tier: 4,
          current: 20,
          target: 25,
          level: 100,
          lectern: 35,
          mastery: 150,
          shardPrice: 600,
          scrollPrice: 300000,
          essencePrice: 500,
          corePrice: 15000000,
          useCore: true,
          basePriceItem: game.encode(game.withRarity(853, 4), 20),
          priceModes: { ...settings.priceModes, essencePrice: 'manual', corePrice: 'manual' },
        };
        await page.evaluate(({ high, key }) => localStorage.setItem(key, JSON.stringify(high)), {
          high,
          key: enhancementStorageKey,
        });
        await page.reload();
        assert.equal(await page.locator('[data-enhance-field="target"]').getAttribute('max'), '40');
        assert.equal(await page.locator('[data-enhance-field="essencePrice"]').inputValue(), '500');
        assert.equal(await page.locator('[data-enhance-field="corePrice"]').inputValue(), '15000000');
        const coreFrom = page.locator('[data-enhance-field="coreFrom"]');
        assert.equal(await coreFrom.inputValue(), String(high.coreFrom));
        assert.equal(await page.locator('.enhance-table tbody tr').count(), 5);
        assert.match(await page.locator('#enhance-results').textContent(), /零保底|zero pity/);
        await page.waitForFunction(() =>
          /^[0-9,]+$/.test(document.querySelector('#enhance-fee-q95 strong')?.textContent ?? ''),
        );
        const highCost = Number(
          (await page.locator('#enhance-q95 strong').textContent()).replaceAll(',', ''),
        );
        assert.ok(highCost > 90e9 && highCost < 91e9);
        await coreFrom.fill('');
        assert.equal(
          await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).useCore, enhancementStorageKey),
          false,
        );
        checks.push({ width, language, highLevelPity: true, essenceAndCore: true, enhancementLimit: true });
      }
      await context.close();
    }
  // Simulate an already queued reply from a terminated Worker, and a genuine
  // Worker failure. Neither may leave stale prices or a perpetual spinner.
  const context = await browser.newContext();
  await context.addInitScript(
    ({ settings, key }) => {
      localStorage.setItem(key, JSON.stringify(settings));
      window.workers = [];
      window.Worker = class {
        constructor(url) {
          if (String(url).includes('enhancement-distribution-worker.js')) window.workers.push(this);
        }
        terminate() {
          this.terminated = true;
        }
        postMessage() {}
      };
    },
    { settings, key: enhancementStorageKey },
  );
  const page = await context.newPage();
  await page.goto(base + '/enhance');
  await page.waitForFunction(() => window.workers.length === 1);
  await page.locator('[data-enhance-field="basePrice"]').fill('100');
  await page.waitForFunction(() => window.workers.length === 2);
  await page.evaluate(() =>
    window.workers[0].onmessage({
      data: {
        result: {
          quantiles: [
            { minPrice: 999, actualProbability: 1 },
            { minPrice: 999, actualProbability: 1 },
            { minPrice: 999, actualProbability: 1 },
          ],
        },
      },
    }),
  );
  assert.ok(!(await page.locator('#enhance-fee-q95 strong').textContent()).includes('999'));
  await page.evaluate(() => window.workers[1].onerror({ preventDefault() {} }));
  assert.match(await page.locator('#enhance-fee-q95 strong').textContent(), /失败|failed/);
  await page.evaluate(() => {
    window.Worker.prototype.postMessage = () => {
      throw Error('clone failed');
    };
  });
  await page.locator('[data-enhance-field="basePrice"]').fill('200');
  await page.waitForFunction(() => window.workers.length === 3 && window.workers[2].terminated === true);
  assert.match(await page.locator('#enhance-fee-q95 strong').textContent(), /失败|failed/);
  checks.push({ staleReplyIgnored: true, workerFailureVisible: true, workerStartFailureReleased: true });
  await context.close();
  assert.deepEqual(errors, []);
  await fs.writeFile(path.join(directory, 'summary.json'), JSON.stringify({ base, checks, errors }, null, 2));
  console.log(JSON.stringify({ base, checks, errors }));
} finally {
  await browser.close();
}
