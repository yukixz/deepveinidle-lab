import { selectLanguage } from '../helpers/sidebar.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { browserPath } from '../../scripts/release-common.mjs';
import { levelXp, itemTier } from '../../src/upstream.js';
import { translatedItemName } from '../../src/core/i18n.js';
import { gatheringDefaults, selectedGatheringJobs } from '../../src/shared/work/gathering-model.js';
import { priceDefaults } from '../../src/shared/prices/item-prices.js';

const directory = path.resolve(process.argv[2] ?? '.test-artifacts/gathering-table');
await fs.mkdir(directory, { recursive: true });
const target = process.argv[3]?.replace(/\/$/, '') ?? null;
let server, port;
if (!target) {
  const socket = net.createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  server = spawn(process.execPath, ['scripts/serve.mjs'], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}
const base = target ?? `http://127.0.0.1:${port}`;
const results = { target: target ?? 'local', cases: [], errors: [] };
let browser;
try {
  if (server)
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(([code]) => {
        throw Error(`Server exited: ${code}`);
      }),
    ]);
  browser = await chromium.launch({ headless: true, executablePath: await browserPath() });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const prices = priceDefaults();
  prices.preferences.autoImport = false;
  await context.addInitScript(
    (prices) => localStorage.setItem('dvi-item-prices-v1', JSON.stringify(prices)),
    prices,
  );
  await context.addInitScript(
    (state) => {
      if (!localStorage.getItem('dvi-gathering-v1'))
        localStorage.setItem('dvi-gathering-v1', JSON.stringify(state));
      window.gatherRuns = [];
      const OriginalWorker = Worker;
      window.Worker = class extends OriginalWorker {
        constructor(url, options) {
          super(url, options);
          if (String(url).includes('gathering-worker.js')) {
            this.run = { results: [], worker: this };
            window.gatherRuns.push(this.run);
            this.addEventListener('message', ({ data }) => {
              if (data.result) this.run.results.push(data.result);
              if (data.done) this.run.done = true;
            });
          }
        }
        postMessage(data, ...rest) {
          if (this.run) {
            this.run.mode = window.tableMode;
            if (window.tableMode === 'wait') return;
            if (window.tableMode === 'error') {
              setTimeout(() => this.onmessage({ data: { error: 'invalidRoute', done: true } }), 0);
              return;
            }
          }
          return super.postMessage(data, ...rest);
        }
      };
    },
    {
      ...gatheringDefaults(),
      siteSelection: 3,
      hotSetting: 'off',
      brews: { ...gatheringDefaults().brews, gatherer: 2 },
    },
  );
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (error) => results.errors.push(error.message));
  await page.goto(`${base}/gather`);
  assert.equal(await page.locator('[data-gather-field="siteSelection"]').count(), 0);
  assert.doesNotMatch(
    await page.locator('#gather-content').innerText(),
    /所有采集点平均|实际随机选择|Average of all sites|selects sites randomly/,
  );
  await page.waitForFunction(() => window.gatherRuns.at(-1)?.done);
  const headers = () =>
    page
      .locator('#gather-results .gather-table th button')
      .allTextContents()
      .then((items) => items.map((item) => item.replace(/\s*[↑↓↕]/g, '').trim()));
  const checkRows = async (count = 11) =>
    assert.ok(
      await page
        .locator('#gather-results .gather-table tbody tr')
        .evaluateAll(
          (rows, count) =>
            rows.every((row) => [...row.cells].reduce((sum, cell) => sum + cell.colSpan, 0) === count),
          count,
        ),
    );
  const sample = await page.evaluate(() => window.gatherRuns.at(-1).results[0]);
  assert.equal(sample.sites.length, 1);
  assert.equal(sample.sites[0].siteId, 1);
  assert.equal(sample.homeBank, 1);
  const potions = page.locator(`#gather-${sample.jobId}-potions`);
  await potions.locator('summary').click();
  assert.match(await potions.innerText(), /药剂成本/);
  assert.equal(await potions.locator('.loot-line').last().locator('span').last().innerText(), '24.0');
  const xpDetail = page.locator(`#gather-${sample.jobId}-xp`);
  await xpDetail.locator('summary').click();
  const singleXp = (sample.xp / sample.completed).toLocaleString('zh-CN', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  assert.equal(await xpDetail.locator('.loot-line span').last().innerText(), singleXp);
  const daily = [
    '任务',
    '经验/天',
    '收入/天',
    '利润/天',
    '额外耗时',
    '采集次数/天',
    '金币/天',
    '主要产物/天',
    '额外掉落/天',
    '消耗品/天',
  ];
  assert.deepEqual(await headers(), daily);
  await checkRows();
  assert.equal(await page.locator('.gather-table th').last().innerText(), '操作');
  assert.equal(await page.locator('#gather-results .enemies-heading h2 span').count(), 0);
  assert.ok(
    await page
      .locator('#gather-results .gather-table tbody tr')
      .evaluateAll((rows) =>
        rows.every(
          (row) =>
            [...row.cells]
              .flatMap((cell, i) => (cell.classList.contains('column-highlight') ? [i] : []))
              .join(',') === '1,2,3',
        ),
      ),
  );
  const requirements = new Map(
    selectedGatheringJobs(gatheringDefaults()).map((job) => [job.id, job.levelReq]),
  );
  const names = page.locator('#gather-results .gather-table td:first-child .enemy-name');
  const levels = async () => {
    const ids = await names.evaluateAll((nodes) => nodes.map((node) => Number(node.id.split('-')[1])));
    assert.ok(ids.length > 1 && ids.every((id) => requirements.has(id)));
    return ids.map((id) => requirements.get(id));
  };
  assert.equal(await names.locator('small').count(), 0);
  let values = await levels();
  assert.deepEqual(
    values,
    [...values].sort((a, b) => b - a),
  );
  assert.equal(await page.locator('#gather-results .gather-table td:first-child details').count(), 0);
  const job = page.locator(`#gather-${sample.jobId}-completed`);
  const id = await job.getAttribute('id');
  await job.locator('summary').click();
  assert.equal(await job.locator('.loot-line').count(), 2);
  assert.match(await job.innerText(), /平均采集耗时/);
  assert.match(await job.innerText(), /每刻完成概率/);
  assert.match(await job.locator('.loot-line').nth(0).locator('span').last().innerText(), /\.\d 秒$/);
  assert.match(await job.locator('.loot-line').nth(1).locator('span').last().innerText(), /\.\d%$/);
  await page.locator('[data-gather-sort="levelReq"]').click();
  values = await levels();
  assert.deepEqual(
    values,
    [...values].sort((a, b) => a - b),
  );
  assert.equal(await page.locator(`#${id}`).getAttribute('open'), '');
  results.cases.push(
    '11-column order, plain task names, default and ascending level sorting, highlighted data and locked rows',
  );
  const runs = await page.evaluate(() => window.gatherRuns.length);
  assert.equal(await page.locator('#gather-period').count(), 0);
  assert.deepEqual(await headers(), daily);
  assert.equal(await potions.locator('.loot-line').last().locator('span').last().innerText(), '24.0');
  assert.equal(await xpDetail.getAttribute('open'), '');
  assert.equal(await xpDetail.locator('.loot-line span').last().innerText(), singleXp);
  await page.locator('#gather-search').fill('no-such-task');
  await checkRows();
  assert.equal(await page.locator('#gather-results .empty-results').getAttribute('colspan'), '11');
  await page.locator('#gather-search').fill('');
  await selectLanguage(page, 'en');
  assert.deepEqual(await headers(), [
    'Task',
    'XP/day',
    'Income/day',
    'Profit/day',
    'Extra time',
    'Gathering/day',
    'Coins/day',
    'Main items/day',
    'Extra drops/day',
    'Consumables/day',
  ]);
  assert.equal(await page.locator(`#${id}`).getAttribute('open'), '');

  assert.equal(await page.evaluate(() => window.gatherRuns.length), runs);
  results.cases.push(
    'fixed daily bilingual headers, gather counts, empty results and expanded state survive redraw without new Workers',
  );
  const potionId = Number(Object.keys(sample.potionItems)[0]);
  await page.evaluate(async (id) => {
    const service = await import('/src/shared/prices/price-service.js');
    service.setPrice(id, 100000);
  }, potionId);
  const sampleRow = page.locator(`#gather-${sample.jobId}-level`).locator('xpath=ancestor::tr');
  assert.match(await sampleRow.locator('td').nth(3).innerText(), /-/);
  await sampleRow.locator('[data-work-upgrade]').click();
  const pricedUpgrade = page.getByRole('dialog', { name: 'Level-up calculator' });
  const expectedCost = (24 * 100000) / sample.completed;
  const requiredActions = Math.ceil((levelXp(5) * sample.completed) / sample.xp);
  const money = (value) => value.toLocaleString('en', { maximumFractionDigits: 2 });
  assert.equal(
    await pricedUpgrade.locator('[data-upgrade-value="unit-cost"]').innerText(),
    money(expectedCost),
  );
  assert.equal(
    await pricedUpgrade.locator('[data-upgrade-value="cost"]').innerText(),
    money(expectedCost * requiredActions),
  );
  assert.match(await pricedUpgrade.locator('[data-upgrade-value="profit"]').innerText(), /^-/);
  const potionsNeeded = pricedUpgrade.locator('[data-upgrade-materials]');
  assert.deepEqual(await potionsNeeded.locator('dt').allTextContents(), [
    `${translatedItemName(potionId, 'en')} · ${['Normal', 'Uncommon', 'Rare', 'Epic', 'Legendary'][itemTier(potionId)]}`,
  ]);
  assert.deepEqual(await potionsNeeded.locator('dd').allTextContents(), [
    Math.ceil((sample.potionItems[potionId] * requiredActions) / sample.completed).toLocaleString('en'),
  ]);
  assert.doesNotMatch(await pricedUpgrade.innerText(), /Estimated from this simulation’s averages/);
  await page.keyboard.press('Escape');
  await pricedUpgrade.waitFor({ state: 'hidden' });
  assert.equal(await potions.locator('summary [aria-label="Unset price"]').count(), 0);
  assert.match(await potions.locator('.loot-line').last().locator('span').first().innerText(), / 100\.00K$/);
  for (const key of ['profit', 'potionCost']) {
    await page.locator(`[data-gather-sort="${key}"]`).click();
    assert.equal(
      await page.locator(`[data-gather-sort="${key}"]`).locator('xpath=..').getAttribute('aria-sort'),
      'ascending',
    );
  }
  await page.locator('[data-gather-sort="levelReq"]').click();
  await page.evaluate(async (id) => {
    const service = await import('/src/shared/prices/price-service.js');
    service.setPrice(id, 0);
  }, potionId);
  assert.equal(await potions.locator('summary').innerText(), '0');
  assert.match(await potions.locator('.loot-line').last().locator('span').first().innerText(), / 0$/);
  await page.evaluate(async (id) => {
    const service = await import('/src/shared/prices/price-service.js');
    service.setPrice(id, null);
  }, potionId);
  assert.equal(await potions.locator('summary [aria-label="Unset price"]').count(), 1);
  assert.equal(await page.evaluate(() => window.gatherRuns.length), runs);
  results.cases.push(
    'potion pricing updates costs and negative profit; required potions are rounded up and labeled by rarity; no new Workers',
  );

  for (const width of [1440, 390])
    for (const language of ['zh', 'en']) {
      await page.setViewportSize({ width, height: 1000 });
      await selectLanguage(page, language);
      await checkRows();
      assert.equal(
        await xpDetail.locator('.loot-line span').first().innerText(),
        language === 'zh' ? '平均单次经验' : 'Average XP per action',
      );
      assert.equal(await xpDetail.locator('p').count(), 0);
      await page.locator(`#${id}`).evaluate((el) => (el.open = false));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator('#gather-results .gather-table').evaluate((el) => (el.parentElement.scrollLeft = 0));
      await page.locator('#gather-results .gather-table thead').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(directory, `${language}-${width}.png`) });
      await page.locator(`#${id}`).evaluate((el) => (el.open = true));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: path.join(directory, `${language}-${width}-expanded.png`) });
      const upgradeButton = page.locator(`[data-work-upgrade="${sample.jobId}"]`);
      await upgradeButton.click();
      const upgrade = page.getByRole('dialog', {
        name: language === 'zh' ? '升级计算' : 'Level-up calculator',
      });
      assert.equal(await upgrade.locator('[data-upgrade-current-level]').inputValue(), '1');
      assert.equal(await upgrade.locator('[data-upgrade-current-xp]').inputValue(), '0');
      assert.equal(await upgrade.locator('[data-upgrade-target-level]').inputValue(), '5');
      const target = upgrade.locator('[data-upgrade-target-xp]');
      assert.equal(await target.getAttribute('readonly'), '');
      await upgrade.locator('[data-upgrade-target-level]').fill('6');
      assert.equal(await target.inputValue(), levelXp(6).toLocaleString(language === 'zh' ? 'zh-CN' : 'en'));
      const count = Math.ceil((levelXp(6) * sample.completed) / sample.xp);
      assert.equal(
        await upgrade.locator('[data-upgrade-value="count"]').innerText(),
        count.toLocaleString(language === 'zh' ? 'zh-CN' : 'en'),
      );
      assert.ok(
        await upgrade.evaluate(
          (el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().width < innerWidth,
        ),
      );
      await page.screenshot({ path: path.join(directory, `${language}-${width}-upgrade.png`) });
      await page.keyboard.press('Escape');
      await upgrade.waitFor({ state: 'hidden' });
      assert.equal(await upgradeButton.evaluate((el) => el === document.activeElement), true);
      if (width === 390)
        assert.ok(
          await page
            .locator('#gather-results .gather-table')
            .evaluate((el) => el.parentElement.scrollWidth > el.parentElement.clientWidth),
        );
    }
  results.cases.push(
    'Chinese/English desktop and 390px layouts, contained scrolling, and calculator target, XP, estimate, keyboard and focus',
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await selectLanguage(page, 'zh');
  const upgradeButton = page.locator(`[data-work-upgrade="${sample.jobId}"]`);
  const dialog = page.locator('#work-upgrade-dialog');
  assert.equal(await upgradeButton.getAttribute('aria-haspopup'), 'dialog');
  assert.equal(await upgradeButton.getAttribute('aria-controls'), 'work-upgrade-dialog');
  assert.equal(await dialog.evaluate((el) => el.parentElement === document.body), true);
  await upgradeButton.click();
  await page.waitForFunction(() => document.activeElement.matches('[data-upgrade-close]'));
  const bounds = await dialog.boundingBox();
  await page.mouse.move(bounds.x + 25, bounds.y + 25);
  await page.mouse.down();
  await page.mouse.move(2, 2);
  await page.mouse.up();
  assert.equal(await dialog.evaluate((el) => el.open), true);
  const targetLevel = dialog.locator('[data-upgrade-target-level]');
  await targetLevel.fill('6');
  await page.evaluate(async () => {
    const { renderGathering } = await import('/src/pages/gathering/gathering-controls.js');
    renderGathering('zh', { isActive: true });
  });
  assert.equal(await dialog.evaluate((el) => el.open), true);
  assert.equal(await targetLevel.inputValue(), '6');
  assert.equal(await targetLevel.evaluate((el) => el === document.activeElement), true);
  await page.mouse.click(2, 2);
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(
    (key) => document.activeElement.dataset.workUpgrade === key,
    String(sample.jobId),
  );
  await upgradeButton.click();
  assert.equal(await targetLevel.inputValue(), '5');
  const search = page.locator('#gather-search');
  await search.evaluate((el) => {
    el.value = 'no-such-task';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement.id === 'gather-search');
  await search.fill('');
  await page.locator('#craft-nav').click();
  await page.locator('#gather-nav').click();
  await upgradeButton.click();
  await page.goBack();
  await page.waitForURL('**/craft');
  await dialog.waitFor({ state: 'hidden' });
  await page.goForward();
  await page.waitForURL('**/gather');
  assert.equal(await dialog.evaluate((el) => el.open), false);
  results.cases.push(
    'shared dialog mount, close autofocus, drag and backdrop, retained edits on redraw, focus fallback, and history navigation',
  );
  await page.evaluate(() => (window.tableMode = 'wait'));
  await page.locator('#gather-rerun').click();
  await page.waitForFunction(() => window.gatherRuns.at(-1)?.mode === 'wait');
  await checkRows();
  assert.equal(
    await page.locator('#gather-results .gather-table tbody tr').first().locator('td').nth(1).innerText(),
    '…',
  );
  await page
    .locator('#gather-results .gather-table tbody tr')
    .first()
    .locator('td')
    .nth(4)
    .locator('summary')
    .click();
  assert.doesNotMatch(
    await page.locator('#gather-results .gather-table tbody tr').first().locator('td').nth(4).innerText(),
    /采集点|随机种子/,
  );
  await page.locator('#gather-search').fill('no-such-task');
  assert.ok(
    await page.evaluate(() => {
      const input = document.querySelector('#gather-search');
      input.setSelectionRange(2, 5);
      window.gatherRuns.at(-1).worker.onmessage({ data: { progress: { completed: 1, total: 2 } } });
      return (
        document.querySelector('#gather-search') === input &&
        document.activeElement === input &&
        input.selectionStart === 2 &&
        input.selectionEnd === 5 &&
        document.querySelector('.gather-progress').textContent.includes('1/2') &&
        Boolean(document.querySelector('#gather-results .empty-results'))
      );
    }),
  );
  await page.locator('#gather-search').fill('');
  const ime = await context.newCDPSession(page);
  await page.locator('#gather-search').evaluate((input) => {
    window.compositionInput = input;
    window.compositionEvents = [];
    for (const type of ['compositionstart', 'compositionend'])
      input.addEventListener(type, (event) => window.compositionEvents.push(event.type));
  });
  await ime.send('Input.imeSetComposition', { text: 'kuang', selectionStart: 5, selectionEnd: 5 });
  await page.evaluate(() =>
    window.gatherRuns.at(-1).worker.onmessage({ data: { progress: { completed: 2, total: 2 } } }),
  );
  await page.waitForFunction(() => document.querySelector('.gather-progress').textContent.includes('2/2'));
  assert.deepEqual(await page.evaluate(() => window.compositionEvents), ['compositionstart']);
  assert.ok(await page.evaluate(() => document.activeElement === window.compositionInput));
  await ime.send('Input.insertText', { text: '矿' });
  assert.equal(await page.locator('#gather-search').inputValue(), '矿');
  assert.deepEqual(await page.evaluate(() => window.compositionEvents), [
    'compositionstart',
    'compositionend',
  ]);
  await ime.detach();
  await page.locator('#gather-search').fill('');
  results.cases.push('Worker progress preserves the focused task filter and text selection');
  await page.evaluate(() => (window.tableMode = 'error'));
  await page.locator('#gather-rerun').click();
  await page.waitForFunction(() =>
    document.querySelector('.gather-progress').textContent.includes('无法建立采集路线'),
  );
  await checkRows();
  assert.match(
    await page.locator('#gather-results .gather-table tbody tr').first().locator('td').nth(1).innerText(),
    /无法建立采集路线/,
  );
  results.cases.push('controlled waiting and failed Worker rows retain column alignment and site details');
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('dvi-gathering-v1'));
    state.simulationHours = 1;
    localStorage.setItem('dvi-gathering-v1', JSON.stringify(state));
  });
  await page.reload();
  await page.waitForFunction(() => window.gatherRuns.at(-1)?.done);
  await checkRows();
  assert.equal((await headers()).length, 10);
  assert.equal((await headers())[1], '经验/天');
  await page.locator('#gather-search').fill('no-such-task');
  assert.equal(await page.locator('#gather-results .empty-results').getAttribute('colspan'), '11');
  await page.locator('#gather-search').fill('');
  await page.locator('[data-gather-skill="thieving"]').click();
  await page.waitForFunction(() => window.gatherRuns.at(-1)?.done);
  assert.equal(await page.locator('#gather-results td:first-child details').count(), 0);
  results.cases.push('short-duration daily scaling, empty rows and plain thieving names');
  assert.deepEqual(results.errors, []);
  await context.close();
} catch (error) {
  results.errors.push(error.stack ?? String(error));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server?.kill();
  await fs.writeFile(path.join(directory, 'results.json'), JSON.stringify(results, null, 2) + '\n');
}
console.log(JSON.stringify(results, null, 2));
