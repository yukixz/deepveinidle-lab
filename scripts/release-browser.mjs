import { clickMenu, selectLanguage } from '../tests/helpers/sidebar.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { pages, json, browserPath } from './release-common.mjs';
import { game, preset } from '../src/shared/combat/model.js';
import { priceDefaults } from '../src/shared/prices/item-prices.js';
import {
  verifyDungeonChinese,
  verifyDungeonEmptyResults,
  verifyDungeonLifecycle,
  verifyDungeonPartyImport,
  verifyDungeonProfitVisibility,
} from './release-dungeon-browser.mjs';
import { analyticsMode, configureAnalytics } from './release-analytics.mjs';

async function mockUsageStats(context, base) {
  const statsUrl = new URL('/api/usage-stats', base);
  await context.route(
    (url) => url.origin === statsUrl.origin && url.pathname === statsUrl.pathname,
    (route) => {
      if (route.request().headers().authorization !== 'Bearer usage-test-key')
        return route.fulfill({ status: 401 });
      const params = new URL(route.request().url()).searchParams;
      if (params.get('name') === 'Missing') return route.fulfill({ json: { rows: [], next: null } });
      if (params.get('before'))
        return route.fulfill({ json: { rows: [{ date: '2026-11-22', sessions: 1 }], next: null } });
      if (params.has('name'))
        return route.fulfill({ json: { rows: [{ date: '2026-11-25', sessions: 2 }], next: '2026-11-25' } });
      return route.fulfill({
        json: {
          date: '2026-11-25',
          today_users: 1,
          today_sessions: 2,
          week_users: 3,
          week_sessions: 4,
          month_users: 5,
          month_sessions: 6,
        },
      });
    },
  );
}

async function verifyAdminAccess(context, base) {
  const url = new URL('/admin/', base).href;
  const statsUrl = new URL('/api/usage-stats', base).href;
  let page = await context.newPage();
  try {
    await page.goto(url);
    assert.equal(page.url(), url);
    await page.locator('#usage-login').waitFor();
    assert.ok(await page.locator('#usage-data').isHidden());
    const unlock = async (token) => {
      await page.locator('#usage-token').fill(token);
      await page.locator('#usage-login button').click();
    };
    await unlock('invalid-key');
    await page.getByText(/访问密钥无效|Invalid access key/).waitFor();
    assert.ok(await page.locator('#usage-lock').isHidden());
    await unlock('usage-test-key');
    await page.locator('#usage-data').waitFor();
    await page.reload();
    await page.locator('#usage-data').waitFor();
    await page.close();
    page = await context.newPage();
    await page.goto(url);
    await page.locator('#usage-data').waitFor();
    await page.locator('#usage-name').fill('Missing');
    await page.locator('#usage-search button').click();
    await page.locator('#usage-empty').waitFor();

    await page.route(statsUrl, (route) => route.fulfill({ status: 401 }));
    await page.reload();
    await page.getByText(/访问密钥无效|Invalid access key/).waitFor();
    assert.ok(await page.locator('#usage-data').isHidden());
    await page.unroute(statsUrl);
    await page.reload();
    await page.locator('#usage-data').waitFor();

    await page.locator('#usage-lock').click();
    assert.ok(await page.locator('#usage-data').isHidden());
    const requests = [];
    page.on('request', (request) => {
      if (request.url() === statsUrl) requests.push(request);
    });
    await page.reload();
    await page.locator('#usage-login').waitFor();
    assert.ok(await page.locator('#usage-lock').isHidden());
    assert.deepEqual(requests, []);
  } finally {
    await page.close();
  }
}

async function verifyCombat(page) {
  assert.equal(await page.locator('#world-bosses').count(), 0);
  await page.waitForFunction(
    (count) =>
      document.querySelectorAll('#rows tr[data-enemy]').length === count &&
      document.querySelector('#simulation-status').hidden &&
      !document.querySelector('#rows .pending'),
    game.monsters.length,
    { timeout: 180000 },
  );
  const failed = await page.locator('#rows').innerText();
  assert.ok(!/Simulation failed|模拟失败/.test(failed), 'Combat row failed');
  assert.equal(await page.locator('#rows tr[data-enemy]').count(), game.monsters.length);
}

export async function verifyBrowser(
  base,
  version,
  directory,
  { analytics = 'live', files, smoke = false } = {},
) {
  analyticsMode(analytics);
  const executablePath = await browserPath(),
    browser = await chromium.launch({ headless: true, executablePath });
  const results = {
    base,
    version,
    browser: browser.version(),
    executablePath,
    cases: [],
    errors: [],
    combat: [],
  };
  const context = await browser.newContext();
  results.analytics = await configureAnalytics(context, analytics);
  for (const path of ['/api/usage', '/api/snapshot'])
    await context.route(new URL(path, base).href, (route) => route.fulfill({ status: 204 }));
  await mockUsageStats(context, base);
  await context.route(new URL('/api/support', base).href, (route) =>
    route.fulfill({
      json: {
        rows: Array.from({ length: 11 }, (_, i) => ({
          nickname: 'Player ' + (i + 1),
          cents: 12000 - i * 1000,
        })),
      },
    }),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => results.errors.push({ type: 'pageerror', message: e.message }));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) results.errors.push({ type: m.type(), message: m.text() });
  });
  const state = preset('ranged');
  state.manual.simulationHours = 1;
  const prices = priceDefaults();
  prices.preferences.autoImport = false;
  await context.addInitScript(
    ({ state, prices }) => {
      localStorage.setItem('dvi-simulator-v1', JSON.stringify({ language: 'zh', state }));
      localStorage.setItem('dvi-item-prices-v1', JSON.stringify(prices));
    },
    { state, prices },
  );
  await fs.mkdir(directory, { recursive: true });
  const settle = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  try {
    if (smoke) {
      await page.goto(new URL('/combat', base).href);
      await page.locator('#combat-section').waitFor();
      assert.equal(await page.locator('.beta').textContent(), version);
      await verifyCombat(page);
      await clickMenu(page, '#enhance-nav');
      await page.locator('#enhance-section').waitFor();
      assert.deepEqual(results.errors, [], 'Browser warnings/errors');
      return { cases: 1, combatTargets: game.monsters.length, analytics: results.analytics };
    }
    const routingPage = await context.newPage();
    await routingPage.setViewportSize({ width: 390, height: 900 });
    await routingPage.addInitScript(() => {
      document.addEventListener('dvi-character-request', (event) => {
        const { action, id } = JSON.parse(event.detail);
        if (action !== 'probe') return;
        document.dispatchEvent(
          new CustomEvent('dvi-character-response', {
            detail: JSON.stringify({ source: 'dvi-character-script', version: '2.4', id }),
          }),
        );
      });
    });
    try {
      const home = await routingPage.goto(new URL('/?unused=1#anchor', base).href);
      assert.equal(home.status(), 200);
      assert.equal(routingPage.url(), new URL('/combat?unused=1#anchor', base).href);
      await routingPage.locator('#combat-section').waitFor({ state: 'visible' });
      await routingPage.locator('#search').fill('route-state');
      assert.equal(await routingPage.locator('.brand-home').getAttribute('href'), '/combat');
      const menu = routingPage.locator('#sidebar-toggle');
      const drawer = routingPage.locator('#sidebar-drawer');
      const mobileNav = routingPage.locator('.mobile-nav');
      const mobileTitle = mobileNav.locator('#mobile-section-title');
      const assertNavAtTop = async () => {
        const box = await mobileNav.boundingBox();
        assert.ok(box && Math.abs(box.y) <= 1, 'Compact navigation must stay at the viewport top');
      };
      const mobileBrandIcon = mobileNav.locator('.mobile-brand-icon');
      const scriptShortcut = mobileNav.locator('#mobile-script');
      const pricesShortcut = mobileNav.locator('#mobile-prices');
      assert.equal(await routingPage.locator('.workspace-header').count(), 0);
      assert.equal(await mobileTitle.textContent(), "Alice's 实验室");
      assert.equal(
        await mobileBrandIcon.getAttribute('src'),
        '/' + files.find((f) => /^assets\/lab-[\w-]+\.svg$/.test(f.path)).path,
      );
      assert.equal(await mobileBrandIcon.getAttribute('alt'), '');
      await mobileBrandIcon.evaluate((image) => image.decode());
      await mobileNav.getByRole('button', { name: '导入脚本 已连接' }).waitFor();
      for (const width of [320, 740, 741, 1000, 390]) {
        await routingPage.setViewportSize({ width, height: 900 });
        const [menuBox, scriptBox, pricesBox] = await Promise.all(
          [menu, scriptShortcut, pricesShortcut].map((button) => button.boundingBox()),
        );
        for (const { width, height } of [menuBox, scriptBox, pricesBox])
          assert.ok(width >= 44 && height >= 44);
        assert.ok(menuBox.x < scriptBox.x && scriptBox.x + scriptBox.width <= pricesBox.x);
        assert.ok(pricesBox.x + pricesBox.width <= width);
        const [iconBox, titleBox] = await Promise.all([
          mobileBrandIcon.boundingBox(),
          mobileTitle.boundingBox(),
        ]);
        assert.equal(iconBox.width, 24);
        assert.equal(iconBox.height, 24);
        assert.ok(
          menuBox.x + menuBox.width <= iconBox.x &&
            iconBox.x + iconBox.width <= titleBox.x &&
            titleBox.x + titleBox.width <= scriptBox.x,
        );
        assert.ok(await mobileTitle.evaluate((title) => title.scrollWidth <= title.clientWidth));

        const scrollTarget = width <= 740 ? 'document' : 'combat-information';
        await routingPage.mouse.move(width - 75, 150);
        await routingPage.mouse.wheel(0, 400);
        await routingPage.waitForFunction((target) => {
          const scroller =
            target === 'document'
              ? document.scrollingElement
              : document.querySelector(`[data-scroll-column="${target}"]`);
          return scroller.scrollTop > 0;
        }, scrollTarget);
        await assertNavAtTop();
        if (width > 740)
          assert.equal(await routingPage.evaluate(() => scrollY), 0, 'Compact layout scrolled the document');
        await routingPage.evaluate(() => {
          document.scrollingElement.scrollTop = 0;
          document.querySelector('[data-scroll-column="combat-information"]').scrollTop = 0;
        });
      }
      await menu.press('Enter');
      assert.equal(await drawer.isVisible(), true);
      await routingPage.waitForFunction(() => document.activeElement.id === 'sidebar-close');
      const closeButton = drawer.getByRole('button', { name: '关闭菜单' });
      const closeBox = await closeButton.boundingBox();
      assert.ok(closeBox.width >= 44 && closeBox.height >= 44);
      assert.ok(await closeButton.evaluate((button) => button.parentElement.classList.contains('brand')));
      await routingPage.mouse.click(380, 200);
      await drawer.waitFor({ state: 'hidden' });
      await routingPage.waitForFunction(() => document.activeElement.id === 'sidebar-toggle');
      await menu.press('Enter');
      const languagePicker = drawer.locator('#language');
      await languagePicker.focus();
      await languagePicker.selectOption('en');
      assert.equal(await drawer.isVisible(), true);
      assert.equal(await routingPage.locator('html').getAttribute('lang'), 'en');
      assert.equal(await mobileTitle.textContent(), 'Alice’s Lab');
      await routingPage.waitForFunction(() => document.activeElement.id === 'language');
      await routingPage.locator('#sidebar-close').click();
      await mobileNav.getByRole('button', { name: 'Game data import script Connected' }).waitFor();
      await menu.press('Enter');
      await languagePicker.selectOption('zh');
      await routingPage.locator('#sidebar-close').click();
      await clickMenu(routingPage, '#sidebar-script');
      const script = routingPage.locator('#script-connection-dialog');
      await script.waitFor();
      assert.equal(await drawer.isVisible(), false);
      assert.equal(
        await script.locator('[data-script-indicator]').getAttribute('data-connection-state'),
        'ready',
      );
      assert.equal(
        await routingPage
          .locator('#sidebar-script [data-script-indicator]')
          .getAttribute('data-connection-state'),
        'ready',
      );
      assert.equal(await script.locator('a[href="/src/character-import.user.js"]').count(), 1);
      assert.equal(routingPage.url(), new URL('/combat?unused=1#anchor', base).href);
      await routingPage.keyboard.press('Escape');
      await script.waitFor({ state: 'hidden' });
      await routingPage.waitForFunction(() => document.activeElement.id === 'sidebar-toggle');
      await clickMenu(routingPage, '#sidebar-prices');
      await routingPage.locator('#price-close').click();
      await routingPage.waitForFunction(() => document.activeElement.id === 'sidebar-toggle');
      await routingPage.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
      const bottom = await routingPage.evaluate(() => scrollY);
      assert.ok(bottom > 0);
      await assertNavAtTop();
      const clickAtTop = async (button) => {
        const { x, y, width, height } = await button.boundingBox();
        await routingPage.mouse.click(x + width / 2, y + height / 2);
      };
      await clickAtTop(menu);
      await drawer.waitFor();
      await routingPage.keyboard.press('Escape');
      await routingPage.waitForFunction(() => document.activeElement.id === 'sidebar-toggle');
      assert.equal(await routingPage.evaluate(() => scrollY), bottom);
      await clickAtTop(scriptShortcut);
      await script.waitFor();
      await routingPage.keyboard.press('Escape');
      await routingPage.waitForFunction(() => document.activeElement.id === 'mobile-script');
      assert.equal(await routingPage.evaluate(() => scrollY), bottom);
      await clickAtTop(pricesShortcut);
      await routingPage.locator('#price-close').click();
      await routingPage.waitForFunction(() => document.activeElement.id === 'mobile-prices');
      assert.equal(await routingPage.evaluate(() => scrollY), bottom);
      assert.equal(await routingPage.locator('#search').inputValue(), 'route-state');
      await clickMenu(routingPage, '#gather-nav');
      await routingPage.locator('#gather-section').waitFor({ state: 'visible' });
      assert.equal(await mobileTitle.textContent(), "Alice's 实验室");
      await clickMenu(routingPage, '.brand-home');
      assert.equal(routingPage.url(), new URL('/combat', base).href);
      assert.equal(await routingPage.locator('#search').inputValue(), 'route-state');
      await routingPage.goBack();
      await routingPage.locator('#gather-section').waitFor({ state: 'visible' });
      assert.equal(await mobileTitle.textContent(), "Alice's 实验室");
      await routingPage.goForward();
      await routingPage.locator('#combat-section').waitFor({ state: 'visible' });
      assert.equal(await mobileTitle.textContent(), "Alice's 实验室");
      assert.equal(await routingPage.locator('#search').inputValue(), 'route-state');

      const missing = '/release-unknown-page/nested/?unused=1#anchor';
      const response = await routingPage.goto(new URL(missing, base).href);
      assert.equal(response.status(), 404);
      assert.equal(routingPage.url(), new URL(missing, base).href);
      await routingPage.getByRole('heading', { name: '404 · 页面未找到' }).waitFor({ state: 'visible' });
      assert.ok(await routingPage.evaluate(() => document.documentElement.scrollWidth === innerWidth));
      await routingPage.keyboard.press('Tab');
      const recovery = routingPage.getByRole('link', { name: /返回实验室首页/ });
      assert.ok(await recovery.evaluate((link) => link === document.activeElement));
      await routingPage.keyboard.press('Enter');
      await routingPage.locator('#combat-section').waitFor({ state: 'visible' });
      assert.equal(routingPage.url(), new URL('/combat', base).href);

      const historyPath = '/release-unknown-history?unused=1#anchor',
        historyUrl = new URL(historyPath, base).href;
      await routingPage.evaluate((path) => {
        history.pushState(null, '', path);
        history.pushState(null, '', '/combat');
      }, historyPath);
      const historyResponse = routingPage.waitForResponse(
        (response) => response.url() === historyUrl.split('#')[0] && response.request().isNavigationRequest(),
      );
      await routingPage.goBack();
      assert.equal((await historyResponse).status(), 404);
      await routingPage.getByRole('heading', { name: '404 · 页面未找到' }).waitFor({ state: 'visible' });
      assert.equal(routingPage.url(), historyUrl);
      await routingPage.goForward();
      await routingPage.locator('#combat-section').waitFor({ state: 'visible' });
      await routingPage.setViewportSize({ width: 1001, height: 900 });
      assert.equal(await mobileNav.isVisible(), false);
      const sidebar = routingPage.locator('#app-sidebar');
      const collapse = routingPage.locator('#app > #sidebar-collapse');
      const sidebarWidth = () => sidebar.evaluate((el) => el.getBoundingClientRect().width);
      assert.equal(await sidebarWidth(), 216);
      await routingPage.setViewportSize({ width: 1280, height: 900 });
      assert.equal(await sidebar.locator('.section-nav a svg').count(), 9);
      await clickMenu(routingPage, '#dungeon-nav');
      assert.equal(new URL(routingPage.url()).pathname, '/dungeon');
      assert.equal(await sidebar.locator('#dungeon-nav').getAttribute('aria-current'), 'page');
      await routingPage.goBack();
      await routingPage.locator('#combat-section').waitFor({ state: 'visible' });
      await collapse.press('Enter');
      assert.equal(await sidebarWidth(), 64);
      assert.equal(await collapse.getAttribute('aria-expanded'), 'false');
      await clickMenu(routingPage, '#forecast-nav');
      await selectLanguage(routingPage, 'en');
      assert.equal(await sidebarWidth(), 64);
      assert.equal(await sidebar.locator('#forecast-nav').getAttribute('aria-current'), 'page');
      await collapse.press('Enter');
      assert.equal(await sidebarWidth(), 216);
      for (const width of [320, 390, 740, 741, 1000]) {
        await routingPage.setViewportSize({ width, height: 900 });
        const filter = routingPage.locator('#forecast-content [data-forecast-filter]').first();
        await filter.evaluate((button) => button.scrollIntoView({ block: 'start' }));
        assert.ok((await routingPage.evaluate(() => scrollY)) > 0);
        await assertNavAtTop();
        assert.ok((await filter.boundingBox()).y >= (await mobileNav.boundingBox()).height - 1);
        await routingPage.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
        await assertNavAtTop();
      }
      results.routing = { home: true, navigation: true, notFound: true, history: true, sidebarDialogs: true };
    } finally {
      await routingPage.close();
    }
    await verifyDungeonProfitVisibility(page, base);
    results.dungeonProfitVisibility = 'passed';
    await page.goto(new URL('/combat', base).href, { waitUntil: 'load' });
    for (const width of [1280, 390])
      for (const language of ['zh', 'en']) {
        await page.setViewportSize({ width, height: 900 });
        await selectLanguage(page, language);
        for (const id of pages) {
          if (['debug', 'dungeon', 'admin'].includes(id)) {
            await page.goto(new URL('/' + id, base).href, { waitUntil: 'load' });
            await selectLanguage(page, language);
          } else await clickMenu(page, `#${id}-nav`);
          await page.locator(`#${id}-section`).waitFor({ state: 'visible' });
          if (id === 'boss-feed') await page.locator('#boss-feed-comparison-title').waitFor();
          if (id === 'debug') {
            await page.locator('#debug-export-config').waitFor();
            assert.equal(await page.locator('#debug-section input[type=file]').count(), 0);
            assert.equal(await page.locator('#debug-section input[type=checkbox]').count(), 0);
          }
          if (id === 'dungeon') {
            assert.equal(new URL(page.url()).pathname, '/dungeon');
            assert.equal(await page.locator('#dungeon-nav').getAttribute('aria-current'), 'page');
            assert.equal(await page.locator('#dungeon-nav + #boss-feed-nav').count(), 1);
            await verifyDungeonEmptyResults(page, language);
            if (width === 1280 && language === 'zh')
              assert.equal(await page.locator('#dungeon-runs').inputValue(), '100');
            assert.equal(await page.locator('[data-dungeon-member]').count(), 5);
            if (language === 'zh') await verifyDungeonChinese(page);
            await page.locator('[data-dungeon-member="3"]').click();
            assert.equal(
              await page
                .locator('[data-dungeon-field="path"] option[value="smith"]')
                .evaluate((option) => option.disabled),
              true,
            );
            await page.selectOption('[data-dungeon-field="path"]', 'alchemist');
            assert.equal(await page.locator('[data-dungeon-gear="gear.flask.id"]').count(), 1);
            await page.selectOption('[data-dungeon-field="path"]', 'quartermaster');
            await page.fill('[data-dungeon-field="runs"]', '10');
            await page.locator('#dungeon-start').click();
            await page.locator('#dungeon-outcome .stat').first().waitFor();
            await page.waitForFunction(() =>
              document.querySelector('#dungeon-progress-text').textContent.includes('10 / 10'),
            );
            const cards = page.locator('#dungeon-outcome .stat');
            assert.equal(await cards.count(), 7);
            const uncertaintyIsInline = await cards
              .first()
              .locator('strong')
              .evaluate((value) => {
                const range = document.createRange();
                range.selectNode(value.firstChild);
                const percent = range.getBoundingClientRect();
                const uncertainty = value.querySelector('small').getBoundingClientRect();
                return (
                  uncertainty.left >= percent.right - 1 &&
                  uncertainty.bottom > percent.top &&
                  uncertainty.top < percent.bottom
                );
              });
            assert.ok(
              uncertaintyIsInline,
              'Dungeon clear uncertainty should appear to the right of the percentage on the same line',
            );
            for (const [label, value] of language === 'zh'
              ? [
                  ['每天通关次数', '0.0'],
                  ['每人每天宝箱', '0.0'],
                  ['每人每次遗物', '0.00'],
                  ['每人每天遗物', '0.0'],
                ]
              : [
                  ['Clears per day', '0.0'],
                  ['Chests per player per day', '0.0'],
                  ['Relics per player per run', '0.00'],
                  ['Relics per player per day', '0.0'],
                ]) {
              assert.equal(await cards.filter({ hasText: label }).locator('strong').textContent(), value);
            }
            assert.equal(await page.locator('.dungeon-observation-table').count(), 4);
            assert.equal(
              await page
                .getByRole('table', { name: language === 'zh' ? '战斗贡献' : 'Fighter contributions' })
                .locator('tbody tr')
                .count(),
              3,
            );
            assert.equal(
              await page
                .getByRole('table', { name: language === 'zh' ? '后勤贡献' : 'Skiller contributions' })
                .locator('tbody tr')
                .count(),
              2,
            );
            await page
              .getByText(language === 'zh' ? '战斗成员全倒' : 'All fighters down', { exact: true })
              .first()
              .waitFor();
            if (language === 'zh')
              assert.doesNotMatch(await page.locator('#dungeon-outcome').innerText(), /[A-Za-z]/);
          }
          if (id === 'support') {
            await page.locator('.support-code').evaluate((image) => image.decode());
            await page.locator('#support-more').waitFor();
            assert.equal(await page.locator('.support-ranks li').count(), 10);
            assert.match(
              await page.locator('.support-hero').innerText(),
              language === 'zh' ? /奶茶/ : /milk tea/,
            );
          }
          if (id === 'admin') {
            assert.equal(
              await page.locator('#admin-page-title').textContent(),
              language === 'zh' ? '管理' : 'Admin',
            );
            assert.equal(await page.locator('.section-nav a[href="/admin"]').count(), 0);
            await page.locator('#usage-token').fill('usage-test-key');
            await page.locator('#usage-login button').click();
            await page.locator('#usage-data').waitFor();
            assert.deepEqual(await page.locator('#usage-data [data-count]').allTextContents(), [
              '1',
              '2',
              '3',
              '4',
              '5',
              '6',
            ]);
            await page.locator('#usage-name').fill('Alice');
            await page.locator('#usage-search button').click();
            await page.locator('#usage-more').click();
            await page.locator('#usage-table tbody tr').nth(1).waitFor();
            assert.equal(await page.locator('#usage-table tbody tr').count(), 2);
          }
          await settle();
          assert.equal(new URL(page.url()).pathname, '/' + id, 'Navigation did not preserve path');
          assert.equal(await page.locator('.beta').textContent(), version, 'UI version mismatch');
          assert.equal(
            await page.locator('html').getAttribute('lang'),
            language === 'zh' ? 'zh-CN' : 'en',
            'Language mismatch',
          );
          const oneColumn = [
            'combat',
            'gather',
            'craft',
            'alchemy',
            'enhance',
            'mastery',
            'boss-feed',
          ].includes(id);
          const configured = oneColumn || id === 'dungeon';
          const layout = await page.evaluate((id) => {
            const root = document.documentElement,
              section = document.getElementById(id + '-section');
            const right = section.querySelector('[data-scroll-column$="-information"]');
            const build = section.querySelector('.character-build');
            const resultSettings = ['combat', 'gather', 'craft', 'alchemy', 'boss-feed'].includes(id);
            const panel = resultSettings
              ? section.querySelector('.enemies')
              : id === 'enhance'
                ? section.querySelector('.enhance-equipment')
                : section.querySelector('#mastery-optimizer');
            const rect = (element) => element.getBoundingClientRect();
            const dungeonPanels =
              id === 'dungeon'
                ? [
                    build,
                    section.querySelector('#dungeon-check'),
                    section.querySelector('#dungeon-settings'),
                    section.querySelector('#dungeon-outcome').closest('section'),
                    section.querySelector('#dungeon-costs').closest('section'),
                  ]
                : null;
            const dungeonFields =
              id === 'dungeon'
                ? [...section.querySelectorAll('#dungeon-settings .potion input')].map(rect)
                : null;
            return {
              width: root.scrollWidth,
              bodyHeight: root.scrollHeight,
              height: innerHeight,
              single: document.getElementById('app').classList.contains('single-scroll'),
              rightOverflow: right ? getComputedStyle(right).overflowY : null,
              footerInRight: right?.contains(document.querySelector('.project-footer')),
              dungeonStack: dungeonPanels?.every((panel, index) => {
                if (!right?.contains(panel)) return false;
                const first = rect(dungeonPanels[0]),
                  current = rect(panel);
                return (
                  Math.abs(current.left - first.left) < 1 &&
                  Math.abs(current.width - first.width) < 1 &&
                  (index === 0 || rect(dungeonPanels[index - 1]).bottom <= current.top)
                );
              }),
              dungeonFieldsAligned:
                dungeonFields?.length === 2 &&
                dungeonFields.every(
                  (field, index) =>
                    Math.abs(field.width - dungeonFields[0].width) < 1 &&
                    Math.abs(field.top - dungeonFields[0].top) < 1 &&
                    (index === 0 || dungeonFields[index - 1].right < field.left),
                ),
              characterLayout:
                build && panel
                  ? {
                      hasSidebar: Boolean(section.querySelector('.config-column')),
                      settingsReady:
                        resultSettings || id === 'enhance'
                          ? (['combat', 'gather', 'craft'].includes(id)
                              ? ['simulation', 'prices']
                              : ['prices']
                            ).every((kind) => {
                              const toggle = panel.querySelector('#' + id + '-' + kind + '-title');
                              return (
                                toggle?.closest('.result-panel-heading') &&
                                toggle.getAttribute('aria-expanded') === 'false' &&
                                panel.querySelector('#' + toggle.getAttribute('aria-controls'))?.hidden
                              );
                            })
                          : panel.matches('details:not([open])'),
                      aligned:
                        id === 'enhance' && rect(build.parentElement).width >= 800
                          ? Math.abs(rect(build).top - rect(panel).top) < 1 &&
                            rect(build).right < rect(panel).left &&
                            Math.abs(rect(build).width * 2 - rect(panel).width) < 1
                          : Math.abs(rect(build).width - rect(panel).width) < 1 &&
                            Math.abs(rect(build).left - rect(panel).left) < 1 &&
                            rect(build).bottom <= rect(panel).top,
                      ordered:
                        id === 'mastery'
                          ? build.previousElementSibling?.matches('.page-heading') &&
                            panel.previousElementSibling === build &&
                            panel.nextElementSibling.id === 'mastery-summary'
                          : resultSettings
                            ? rect(section.querySelector('.stats,.boss-attribute-grid')).bottom <=
                                rect(build).top && rect(build).bottom <= rect(panel).top
                            : panel.previousElementSibling === build,
                      tools:
                        !!build.querySelector('.character-import-tools .character-import-action') &&
                        !!build.querySelector('.character-import-tools [data-character-update="config"]'),
                      settingsOnRight:
                        Math.abs(
                          rect(build.querySelector('.character-settings summary')).right -
                            rect(build.querySelector('.character-build-heading')).right,
                        ) < 1,
                      equipment: build.querySelectorAll('.character-equipment .gear-row').length,
                      pairs: [...build.querySelectorAll('.character-skill')].every((pair) => {
                        const label = pair.querySelector(
                          ['boss-feed', 'alchemy'].includes(id) ? '.character-skill-label' : 'button',
                        );
                        const input = pair.querySelector('input');
                        return label && input && rect(label).right < rect(input).left;
                      }),
                    }
                  : null,
            };
          }, id);
          assert.ok(layout.width <= width, `${id} ${language} ${width}: horizontal overflow`);
          assert.equal(layout.single, configured);
          if (id === 'dungeon') {
            assert.equal(
              layout.dungeonStack,
              true,
              'Dungeon panels should share one column in character, party check, settings, results, cost order',
            );
            assert.equal(
              layout.dungeonFieldsAligned,
              true,
              'Dungeon simulation options should share one row in two equally wide columns',
            );
          }
          if (configured && width > 740) {
            assert.equal(layout.rightOverflow, 'auto');
            assert.equal(layout.footerInRight, true);
            assert.ok(layout.bodyHeight <= layout.height + 1, 'Desktop body should not scroll');
          }
          if (configured && width <= 740) assert.notEqual(layout.rightOverflow, 'auto');
          if (oneColumn) {
            const build = layout.characterLayout;
            assert.ok(
              build &&
                !build.hasSidebar &&
                build.settingsReady &&
                build.aligned &&
                build.ordered &&
                build.tools &&
                build.settingsOnRight &&
                build.pairs,
              `${id} ${language} ${width}: character or settings layout ${JSON.stringify(build)}`,
            );
            assert.equal(
              build.equipment,
              { combat: 9, gather: 11, craft: 12, alchemy: 3, 'boss-feed': 8 }[id] ?? 0,
            );
          }
          if (configured && width > 740) {
            const right = page.locator(`[data-scroll-column="${id}-information"]`);
            await right.evaluate((e) => (e.scrollTop = 0));
            await right.hover();
            await right.focus();
            // Import status can add a line after End. Retry only for changed geometry.
            let atBottom = false;
            for (let attempt = 0; attempt < 3 && !atBottom; attempt++) {
              const size = await right.evaluate((e) => ({ height: e.scrollHeight, client: e.clientHeight }));
              const needsScroll = await right.evaluate(
                (e) => Math.abs(e.scrollTop - Math.max(0, e.scrollHeight - e.clientHeight)) > 1,
              );
              if (needsScroll)
                await right.evaluate((e) => {
                  e.dataset.releaseKeyEnded = 'false';
                  e.addEventListener(
                    'scrollend',
                    () => {
                      e.dataset.releaseKeyEnded = 'true';
                    },
                    { once: true },
                  );
                });
              await page.keyboard.press('End');
              if (needsScroll) {
                await page.waitForFunction(
                  (id) =>
                    document.querySelector(`[data-scroll-column="${id}-information"]`).dataset
                      .releaseKeyEnded === 'true',
                  id,
                );
                await right.evaluate((e) => {
                  delete e.dataset.releaseKeyEnded;
                });
              }
              await page.waitForFunction(
                ({ id, size }) => {
                  const e = document.querySelector(`[data-scroll-column="${id}-information"]`);
                  return (
                    Math.abs(e.scrollTop - Math.max(0, e.scrollHeight - e.clientHeight)) <= 1 ||
                    e.scrollHeight !== size.height ||
                    e.clientHeight !== size.client
                  );
                },
                { id, size },
              );
              atBottom = await right.evaluate(
                (e) => Math.abs(e.scrollTop - Math.max(0, e.scrollHeight - e.clientHeight)) <= 1,
              );
            }
            assert.ok(atBottom, `${id}: keyboard End did not reach the column bottom`);
            assert.ok(
              await page
                .locator('.project-footer')
                .evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight + 1),
              'Footer is not reachable',
            );
            // Switching away/back and redrawing language must retain the main scroll position.
            const requestedTop = await right.evaluate((e) => {
              const target = Math.min(120, (e.scrollHeight - e.clientHeight) / 2);
              e.dataset.releaseScrollEnded = String(Math.abs(e.scrollTop - target) <= 1);
              e.addEventListener(
                'scrollend',
                () => {
                  e.dataset.releaseScrollEnded = 'true';
                },
                { once: true },
              );
              e.scrollTop = target;
              return target;
            });
            // Wait for the native input animation to end, not a transient target crossing.
            await page.waitForFunction(
              ({ id, target }) => {
                const e = document.querySelector(`[data-scroll-column="${id}-information"]`);
                return e.dataset.releaseScrollEnded === 'true' && Math.abs(e.scrollTop - target) <= 1;
              },
              { id, target: requestedTop },
            );
            await right.evaluate((e) => {
              delete e.dataset.releaseScrollEnded;
            });
            await settle();
            const before = await right.evaluate((e) => e.scrollTop);
            const other = id === 'combat' ? 'enhance' : 'combat';
            await clickMenu(page, `#${other}-nav`);
            if (id === 'dungeon') await page.goBack();
            else await clickMenu(page, `#${id}-nav`);
            await settle();
            assert.ok(
              Math.abs((await right.evaluate((e) => e.scrollTop)) - before) <= 1,
              `Page switch lost scroll position: ${id}, before ${before}, after ${await right.evaluate((e) => e.scrollTop)}`,
            );
            await selectLanguage(page, language === 'zh' ? 'en' : 'zh');
            await selectLanguage(page, language);
            await settle();
            assert.ok(
              Math.abs((await right.evaluate((e) => e.scrollTop)) - before) <= 1,
              'Language redraw lost scroll position',
            );
          }
          results.cases.push({
            page: id,
            language,
            width,
            status: 'passed',
            layout,
          });
          if (id === 'admin') await page.locator('#usage-lock').click();
        }
        await clickMenu(page, '#combat-nav');
        await verifyCombat(page);
        results.combat.push({ language, width, targets: game.monsters.length, status: 'passed' });
      }
    const prices = files.find((f) => /^assets\/prices-[\w-]+\.js$/.test(f.path));
    assert.ok(prices, 'Missing price service entry');
    await verifyDungeonLifecycle(page, base, '/' + prices.path);
    results.dungeonLifecycle = 'passed';
    await verifyDungeonPartyImport(page, base);
    results.dungeonPartyImport = 'passed';
    await verifyAdminAccess(context, base);
    results.adminAccess = 'passed';
    assert.equal(results.cases.length, pages.length * 4);
    assert.deepEqual(results.errors, [], 'Browser warnings/errors');
    return {
      cases: results.cases.length,
      routing: results.routing,
      combatTargets: game.monsters.length,
      browser: results.browser,
      executablePath,
      analytics: results.analytics,
    };
  } catch (error) {
    results.failure = error.message;
    results.failureLayout = await page
      .evaluate(() => ({
        active: document.activeElement?.outerHTML.slice(0, 300),
        columns: [...document.querySelectorAll('[data-scroll-column]')]
          .filter((e) => !e.closest('[hidden]'))
          .map((e) => ({
            column: e.dataset.scrollColumn,
            top: e.scrollTop,
            height: e.scrollHeight,
            client: e.clientHeight,
          })),
      }))
      .catch(() => null);
    await page
      .screenshot({ path: path.join(directory, 'browser-failure.png'), fullPage: true })
      .catch((e) => results.errors.push({ type: 'screenshot', message: e.message }));
    throw error;
  } finally {
    await browser.close();
    if (results.failure) await json(path.join(directory, 'browser.json'), results);
  }
}
