import { supportDatabase } from '../helpers/support-db.mjs';
import { clickMenu, openMenu, selectLanguage } from '../helpers/sidebar.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { browserPath, json } from '../../scripts/release-common.mjs';

const directory = path.resolve(process.argv[2] ?? '.test-artifacts/appreciation');
await fs.mkdir(directory, { recursive: true });
const socket = net.createServer();
socket.listen(0, '127.0.0.1');
await once(socket, 'listening');
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const result = { cases: [], errors: [] };
const { db, handle } = supportDatabase();
let browser;
try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(([code]) => {
      throw Error(`Server exited: ${code}`);
    }),
  ]);
  const base = `http://127.0.0.1:${port}`;
  browser = await chromium.launch({ headless: true, executablePath: await browserPath() });
  const page = await browser.newPage();
  page.on('pageerror', (error) => result.errors.push(error.message));
  await page.addInitScript(() =>
    localStorage.setItem(
      'dvi-item-prices-v1',
      JSON.stringify({ version: 8, prices: {}, quotes: {}, preferences: { autoImport: false } }),
    ),
  );
  async function checkRanks(expected, gold, silver, bronze) {
    const ranks = page.locator('.support-ranks li span');
    assert.deepEqual((await ranks.allTextContents()).map(Number), expected);
    const colors = await ranks.evaluateAll((items) =>
      items.map((el) => getComputedStyle(el).backgroundColor),
    );
    const palette = [...new Set(colors)];
    assert.equal(palette.length, 4);
    const counts = [gold, silver, bronze, expected.length - gold - silver - bronze];
    assert.deepEqual(
      colors,
      counts.flatMap((count, i) => Array(count).fill(palette[i])),
    );
  }

  let amounts = [13, 12, 12, 10, 9, 8, 7, 6, 5, 4, 4, 2];
  let mode = 'mock',
    requests = 0;
  page.setDefaultTimeout(10000);
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    if (new URL(req.url()).pathname === '/api/support') {
      requests++;
      if (mode === 'error') return route.fulfill({ status: 503 });
      if (mode === 'empty') return route.fulfill({ json: { rows: [] } });
      if (mode === 'mock')
        return route.fulfill({
          json: {
            rows: amounts.map((amount, i) => ({
              nickname: i === 3 ? '<img src=x onerror=alert(1)>' : 'Adventurer ' + (i + 1),
              cents: amount * 100,
            })),
          },
        });
    }
    const response = await handle(
      new Request(req.url(), { method: req.method(), headers: req.headers(), body: req.postData() }),
    );
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    });
  });
  await page.goto(base + '/forecast');
  assert.equal(requests, 0);
  const gameUrl = 'https://deepveinidle.com/?ref=Alice';
  await page.context().route(gameUrl, (route) => route.fulfill({ body: 'Game link fixture' }));
  const imageResponse = await page.request.get(base + '/src/assets/appreciation.jpg');
  assert.equal(imageResponse.headers()['content-type'], 'image/jpeg');
  assert.deepEqual(await imageResponse.body(), await fs.readFile('src/assets/appreciation.jpg'));
  for (const width of [1920, 1441, 1280, 390, 320])
    for (const language of ['zh', 'en']) {
      await page.setViewportSize({ width, height: 900 });
      await selectLanguage(page, language);
      await openMenu(page);
      const sidebar = page.locator('#app-sidebar');
      const button = sidebar.locator('.sidebar-status > #support-nav');
      const gameLink = sidebar.locator('.sidebar-preferences').getByRole('link', { name: 'Deep Vein Idle' });
      assert.equal(await button.count(), 1);

      assert.equal(await button.locator('svg').count(), 1);
      assert.equal(await gameLink.getAttribute('href'), gameUrl);
      assert.equal(await gameLink.getAttribute('target'), '_blank');
      const gameIcon = gameLink.locator('svg.sidebar-icon[aria-hidden="true"]');
      assert.equal(
        await gameIcon.getAttribute('stroke-width'),
        await button.locator('svg').getAttribute('stroke-width'),
      );
      assert.equal(await gameIcon.evaluate((el) => getComputedStyle(el).width), '19px');
      await gameLink.scrollIntoViewIfNeeded();
      const [prices, support, game, picker] = await Promise.all(
        [sidebar.locator('#sidebar-prices'), button, gameLink, sidebar.locator('#language')].map((el) =>
          el.boundingBox(),
        ),
      );
      assert.ok(prices.y + prices.height <= support.y && support.y + support.height <= game.y);
      assert.ok(
        game.x + game.width <= picker.x &&
          Math.abs(game.y + game.height / 2 - picker.y - picker.height / 2) <= 1,
      );
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `${width}/${language}: page overflow`,
      );
      if (width === 390 && language === 'zh') {
        const [popup] = await Promise.all([page.waitForEvent('popup'), gameLink.click()]);
        await popup.waitForLoadState();
        assert.equal(popup.url(), gameUrl);
        await popup.close();
        assert.equal(await page.locator('#sidebar-drawer').isVisible(), false);
      }
      await clickMenu(page, '#support-nav');
      await page.locator('#support-more').waitFor();
      assert.equal(new URL(page.url()).pathname, '/support');
      assert.equal(await page.locator('.support-ranks li').count(), 10);
      assert.equal(await page.locator('.support-ranks img').count(), 0);
      assert.match(await page.locator('.support-hero').innerText(), language === 'zh' ? /奶茶/ : /milk tea/);
      await page.locator('.support-code').evaluate((el) => el.decode());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: path.join(directory, language + '-' + width + '.png'), fullPage: true });
      await page.locator('#support-more').press('Enter');
      assert.equal(await page.locator('.support-ranks li').count(), 12);
      await checkRanks([1, 2, 2, 4, 5, 6, 7, 8, 9, 10, 10, 12], 1, 4, 6);
      if (width === 390 && language === 'zh') {
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.locator('.support-download').click(),
        ]);
        assert.deepEqual(
          await fs.readFile(await download.path()),
          await fs.readFile('src/assets/appreciation.jpg'),
        );
      }
      await page.goBack();
      await page.locator('#forecast-section').waitFor();
      result.cases.push({ language, width });
    }
  amounts = [12, 12, 10, 9, 8, 8, 6, 5, 4, 3, 2];
  await page.goto(base + '/support');
  await page.locator('#support-more').click();
  await checkRanks([1, 1, 3, 4, 5, 5, 7, 8, 9, 10, 11], 2, 4, 4);
  result.cases.push({ ties: [1, 5] });
  mode = 'error';
  await page.route('**/src/assets/appreciation.jpg', (route) => route.abort());
  await page.goto(base + '/support/');
  await page.locator('#support-retry').waitFor();
  await page.locator('#support-image-retry').waitFor();
  await page.unroute('**/src/assets/appreciation.jpg');
  await page.locator('#support-image-retry').click();
  await page.locator('.support-code').evaluate((el) => el.decode());
  mode = 'empty';
  await page.locator('#support-retry').click();
  await page.getByText(/No public contributions|暂无公开记录/).waitFor();
  mode = 'live';
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(base + '/admin');
  await page.locator('#usage-token').fill('test-admin');
  await page.locator('#usage-login button').click();
  for (const [width, language] of [
    [1280, 'zh'],
    [390, 'en'],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await selectLanguage(page, language);
    await page.locator('#tips-tab').click();
    await page.locator('#tip-editor [name=nickname]').waitFor();
    assert.equal(
      await page
        .locator('#tips-panel > button, #tips-panel .usage-period, #tip-editor input[type=checkbox]')
        .count(),
      0,
    );
    assert.equal(await page.locator('#usage-data .usage-period').count(), 3);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('#tip-editor [name=group]').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.name), 'nickname');
    await page.screenshot({ path: path.join(directory, 'admin-' + language + '.png'), fullPage: true });
  }
  const form = page.locator('#tip-editor');
  const records = page.locator('.tip-row');
  async function add(name, amount, count) {
    await form.locator('[name=amount]').fill(amount);
    await form.locator('[name=nickname]').fill(name);
    await form.locator('button').first().click();
    await records.nth(count - 1).waitFor();
  }
  await add('   ', '22.50', 1);
  assert.match(await records.first().innerText(), /Anonymous/);
  await add('Alice', '13.33', 2);
  await add('Bob', '11.00', 3);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: path.join(directory, 'admin.png'), fullPage: true });
  await records.first().locator('[data-edit]').click();
  await form.locator('[name=amount]').fill('10.00');
  await form.locator('button').first().click();
  await records.first().getByText('¥10.00').waitFor();
  await page.locator('.tips-groups summary').click();
  const select = page.locator('.tips-groups select');
  await select.first().selectOption({ index: 1 });
  await select.last().selectOption({ index: 2 });
  page.on('dialog', (dialog) => dialog.accept());
  await page.locator('.tips-groups button').click();
  await page.waitForFunction(() => document.querySelectorAll('#tip-editor [name=group] option').length === 2);
  assert.equal(await records.filter({ hasText: 'Alice' }).count(), 2);
  await records.last().locator('[data-remove]').click();
  await page.waitForFunction(() => document.querySelectorAll('.tip-row').length === 2);
  await page.locator('#usage-tab').click();
  await page.locator('#usage-data').waitFor();
  await page.locator('#tips-tab').click();
  await records.first().waitFor();
  await page.locator('#usage-lock').click();
  assert.equal(await records.count(), 0);
  await page.reload();
  await page.locator('#usage-login').waitFor();
  assert.equal(await page.locator('#tips-tab').isVisible(), false);
  await page.goto(base + '/support');
  await page.getByText('¥23.33', { exact: true }).waitFor();
  assert.equal(await page.locator('.support-ranks li').count(), 1);
  result.cases.push('download, retry, anonymous, create, edit, merge, delete, shared unlock and lock');
  assert.deepEqual(result.errors, []);
  result.status = 'passed';
  console.log(JSON.stringify({ status: result.status, cases: result.cases.length, directory }));
} catch (error) {
  result.status = 'failed';
  result.failure = error.stack;
  throw error;
} finally {
  if (browser) await browser.close();
  db.close();
  server.kill();
  await json(path.join(directory, 'browser.json'), result);
}
