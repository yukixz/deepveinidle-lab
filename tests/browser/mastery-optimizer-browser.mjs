import { clickMenu, selectLanguage } from '../helpers/sidebar.mjs';
import { isMonsterValuable } from '../../src/shared/prices/item-prices.js';
import { openMasteryBrowser, masteryBrowserBuild } from '../helpers/mastery-browser.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { game } from '../../src/shared/combat/model.js';
import { translatedName } from '../../src/core/i18n.js';
import { selectSearchOption } from '../helpers/search-select.mjs';
import { gatheringJobs } from '../../src/shared/work/gathering-model.js';
import { masteryDefaults } from '../../src/shared/mastery/mastery.js';
import { combatIncomeItems } from '../../src/pages/mastery/mastery-optimizer.js';

const directory = path.resolve(process.argv[2] ?? '.test-artifacts/mastery-optimizer');
await fs.mkdir(directory, { recursive: true });
const baseURL = process.argv[3]?.replace(/\/$/, '');
const results = { base: baseURL ?? 'local', cases: [], errors: [] };
let session;
try {
  const build = masteryBrowserBuild(),
    { combat, mastery, prices } = build;
  const ids = combatIncomeItems(
    combat,
    game.monsters.find((m) => m.id === 7),
  );
  for (const id of ids)
    prices.prices[id] = {
      price: 100,
      locked: true,
      source: 'manual',
      updatedAt: Date.now(),
      quoteCapturedAt: null,
    };
  session = await openMasteryBrowser({ url: baseURL, results, build });
  const { page, context } = session;
  const setMissingPrice = async (source, policy) => {
    await clickMenu(page, `#${source}-nav`);
    await page.click(`#${source}-prices-title`);
    await page.selectOption(`#${source}-prices-panel [data-page-price="missing"]`, policy);
    await clickMenu(page, '#mastery-nav');
  };
  const ranksInFields = (kind) =>
    kind === 'current'
      ? page
          .locator('[data-mastery-current]')
          .evaluateAll((elements) =>
            Object.fromEntries(
              elements.map((el) => [el.dataset.masteryCurrent, Number(el.textContent.replaceAll(',', ''))]),
            ),
          )
      : page
          .locator(`[data-mastery-field="${kind}"]`)
          .evaluateAll((inputs) =>
            Object.fromEntries(inputs.map((input) => [input.dataset.masteryId, Number(input.value)])),
          );
  const importCurrentRanks = async (ranks) => {
    const total = await page.locator('#mastery-total').inputValue();
    await page.evaluate(async (ranks) => {
      const { applyMasteryImport, renderMastery } = await import('/src/pages/mastery/mastery-controls.js');
      applyMasteryImport({
        version: 2,
        capturedAt: Date.now(),
        player: { masteries: ranks, collections: {}, forgeLog: { 29: 1073741823 } },
      });
      renderMastery(document.documentElement.lang === 'zh-CN' ? 'zh' : 'en');
    }, ranks);
    await page.locator('#mastery-total').fill(total);
  };
  assert.equal(await page.locator('#optimizer-effort').inputValue(), 'deep');
  assert.deepEqual(
    await page.locator('#optimizer-effort option').evaluateAll((es) => es.map((e) => e.value)),
    ['standard', 'deep', 'comprehensive'],
  );
  assert.deepEqual(await page.locator('#optimizer-effort option').allTextContents(), [
    '快速：最多 120 个配置',
    '标准：最多 360 个配置',
    '全面：最多 720 个配置',
  ]);
  assert.equal(await page.locator('[data-mastery-field="current"]').count(), 0);
  const maxhitCard = page.locator('[data-mastery-row="maxhit"]');
  assert.equal(await maxhitCard.locator('[data-mastery-current]').textContent(), '1');
  await maxhitCard.locator('[data-mastery-field="target"]').fill('2');
  assert.equal(await maxhitCard.locator('.mastery-current-rank [data-mastery-delta]').textContent(), '+1 级');
  assert.equal(
    await maxhitCard.locator('.mastery-card-footer [data-mastery-value="next"]').textContent(),
    '下一级：44 点',
  );
  assert.equal(
    await maxhitCard.locator('.mastery-card-footer [data-mastery-status]').textContent(),
    '还缺 3 点',
  );
  for (const lang of ['zh', 'en']) {
    await selectLanguage(page, lang);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      const config = page.locator('.mastery-budget');
      assert.equal(
        await config.evaluate((el) => {
          const cols = [...el.children].map((node) => node.getBoundingClientRect());
          const controls = [...el.querySelectorAll('select,input,button')].map((node) =>
            node.getBoundingClientRect(),
          );
          return (
            cols.length === 3 &&
            cols.every(
              (col, i) =>
                Math.abs(col.width - cols[0].width) < 1 && (i === 0 || col.left > cols[i - 1].right),
            ) &&
            controls.length === 4 &&
            controls.every(
              (control, i) =>
                Math.abs(control.top - controls[0].top) < 1 &&
                Math.abs(control.height - controls[0].height) < 1 &&
                (i === 0 || control.left > controls[i - 1].right),
            ) &&
            Math.abs(controls[2].width - controls[3].width) < 1
          );
        }),
        true,
        `Mastery configuration columns at ${lang} ${width}`,
      );
      await maxhitCard.screenshot({ path: path.join(directory, `card-${lang}-${width}.png`) });
      const labels = () => page.locator('#mastery-summary .stat span').allTextContents(),
        values = () => page.locator('#mastery-summary .stat strong').allTextContents();
      assert.deepEqual(
        await labels(),
        lang === 'zh'
          ? ['总点数', '方案已用', '剩余点数']
          : ['Total points', 'Points used by plan', 'Remaining points'],
      );
      assert.deepEqual(await values(), ['123', '82', '41']);
      await page
        .locator('#mastery-summary')
        .screenshot({ path: path.join(directory, `summary-${lang}-${width}-limited.png`) });
      await page.selectOption('#mastery-mode', 'unlimited');
      assert.deepEqual(
        await labels(),
        lang === 'zh'
          ? ['总点数', '方案已分配', '点数差额']
          : ['Total points', 'Points allocated by plan', 'Points difference'],
      );
      assert.deepEqual(await values(), ['123', '82', '-41']);
      await page.locator('#mastery-total').fill('82');
      assert.deepEqual(await values(), ['82', '82', '0']);
      await page.locator('#mastery-total').fill('81');
      assert.deepEqual(await values(), ['81', '82', '+1']);
      await page
        .locator('#mastery-summary')
        .screenshot({ path: path.join(directory, `summary-${lang}-${width}-unlimited.png`) });
      await page.selectOption('#mastery-mode', 'limited');
      assert.deepEqual(await values(), ['81', '82', '-1']);
      await page.locator('#mastery-total').fill('123');
      const layout = await maxhitCard.evaluate((el) => {
        const current = el.querySelector('[data-mastery-current]').getBoundingClientRect(),
          delta = el.querySelector('[data-mastery-delta]').getBoundingClientRect(),
          next = el.querySelector('[data-mastery-value="next"]').getBoundingClientRect(),
          need = el.querySelector('[data-mastery-status]').getBoundingClientRect();
        return {
          deltaRight: delta.left >= current.right,
          needRight: need.left > next.left,
          footerAligned: Math.abs(need.bottom - next.bottom) < 1,
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      });
      assert.deepEqual(layout, { deltaRight: true, needRight: true, footerAligned: true, overflow: false });
    }
  }
  await selectLanguage(page, 'zh');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await maxhitCard.locator('[data-mastery-field="target"]').fill('0');
  assert.equal(await maxhitCard.locator('.mastery-current-rank [data-mastery-delta]').textContent(), '−1 级');
  assert.equal(await page.locator('#mastery-issue').textContent(), '');
  assert.equal(await maxhitCard.locator('[data-mastery-value="cost"]').textContent(), '-40');
  await maxhitCard.locator('[data-mastery-field="target"]').fill('1');
  assert.equal(await maxhitCard.locator('[data-mastery-delta]').textContent(), '');
  results.cases.push(
    'summary cards show total and full target investment in both modes; signed difference covers surplus, balance and deficit in both languages and desktop/mobile',
  );
  results.cases.push(
    'current ranks are read-only; signed delta sits beside current rank; next cost and shortage occupy left/right footer corners in both languages and desktop/mobile',
  );
  assert.equal(await page.locator('#mastery-optimizer').evaluate((el) => el.tagName), 'DETAILS');
  assert.equal(await page.locator('#mastery-optimizer').evaluate((el) => el.open), false);
  await page.locator('#mastery-optimizer>summary').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#mastery-optimizer').evaluate((el) => el.open), true);
  results.cases.push(
    'optimizer is a native details panel, collapsed on first load and expandable by keyboard',
  );
  assert.equal(await page.locator('#optimizer-goal option:disabled').count(), 0);
  assert.equal(await page.getByLabel('分配方式').inputValue(), 'reset');
  await page.selectOption('#optimizer-allocation-mode', 'reset');
  assert.match(await page.locator('#optimizer-monster').inputValue(), /深渊恐魔/);
  const expectedMonsterOrder = [...game.monsters]
    .sort((a, b) => b.level - a.level)
    .map((m) => `${translatedName(m.name, 'zh')} · ${m.level}`);
  await page.locator('#optimizer-monster').focus();
  assert.deepEqual(
    await page.locator('#optimizer-monster-list [role=option]').allTextContents(),
    expectedMonsterOrder,
  );
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#optimizer-start').textContent(), '开始计算');
  assert.equal(await page.locator('#optimizer-cancel').count(), 0);
  results.cases.push(
    'monster options are stably ordered by descending level, default to Abyssal Horror, and both modes use one start label',
  );
  const saved = await page.evaluate(() => localStorage.getItem('dvi-mastery-v1'));
  const combatBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('dvi-simulator-v1')).state);
  await page.click('#optimizer-start');
  await page.waitForFunction(
    () =>
      !!window.optimizerWorkers.at(-1)?.result &&
      document.querySelector('#optimizer-start').textContent !== '取消计算' &&
      document.querySelector('#optimizer-start').textContent !== 'Cancel calculation' &&
      document.querySelector('[data-optimizer-apply="0"]')?.disabled,
  );
  assert.equal(await page.locator('#mastery-optimizer').evaluate((el) => el.open), true);
  assert.notEqual(await page.evaluate(() => localStorage.getItem('dvi-mastery-v1')), saved);
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(localStorage.getItem('dvi-simulator-v1')).state),
    combatBefore,
  );
  assert.match(await page.locator('#optimizer-output').innerText(), /本次搜索最佳方案/);
  assert.ok((await page.locator('.optimizer-plan').count()) >= 1);
  assert.ok(await page.evaluate(() => window.optimizerWorkers.at(-1).wasTerminated));
  const resetPlan = await page.evaluate(() => window.optimizerWorkers.at(-1).result);
  assert.ok(resetPlan.plans[0].cost <= 123);
  assert.equal(resetPlan.hours, 24);
  assert.equal(resetPlan.monsterId, 7);
  assert.ok(resetPlan.reviewSeeds.every((seed) => !resetPlan.screeningSeeds.includes(seed)));
  assert.equal(
    await page.locator('#optimizer-output [data-optimizer-apply]').count(),
    resetPlan.plans.length,
  );
  assert.equal(await page.locator('#optimizer-output [data-optimizer-save]').count(), resetPlan.plans.length);
  assert.equal(await page.locator('[data-optimizer-copy]').count(), 0);
  assert.equal(await page.locator('.optimizer-ranks').count(), 0);
  assert.deepEqual(await page.locator('.optimizer-plan').first().locator('dt').allTextContents(), [
    '方案总投入',
    '当前剩余',
    '计算时收入',
  ]);
  assert.deepEqual(await ranksInFields('target'), resetPlan.plans[0].ranks);
  assert.deepEqual(await ranksInFields('current'), mastery.current);
  let appliedBuild = await page.evaluate(() => JSON.parse(localStorage.getItem('dvi-mastery-v1')));
  assert.deepEqual(appliedBuild.target, resetPlan.plans[0].ranks);
  assert.deepEqual(appliedBuild.current, mastery.current);
  assert.equal(appliedBuild.totalPoints, 123);
  assert.equal(await page.locator('[data-optimizer-apply="0"]').isDisabled(), true);
  results.cases.push(
    'reset search auto-applies best target ranks without changing current ranks, preserves Combat, and shows current allocation cost/budget and historical income plus apply controls',
  );
  assert.ok(resetPlan.plans.length > 1);
  await page.click('[data-optimizer-apply="1"]');
  assert.deepEqual(await ranksInFields('target'), resetPlan.plans[1].ranks);
  assert.equal(await page.locator('.optimizer-plan').count(), resetPlan.plans.length);
  await page.evaluate((result) => window.optimizerWorkers.at(-1).onmessage({ data: { result } }), resetPlan);
  assert.deepEqual(await ranksInFields('target'), resetPlan.plans[1].ranks);
  appliedBuild = await page.evaluate(() => JSON.parse(localStorage.getItem('dvi-mastery-v1')));
  assert.deepEqual(appliedBuild.target, resetPlan.plans[1].ranks);
  await page
    .locator('[data-mastery-row="xp"] [data-mastery-field="target"]')
    .fill(String(resetPlan.plans[0].ranks.xp + 1));
  assert.equal(await page.locator('[data-optimizer-apply="0"]').isEnabled(), true);
  const editedTargets = await ranksInFields('target');
  await selectLanguage(page, 'en');
  assert.deepEqual(await ranksInFields('target'), editedTargets);
  await selectLanguage(page, 'zh');
  await page.click('[data-optimizer-apply="0"]');
  assert.deepEqual(await ranksInFields('target'), resetPlan.plans[0].ranks);
  assert.deepEqual(
    await page.locator('#mastery-summary .stat strong').allTextContents(),
    [123, resetPlan.plans[0].cost, 123 - resetPlan.plans[0].cost].map((n) => n.toLocaleString('zh-CN')),
  );
  results.cases.push(
    'applying alternatives updates targets, cost and storage without clearing candidates; editing targets re-enables apply and language redraw never auto-applies again',
  );
  await page.locator('#mastery-optimizer').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(directory, 'reset-zh-1440.png') });
  await page.selectOption('#optimizer-allocation-mode', 'remaining');
  assert.equal(await page.locator('.optimizer-plan').count(), resetPlan.plans.length);
  assert.equal(await page.locator('#optimizer-start').textContent(), '开始计算');
  await page.click('#optimizer-start');
  await page.waitForFunction(
    () =>
      !!window.optimizerWorkers.at(-1)?.result &&
      document.querySelector('#optimizer-start').textContent !== '取消计算' &&
      document.querySelector('#optimizer-start').textContent !== 'Cancel calculation' &&
      document.querySelector('[data-optimizer-apply="0"]')?.disabled,
  );
  assert.equal(await page.locator('[data-optimizer-apply="0"]').isDisabled(), true);
  assert.deepEqual(
    await ranksInFields('target'),
    await page.evaluate(() => window.optimizerWorkers.at(-1).result.plans[0].ranks),
  );
  assert.doesNotMatch(await page.locator('#optimizer-status').innerText(), /应用失败|unavailable/);
  await importCurrentRanks({ maxhit: 1, gather: 1 });
  assert.match(await page.locator('#optimizer-scenario').innerText(), /当前投入 80 · 本模式可分配点数 43/);
  const remainingSaved = await page.evaluate(() => localStorage.getItem('dvi-mastery-v1'));
  await page.click('#optimizer-start');
  await page.waitForFunction(
    () =>
      !!window.optimizerWorkers.at(-1)?.result &&
      document.querySelector('#optimizer-start').textContent !== '取消计算' &&
      document.querySelector('#optimizer-start').textContent !== 'Cancel calculation' &&
      document.querySelector('[data-optimizer-apply="0"]')?.disabled,
  );
  const remainingPlan = await page.evaluate(() => window.optimizerWorkers.at(-1).result);
  assert.equal(remainingPlan.allocationMode, 'remaining');
  assert.equal(remainingPlan.availablePoints, 43);
  assert.equal(remainingPlan.baseline.cost, 80);
  for (const plan of remainingPlan.plans) {
    for (const [id, rank] of Object.entries(remainingPlan.baseline.ranks)) assert.ok(plan.ranks[id] >= rank);
    assert.equal(plan.ranks.gather, 1);
    assert.equal(plan.additionalCost, plan.cost - 80);
    assert.ok(plan.additionalCost <= 43);
    assert.equal(plan.remaining, 123 - plan.cost);
  }
  assert.match(await page.locator('#optimizer-output').innerText(), /方案总投入/);
  assert.deepEqual(await ranksInFields('target'), remainingPlan.plans[0].ranks);
  assert.deepEqual(await ranksInFields('current'), JSON.parse(remainingSaved).current);
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(localStorage.getItem('dvi-mastery-v1')).target),
    remainingPlan.plans[0].ranks,
  );
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(localStorage.getItem('dvi-simulator-v1')).state),
    combatBefore,
  );
  assert.equal(
    await page.locator('#optimizer-output [data-optimizer-save]').count(),
    remainingPlan.plans.length,
  );
  assert.equal(await page.locator('[data-optimizer-copy]').count(), 0);
  assert.equal(await page.locator('[data-optimizer-apply="0"]').isDisabled(), true);
  results.cases.push(
    'remaining-points search auto-applies best targets while preserving current ranks and non-combat investment; current-budget metrics reflect the saved allocation',
  );
  const beforeSaveFailure = await page.evaluate(() => localStorage.getItem('dvi-mastery-v1'));
  await page.evaluate(() => {
    window.originalStorageSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'dvi-mastery-v1') throw Error('quota');
      return window.originalStorageSet.call(this, key, value);
    };
  });
  await page.click('[data-optimizer-apply="1"]');
  assert.deepEqual(await ranksInFields('target'), remainingPlan.plans[1].ranks);
  assert.equal(await page.evaluate(() => localStorage.getItem('dvi-mastery-v1')), beforeSaveFailure);
  assert.match(await page.locator('#optimizer-status').innerText(), /已应用.*无法保存/);
  assert.equal(await page.locator('.optimizer-plan').count(), remainingPlan.plans.length);
  await page.evaluate(() => (Storage.prototype.setItem = window.originalStorageSet));
  await page.click('[data-optimizer-apply="0"]');
  assert.deepEqual(await ranksInFields('target'), remainingPlan.plans[0].ranks);
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(localStorage.getItem('dvi-mastery-v1')).target),
    remainingPlan.plans[0].ranks,
  );
  results.cases.push(
    'failed storage keeps applied in-memory targets and candidate list with an explicit warning; a later application saves successfully',
  );
  const priceItemId = ids.find((id) => !game.isPet(id));
  const frozenOutput = await page.locator('#optimizer-output').innerHTML(),
    completedWorkerCount = await page.evaluate(() => window.optimizerWorkers.length);
  await page.evaluate(async (id) => {
    const service = await import('/src/shared/prices/price-service.js');
    service.setPrice(id, 105);
  }, priceItemId);
  assert.equal(await page.locator('#optimizer-output').innerHTML(), frozenOutput);
  assert.equal(await page.evaluate(() => window.optimizerWorkers.length), completedWorkerCount);
  assert.doesNotMatch(await page.locator('#optimizer-status').innerText(), /价格已变化/);
  for (const width of [1440, 390])
    for (const language of ['zh', 'en']) {
      await page.setViewportSize({ width, height: 1100 });
      await selectLanguage(page, language);
      assert.equal(await page.locator('#mastery-optimizer').evaluate((el) => el.open), true);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await page.locator('#optimizer-goal option:disabled').count(), 0);
      assert.equal(await page.locator('#optimizer-allocation-mode').inputValue(), 'remaining');
      assert.equal(await page.getByLabel(language === 'zh' ? '分配方式' : 'Allocation method').count(), 1);
      assert.equal(
        await page.locator('#optimizer-output [data-optimizer-apply]').count(),
        remainingPlan.plans.length,
      );
      assert.equal(
        await page.locator('#optimizer-output [data-optimizer-save]').count(),
        remainingPlan.plans.length,
      );
      assert.equal(await page.locator('[data-optimizer-copy]').count(), 0);
      assert.equal(
        await page.locator('[data-optimizer-apply="0"]').innerText(),
        language === 'zh' ? '已应用' : 'Applied',
      );
      assert.equal(
        await page.locator('#optimizer-start').textContent(),
        language === 'zh' ? '开始计算' : 'Start calculation',
      );
      assert.doesNotMatch(await page.locator('#optimizer-status').innerText(), /价格已变化|Prices changed/);
      await page.locator('#mastery-optimizer').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(directory, `${language}-${width}.png`) });
      await page.locator('.optimizer-plan').first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(directory, `${language}-${width}-result.png`) });
    }
  results.cases.push(
    'Chinese/English desktop and 390px layouts preserve compact results and applied state after redraw, with no copy controls',
  );
  await page.evaluate(() => (window.optimizerMode = 'wait'));
  await page.click('#optimizer-start');
  assert.doesNotMatch(await page.locator('#optimizer-status').innerText(), /Prices changed/);
  assert.equal(
    await page.evaluate((id) => window.optimizerWorkers.at(-1).request.prices[id].price, priceItemId),
    105,
  );
  await page.evaluate(async (id) => {
    const service = await import('/src/shared/prices/price-service.js');
    service.setPrice(id, 107);
  }, priceItemId);
  assert.equal(await page.locator('#optimizer-start').textContent(), 'Cancel calculation');
  assert.ok(!(await page.evaluate(() => window.optimizerWorkers.at(-1).wasTerminated)));
  await page.evaluate(() =>
    window.optimizerWorkers
      .at(-1)
      .onmessage({
        data: { progress: { phase: 'search', candidates: 3, maxCandidates: 120, simulations: 6 } },
      }),
  );
  assert.match(await page.locator('#optimizer-status').innerText(), /Searching/);
  await page.evaluate(
    (result) => window.optimizerWorkers.at(-1).onmessage({ data: { result } }),
    remainingPlan,
  );
  assert.doesNotMatch(await page.locator('#optimizer-status').innerText(), /Prices changed/);
  assert.ok((await page.locator('.optimizer-plan').count()) > 0);
  await page.click('#optimizer-start');
  assert.doesNotMatch(await page.locator('#optimizer-status').innerText(), /Prices changed/);
  assert.equal(
    await page.evaluate((id) => window.optimizerWorkers.at(-1).request.prices[id].price, priceItemId),
    107,
  );
  await page.click('#optimizer-start');
  results.cases.push(
    'price changes preserve completed results and running Workers; no stale-price warning; rerun captures latest prices',
  );
  await selectLanguage(page, 'zh');
  await page.evaluate(() => (window.optimizerMode = 'wait'));
  await page.click('#optimizer-start');
  assert.equal(await page.locator('#optimizer-start').textContent(), '取消计算');
  assert.equal(await page.locator('#optimizer-start').isEnabled(), true);
  await page.locator('#mastery-optimizer>summary').click();
  assert.equal(await page.locator('#mastery-optimizer').evaluate((el) => el.open), false);
  assert.ok(!(await page.evaluate(() => window.optimizerWorkers.at(-1).wasTerminated)));
  await selectLanguage(page, 'en');
  assert.equal(await page.locator('#optimizer-start').textContent(), 'Cancel calculation');
  assert.equal(await page.locator('#mastery-optimizer').evaluate((el) => el.open), false);
  await page.evaluate(
    (result) => window.optimizerWorkers.at(-1).onmessage({ data: { result } }),
    remainingPlan,
  );
  assert.equal(await page.locator('#mastery-optimizer').evaluate((el) => el.open), false);
  assert.equal(await page.locator('#optimizer-start').textContent(), 'Start calculation');
  await page.locator('#mastery-optimizer>summary').click();
  await page.click('#optimizer-start');
  assert.equal(await page.locator('#optimizer-allocation-mode').inputValue(), 'remaining');
  const beforeCancelledResult = await page.evaluate(() => localStorage.getItem('dvi-mastery-v1'));
  await page.click('#optimizer-start');
  assert.equal(await page.locator('#optimizer-start').isEnabled(), true);
  assert.equal(await page.locator('#optimizer-start').textContent(), 'Start calculation');
  await page.evaluate(() =>
    window.optimizerWorkers.at(-1).onmessage({ data: { result: { invalid: true } } }),
  );
  assert.equal(await page.locator('.optimizer-plan').count(), remainingPlan.plans.length);
  assert.match(await page.locator('#optimizer-status').innerText(), /cancelled/);
  assert.equal(await page.evaluate(() => localStorage.getItem('dvi-mastery-v1')), beforeCancelledResult);
  await page.click('#optimizer-start');
  await page.evaluate(() => (window.previousOptimizerWorker = window.optimizerWorkers.at(-1)));
  await page.selectOption('#optimizer-allocation-mode', 'reset');
  assert.ok(await page.evaluate(() => window.previousOptimizerWorker.wasTerminated));
  assert.equal(await page.locator('#optimizer-start').isEnabled(), true);
  await page.click('#optimizer-start');
  await page.evaluate(() =>
    window.previousOptimizerWorker.onmessage({ data: { result: { invalid: true } } }),
  );
  assert.equal(await page.locator('#optimizer-start').textContent(), 'Cancel calculation');
  assert.equal(await page.locator('.optimizer-plan').count(), remainingPlan.plans.length);
  await page.click('#optimizer-start');
  await page.selectOption('#optimizer-allocation-mode', 'remaining');
  await page.locator('#mastery-total').fill('79');
  const blockedWorkers = await page.evaluate(() => window.optimizerWorkers.length);
  await page.click('#optimizer-start');
  assert.match(await page.locator('#optimizer-status').innerText(), /investment exceeds total points/);
  assert.equal(await page.evaluate(() => window.optimizerWorkers.length), blockedWorkers);
  await page.locator('#mastery-total').fill('80');
  await page.evaluate(() => (window.optimizerMode = undefined));
  await page.click('#optimizer-start');
  await page.waitForFunction(
    () =>
      !!window.optimizerWorkers.at(-1)?.result &&
      document.querySelector('#optimizer-start').textContent !== '取消计算' &&
      document.querySelector('#optimizer-start').textContent !== 'Cancel calculation' &&
      document.querySelector('[data-optimizer-apply="0"]')?.disabled,
  );
  const noSpare = await page.evaluate(() => window.optimizerWorkers.at(-1).result);
  assert.equal(noSpare.availablePoints, 0);
  assert.equal(noSpare.screened, 1);
  assert.equal(noSpare.plans[0].additionalCost, 0);
  assert.deepEqual(noSpare.plans[0].ranks, noSpare.baseline.ranks);
  await page.locator('#mastery-total').fill('123');
  await page.selectOption('#optimizer-allocation-mode', 'reset');
  await page.evaluate(() => (window.optimizerMode = 'wait'));
  results.cases.push(
    'switching allocation mode cancels and isolates stale results; over-budget existing ranks block remaining mode; no-spare search returns unchanged current allocation',
  );
  await page.click('#optimizer-start');
  await page.locator('#mastery-total').fill('124');
  assert.ok(await page.evaluate(() => window.optimizerWorkers.at(-1).wasTerminated));
  assert.match(await page.locator('#optimizer-status').innerText(), /Inputs updated/);
  await page.click('#optimizer-start');
  await importCurrentRanks({ maxhit: 2, gather: 1 });
  assert.match(await page.locator('#optimizer-status').innerText(), /Inputs updated/);
  await importCurrentRanks({ maxhit: 1, gather: 1 });
  results.cases.push(
    'one enabled button toggles between start and cancel in Chinese/English, survives redraw, cancels and restarts, ignores late messages and restores start after input changes',
  );
  await page.locator('#mastery-total').fill('');
  await page.click('#optimizer-start');
  assert.match(await page.locator('#optimizer-status').innerText(), /integer total points/);
  await page.locator('#mastery-total').fill('123');
  // Manual target drafts do not block the independent reset calculation.
  await page.locator('[data-mastery-row="maxhit"] [data-mastery-field="target"]').fill('0');
  await page.click('#optimizer-start');
  assert.equal(await page.locator('#optimizer-start').textContent(), 'Cancel calculation');
  // Changing a target does not invalidate frozen search inputs.
  await page.locator('[data-mastery-row="maxhit"] [data-mastery-field="target"]').fill('2');
  assert.equal(await page.locator('#optimizer-start').textContent(), 'Cancel calculation');
  await page.click('#optimizer-start');
  await page.click('#optimizer-start');
  await page.evaluate(async () => {
    const service = await import('/src/shared/prices/price-service.js');
    service.setPrice(6, 999);
  });
  assert.doesNotMatch(await page.locator('#optimizer-status').innerText(), /Prices changed/);
  assert.equal(await page.locator('#optimizer-start').textContent(), 'Cancel calculation');
  await page.click('#optimizer-start');
  const missingId = ids.find((id) => game.itemTier(id) === 4 && game.canSell(id) && !isMonsterValuable(id));
  const baseName = game.item(game.baseItemId(missingId)).name;
  const status = page.locator('#optimizer-status');
  await page.evaluate(async (id) => {
    const service = await import('/src/shared/prices/price-service.js');
    service.setPrice(id, null);
    window.optimizerMode = undefined;
  }, missingId);
  await page.click('#optimizer-start');
  assert.ok((await status.innerText()).includes(baseName + ' · Legendary'));
  await selectLanguage(page, 'zh');
  assert.ok((await status.innerText()).includes(translatedName(baseName, 'zh') + ' · 传说'));
  assert.ok(!(await status.innerText()).includes(baseName));
  await page.waitForFunction(
    (id) =>
      window.optimizerWorkers.at(-1)?.result &&
      JSON.parse(localStorage.getItem('dvi-mastery-results-v1')).auto.input.prices[id].price ===
        window.optimizerWorkers.at(-1).request.prices[id].price,
    missingId,
  );
  assert.equal(
    await page.evaluate((id) => window.optimizerWorkers.at(-1).request.prices[id].price, missingId),
    0,
  );
  assert.match(await status.innerText(), /缺价，按 0 估值/);
  await selectLanguage(page, 'en');
  await page.evaluate(() => (window.optimizerMode = 'wait'));
  for (const [policy, expected] of [
    ['vendorPrice', game.vendorPrice(missingId)],
    ['none', 0],
  ]) {
    await setMissingPrice('combat', policy);
    await page.click('#optimizer-start');
    assert.equal(await page.evaluate(() => window.optimizerWorkers.at(-1).request.missing), policy);
    assert.equal(
      await page.evaluate((id) => window.optimizerWorkers.at(-1).request.prices[id].price, missingId),
      expected,
    );
    assert.doesNotMatch(await status.innerText(), /Missing prices/);
    await page.click('#optimizer-start');
  }
  await page.evaluate(async (id) => {
    const service = await import('/src/shared/prices/price-service.js');
    service.setPrice(id, 0);
  }, missingId);
  await page.click('#optimizer-start');
  assert.equal(await page.locator('#optimizer-start').textContent(), 'Cancel calculation');
  await page.click('#optimizer-start');
  results.cases.push(
    'combat income inherits all three missing-price settings; Warn localizes names and rarities during and after a real Worker run',
  );
  await page.evaluate(() => (window.optimizerMode = 'error'));
  await page.click('#optimizer-start');
  await page.waitForFunction(() =>
    document.querySelector('#optimizer-status').textContent.includes('controlled failure'),
  );
  assert.equal(await page.locator('#optimizer-start').isEnabled(), true);
  await page.evaluate(() => (window.optimizerMode = 'wait'));
  await page.click('#optimizer-start');
  await page.click('#optimizer-edit-combat');
  await page.waitForURL('**/combat');
  assert.ok(await page.evaluate(() => window.optimizerWorkers.at(-1).wasTerminated));
  await page.click('[data-preset="melee"]');
  await clickMenu(page, '#mastery-nav');
  assert.match(await page.locator('#optimizer-scenario').innerText(), /Melee/);
  assert.ok((await page.locator('.optimizer-plan').count()) > 0);
  results.cases.push(
    'Worker errors restore controls; leaving cancels; edited Combat build is read on return without overwriting mastery settings',
  );
  await clickMenu(page, '#combat-nav');
  await page.click('[data-preset="ranged"]');
  await clickMenu(page, '#mastery-nav');
  await page.locator('#mastery-total').fill('0');
  await selectSearchOption(
    page,
    'optimizer-monster',
    game.monsters.find((m) => m.id === 7),
  );
  await page.evaluate(() => (window.optimizerMode = undefined));
  await page.click('#optimizer-start');
  await page.waitForFunction(
    () =>
      !!window.optimizerWorkers.at(-1)?.result &&
      document.querySelector('#optimizer-start').textContent !== '取消计算' &&
      document.querySelector('#optimizer-start').textContent !== 'Cancel calculation' &&
      document.querySelector('[data-optimizer-apply="0"]')?.disabled,
  );
  assert.match(await page.locator('#optimizer-output').innerText(), /exceeded its budget/);
  for (const effort of ['standard', 'deep', 'comprehensive']) {
    await page.selectOption('#optimizer-effort', effort);
    await page.click('#optimizer-start');
    await page.waitForFunction(
      () =>
        !!window.optimizerWorkers.at(-1)?.result &&
        document.querySelector('#optimizer-start').textContent !== '取消计算' &&
        document.querySelector('#optimizer-start').textContent !== 'Cancel calculation' &&
        document.querySelector('[data-optimizer-apply="0"]')?.disabled,
    );
    assert.equal(await page.evaluate(() => window.optimizerWorkers.at(-1).request.effort), effort);
    assert.equal(await page.evaluate(() => window.optimizerWorkers.at(-1).result.effort), effort);
  }
  results.cases.push(
    'three effort options default to the 360-candidate standard and all three travel through the real Worker without changing application rules',
  );
  await page.reload();
  assert.deepEqual(await ranksInFields('current'), { ...masteryDefaults().current, maxhit: 1, gather: 1 });
  assert.ok(Object.values(await ranksInFields('target')).every((rank) => rank === 0));
  assert.equal(
    await page.locator('[data-mastery-row="maxhit"] [data-mastery-value="cost"]').textContent(),
    '-40',
  );
  assert.equal(await page.locator('.optimizer-plan').count(), 0);
  assert.equal(await page.locator('#mastery-total').inputValue(), '0');
  assert.equal(await page.locator('#mastery-optimizer').evaluate((el) => el.open), false);
  await page.locator('#mastery-optimizer>summary').click();
  assert.equal(await page.locator('#optimizer-allocation-mode').inputValue(), 'reset');
  assert.equal(
    await page.locator('#optimizer-monster').inputValue(),
    `${game.monsters.find((m) => m.id === 7).name} · ${game.monsters.find((m) => m.id === 7).level}`,
  );
  await selectSearchOption(
    page,
    'optimizer-monster',
    game.monsters.find((m) => m.id === 6),
  );
  await selectLanguage(page, 'zh');
  assert.equal(
    await page.locator('#optimizer-monster').inputValue(),
    `${translatedName(game.monsters.find((m) => m.id === 6).name, 'zh')} · ${game.monsters.find((m) => m.id === 6).level}`,
  );
  assert.equal(await page.locator('#optimizer-start').textContent(), '开始计算');
  results.cases.push(
    'zero-point search permits an over-budget baseline reference and reload restores manual settings without cached recommendations',
  );

  // The three new goals run through the real Worker and share application rules.
  await page.locator('#mastery-total').fill('123');
  const sourceBefore = await page.evaluate(() => ({
    combat: localStorage.getItem('dvi-simulator-v1'),
    gather: localStorage.getItem('dvi-gathering-v1'),
  }));
  for (const objective of ['combatCollection', 'gatherCollection', 'gatherIncome']) {
    await page.selectOption('#optimizer-goal', objective);
    const gathering = objective.startsWith('gather');
    assert.equal(await page.locator('#optimizer-monster').count(), gathering ? 0 : 1);
    if (gathering) {
      const job = await page.evaluate(async () => {
        const { gatheringJobs } = await import('/src/shared/work/gathering-model.js');
        return gatheringJobs.find((j) => j.skill === 'mining' && j.levelReq === 1).id;
      });
      await selectSearchOption(
        page,
        'optimizer-job',
        gatheringJobs.find((j) => j.id === job),
      );
      assert.equal(await page.locator('#optimizer-edit-combat').getAttribute('href'), '/gather');
    } else
      await selectSearchOption(
        page,
        'optimizer-monster',
        game.monsters.find((m) => m.id === 7),
      );
    await page.click('#optimizer-start');
    await page.waitForFunction(
      () =>
        !!window.optimizerWorkers.at(-1)?.result &&
        document.querySelector('#optimizer-start').textContent !== '取消计算' &&
        document.querySelector('#optimizer-start').textContent !== 'Cancel calculation' &&
        document.querySelector('[data-optimizer-apply="0"]')?.disabled,
    );
    const actual = await page.evaluate(() => window.optimizerWorkers.at(-1).result);
    assert.equal(actual.objective, objective);
    assert.equal(actual.hours, 24);
    if (objective === 'gatherIncome') assert.match(await status.innerText(), /缺价，按 0 估值/);
    await page.waitForFunction(
      (objective) =>
        JSON.parse(localStorage.getItem('dvi-mastery-results-v1')).auto.input.objective === objective,
      objective,
    );
    const role = await page.locator('[data-saved-slot="auto"] .saved-character-levels').innerText();
    if (gathering) {
      assert.match(role, /采矿|Mining/);
      assert.doesNotMatch(role, /远程|防御|生命|Ranged|Defence|Hitpoints/);
    }
    assert.equal(
      await page.locator('.optimizer-plan').first().locator('dt').nth(2).textContent(),
      objective.endsWith('Collection') ? '计算时评分' : '计算时收入',
    );
    assert.deepEqual(await ranksInFields('target'), actual.plans[0].ranks);
    for (const language of ['en', 'zh']) {
      await selectLanguage(page, language);
      assert.equal(await page.locator('#optimizer-goal').inputValue(), objective);
      await page.setViewportSize({ width: 390, height: 1000 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator('#mastery-optimizer').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(directory, `${objective}-${language}-390.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  await setMissingPrice('gather', 'vendorPrice');
  const boxId = game.holidayLootBoxes[0].itemId;
  await page.evaluate(async (id) => {
    const { setPrice } = await import('/src/shared/prices/price-service.js');
    setPrice(id, 42);
  }, boxId);
  await page.selectOption('#optimizer-work-mode', 'standard');
  await page.locator('#mastery-total').fill('0');
  await page.click('#optimizer-start');
  await page.waitForFunction(
    () => JSON.parse(localStorage.getItem('dvi-mastery-results-v1')).auto.input.workMode === 'standard',
  );
  assert.equal(await page.evaluate(() => window.optimizerWorkers.at(-1).request.missing), 'vendorPrice');
  assert.doesNotMatch(await status.innerText(), /缺价/);
  assert.equal(
    await page.evaluate((id) => window.optimizerWorkers.at(-1).request.prices[id].price, boxId),
    42,
  );
  results.cases.push(
    'gathering income inherits Warn in fast mode and Vendor price in standard mode; the standard request also freezes configured event box prices',
  );
  // Historical income survives budget and live-price changes.
  const historicalMetric = await page.locator('[data-saved-slot="auto"] dd').nth(2).innerText();
  await page.locator('#mastery-total').fill('124');
  await page.evaluate(async () => {
    const record = JSON.parse(localStorage.getItem('dvi-mastery-results-v1')).auto;
    const { setPrice } = await import('/src/shared/prices/price-service.js');
    const [id, value] = Object.entries(record.input.prices).find(([, v]) => v.price > 0);
    setPrice(Number(id), value.price + 1);
  });
  assert.equal(await page.locator('[data-saved-slot="auto"] dd').nth(2).innerText(), historicalMetric);
  assert.doesNotMatch(await page.locator('#optimizer-status').innerText(), /配置已变化|价格已变化/);
  results.cases.push('saved income remains historical when budget and live prices change');
  assert.deepEqual(
    await page.evaluate(() => ({
      combat: localStorage.getItem('dvi-simulator-v1'),
      gather: localStorage.getItem('dvi-gathering-v1'),
    })),
    sourceBefore,
  );
  results.cases.push(
    'three new objectives use real Workers, correct configuration and metrics, preserve source pages and apply only target ranks; bilingual mobile redraw keeps the selected goal',
  );
  await page.selectOption('#optimizer-goal', 'gatherCollection');
  await page.evaluate(() => (window.optimizerMode = 'wait'));
  await page.click('#optimizer-start');
  await page.selectOption('#optimizer-goal', 'combatCollection');
  assert.ok(await page.evaluate(() => window.optimizerWorkers.at(-1).wasTerminated));
  assert.ok((await page.locator('.optimizer-plan').count()) > 0);
  await page.selectOption('#optimizer-goal', 'gatherCollection');
  await page.click('#optimizer-start');
  await page.click('#optimizer-edit-combat');
  await page.waitForURL('**/gather');
  assert.ok(await page.evaluate(() => window.optimizerWorkers.at(-1).wasTerminated));
  results.cases.push(
    'changing objective cancels the previous Worker; gathering edit link opens the Gathering page and cancels running calculation',
  );
  assert.deepEqual(results.errors, []);
  await context.close();
} catch (error) {
  results.errors.push(error.stack ?? String(error));
  console.error(error.stack ?? String(error));
  process.exitCode = 1;
} finally {
  await fs.writeFile(path.join(directory, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  await session?.close();
}
console.log(JSON.stringify(results, null, 2));
