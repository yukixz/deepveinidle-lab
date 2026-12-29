import { openPriceSettings, openSimulationSettings } from '../helpers/simulation-settings.mjs';
import { clickMenu } from '../helpers/sidebar.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { browserPath } from '../../scripts/release-common.mjs';
import { priceDefaults } from '../../src/shared/prices/item-prices.js';
import { enhancementDefaults, enhancementStorageKey } from '../../src/shared/enhancement/enhancement.js';
import { levelXp } from '../../src/upstream.js';
const directory = path.resolve(process.argv[2] ?? '.test-artifacts/price-refactor/protocol');
await fs.mkdir(directory, { recursive: true });
const results = { cases: [], errors: [] };
let server, browser;
try {
  const socket = net.createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  server = spawn(process.execPath, ['scripts/serve.mjs'], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await once(server.stdout, 'data');
  const base = `http://127.0.0.1:${port}`;
  browser = await chromium.launch({ headless: true, executablePath: await browserPath() });
  const modalContext = await browser.newContext({ viewport: { width: 600, height: 900 } });
  const modalPage = await modalContext.newPage();
  modalPage.on('pageerror', (error) => results.errors.push(error.message));
  const modalPrices = priceDefaults();
  modalPrices.preferences.autoImport = false;
  await modalContext.addInitScript((prices) => {
    localStorage.setItem('dvi-item-prices-v1', JSON.stringify(prices));
    localStorage.setItem('dvi-gathering-v1', JSON.stringify({ simulationHours: 1, hotSetting: 'off' }));
  }, modalPrices);
  await modalPage.goto(base + '/combat');
  await clickMenu(modalPage, '#gather-nav');
  const quoteDialog = modalPage.locator('#item-prices-dialog'),
    priceSearch = quoteDialog.locator('#price-search');
  await modalPage.locator('#mobile-prices').click();
  await modalPage.waitForFunction(() => document.activeElement.id === 'price-close');
  await priceSearch.fill('Copper');
  await priceSearch.evaluate((input) => input.setSelectionRange(2, 4));
  await modalPage.evaluate(async () => {
    const { setPrice } = await import('/src/shared/prices/price-service.js');
    setPrice(1, 42);
  });
  assert.ok(
    await priceSearch.evaluate(
      (input) =>
        input === document.activeElement &&
        input.value === 'Copper' &&
        input.selectionStart === 2 &&
        input.selectionEnd === 4,
    ),
  );
  await modalPage.keyboard.press('Escape');
  await quoteDialog.waitFor({ state: 'hidden' });
  await modalPage.waitForFunction(() => document.activeElement.id === 'mobile-prices');
  await openPriceSettings(modalPage, 'gather');
  const quoteOpener = modalPage.locator('#gather-prices-panel [data-open-global-prices]');
  assert.equal(await quoteOpener.getAttribute('aria-haspopup'), 'dialog');
  assert.equal(await quoteOpener.getAttribute('aria-controls'), 'item-prices-dialog');
  await quoteOpener.click();
  await modalPage.waitForFunction(() => document.activeElement.id === 'price-close');
  await priceSearch.fill('Copper');
  await modalPage.evaluate(async () => {
    const { setPrice } = await import('/src/shared/prices/price-service.js');
    setPrice(1, 43);
  });
  await priceSearch.blur();
  // The input already exists. Wait for the focusout refresh scheduled on the next frame.
  await modalPage.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  assert.equal(await quoteDialog.locator('[data-price-value="1"]').inputValue(), '43');
  await quoteDialog.locator('#price-close').click();
  await modalPage.waitForFunction(() =>
    document.activeElement.matches('#gather-prices-panel [data-open-global-prices]'),
  );
  await modalPage.keyboard.press('Escape');
  await modalPage.locator('#gather-prices-panel').waitFor({ state: 'hidden' });
  results.cases.push(
    'global quotes keep draft, selection and focus through price updates; Escape returns to either opener; deferred data appears after editing',
  );

  const modals = [
    [
      'work-upgrade-dialog',
      '[data-upgrade-close]',
      () => modalPage.locator('#gather-results [data-work-upgrade]:enabled').first().click(),
    ],
    ['script-connection-dialog', 'button[autofocus]', () => modalPage.locator('#mobile-script').click()],
    ['item-prices-dialog', '#price-close', () => modalPage.locator('#mobile-prices').click()],
  ];
  const dimensions = (element) => {
    const { width, maxHeight, padding, overflow } = getComputedStyle(element);
    return { width, maxHeight, padding, overflow };
  };
  let sharedDimensions;
  for (const [id, close, open] of modals) {
    await open();
    const dialog = modalPage.locator('#' + id);
    await dialog.waitFor({ state: 'visible' });
    await modalPage.waitForFunction(
      (selector) => document.activeElement.matches(selector),
      `#${id} ${close}`,
    );
    const actual = await dialog.evaluate(dimensions);
    sharedDimensions ??= actual;
    assert.deepEqual(actual, sharedDimensions);
    await modalPage.goBack();
    await modalPage.waitForURL('**/combat');
    await dialog.waitFor({ state: 'hidden' });
    await modalPage.goForward();
    await modalPage.waitForURL('**/gather');
  }
  const drawer = modalPage.locator('#sidebar-drawer');
  await modalPage.locator('#sidebar-toggle').click();
  await drawer.waitFor({ state: 'visible' });
  await modalPage.waitForFunction(() => document.activeElement.id === 'sidebar-close');
  const drawerBounds = await drawer.boundingBox();
  await modalPage.mouse.move(drawerBounds.x + 40, drawerBounds.y + 80);
  await modalPage.mouse.down();
  await modalPage.mouse.move(590, 400);
  await modalPage.mouse.up();
  assert.equal(await drawer.isVisible(), true);
  await modalPage.mouse.click(590, 400);
  await drawer.waitFor({ state: 'hidden' });
  await modalPage.waitForFunction(() => document.activeElement.id === 'sidebar-toggle');
  await modalPage.locator('#sidebar-toggle').click();
  await modalPage.goBack();
  await modalPage.waitForURL('**/combat');
  await drawer.waitFor({ state: 'hidden' });
  results.cases.push(
    'centered dialogs share autofocus and 600px dimensions; dialogs and drawer close on history navigation; drawer uses shared backdrop gestures',
  );
  await modalContext.close();
  const hasSimulationSettings = (route) => route !== 'enhance' && route !== 'boss-feed';
  for (const language of ['zh', 'en'])
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 960 } }),
        page = await context.newPage();
      page.on('pageerror', (e) => results.errors.push(e.message));
      const enhanceLayout = page.locator('.enhance-config-layout');
      async function checkEnhanceLayout(split) {
        assert.ok(
          await enhanceLayout.evaluate((layout, split) => {
            const [roleForm, equipmentForm] = layout.children;
            const role = roleForm.getBoundingClientRect(),
              equipment = equipmentForm.getBoundingClientRect();
            const results = document.getElementById('enhance-results').getBoundingClientRect();
            const close = (a, b) => Math.abs(a - b) < 1;
            const aligned = split
              ? close(role.top, equipment.top) &&
                role.right < equipment.left &&
                close(equipment.width, 2 * role.width)
              : close(role.left, equipment.left) &&
                close(role.width, equipment.width) &&
                role.bottom < equipment.top;
            return (
              aligned &&
              close(results.left, role.left) &&
              close(results.right, equipment.right) &&
              results.top >= Math.max(role.bottom, equipment.bottom)
            );
          }, split),
          `enhancement ${language} ${width}, split=${split}`,
        );
      }
      const checkConfiguration = async (route) => {
        const character = page.locator(`#${route}-character-panel`);
        const section = page.locator(`#${route}-section`);
        assert.equal(
          await section.locator('a[href="/src/character-import.user.js"],[data-script-indicator]').count(),
          0,
        );
        assert.ok(!(await character.evaluate((el) => el.matches('details'))));
        if (route === 'mastery')
          assert.equal(
            await section
              .locator('.page-heading + #mastery-character-panel + #mastery-optimizer + #mastery-summary')
              .count(),
            1,
          );
        else {
          const heading = section.locator('.result-panel-heading');
          const button = heading.locator(`#${route}-prices-title`);
          assert.equal(await button.innerText(), language === 'zh' ? '物品价格' : 'Item prices');
          assert.equal(
            await heading.locator('.result-settings-buttons > button[aria-controls]').count(),
            hasSimulationSettings(route) ? 2 : 1,
          );
          assert.ok(
            await heading.evaluate(
              (el) =>
                Math.abs(
                  el.lastElementChild.getBoundingClientRect().right -
                    (el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight)),
                ) < 2,
            ),
          );
          if (route === 'enhance') {
            assert.equal(
              await heading.locator('h2').innerText(),
              language === 'zh' ? '强化配置' : 'Enhancement settings',
            );
            assert.ok(
              await button.evaluate(
                (el) =>
                  el.getBoundingClientRect().right <=
                  document.getElementById('enhance-equipment-reset').getBoundingClientRect().left,
              ),
            );
            await checkEnhanceLayout(width === 1280);
          }
        }
        await character.locator('.character-settings summary').click();
        assert.equal(
          await character.locator(route === 'combat' ? '#reset' : `#${route}-reset`).isVisible(),
          true,
        );
        await character.locator('.character-settings summary').click();
      };
      const prices = priceDefaults();
      prices.preferences.autoImport = false;
      await context.addInitScript(
        ({ language, prices }) => {
          if (!localStorage.getItem('dvi-simulator-v1'))
            localStorage.setItem('dvi-simulator-v1', JSON.stringify({ language }));
          if (!localStorage.getItem('dvi-item-prices-v1'))
            localStorage.setItem('dvi-item-prices-v1', JSON.stringify(prices));
        },
        { language, prices },
      );
      let requests = 0;
      await context.route('https://deepveinidle.com/api/market/prices.json', (route) => {
        requests++;
        return route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            game: 'Deep Vein Idle',
            generatedAt: new Date().toISOString(),
            refreshSeconds: 300,
            items: {
              1: { avg7d: 6.5, avg30d: 5.5, lowestSell: 9, sellQty: 12000, highestBuy: 4, buyQty: 25000 },
              2: { lowestSell: 7, sellQty: 0, highestBuy: 2, buyQty: 0 },
            },
          }),
        });
      });
      await page.goto(base + '/enhance');
      if (width === 1280) {
        const workspace = page.locator('.enhance-workspace');
        for (const available of [799, 800]) {
          await workspace.evaluate((element, available) => {
            const { paddingLeft, paddingRight } = getComputedStyle(element);
            const gutter = element.offsetWidth - element.clientWidth;
            element.style.width = `calc(${available + gutter}px + ${paddingLeft} + ${paddingRight})`;
          }, available);
          assert.ok(Math.abs((await enhanceLayout.boundingBox()).width - available) < 1);
          await checkEnhanceLayout(available === 800);
        }
        await workspace.evaluate((element) => element.style.removeProperty('width'));
      } else {
        await page.setViewportSize({ width: 320, height: 960 });
        await checkEnhanceLayout(false);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.setViewportSize({ width, height: 960 });
      }
      await enhanceLayout.screenshot({
        path: path.join(directory, `enhancement-layout-${language}-${width}.png`),
      });
      await page.evaluate(async () => {
        const p = await import('/src/shared/prices/price-service.js');
        p.setPrice(1, 0);
        p.setPrice(2, 3);
        await p.importPrices();
      });
      await openPriceSettings(page, 'enhance');
      await page.locator('#enhance-section [data-open-global-prices]').click();
      assert.equal(requests, 1);
      await page.locator('#price-search').fill('Copper');
      await page.locator('#price-search').blur();
      const row = page.locator('[data-price-value="1"]').locator('..').locator('..');
      assert.equal(await row.locator('td').count(), 11);
      const averages = await page.evaluate(async () =>
        (await import('/src/shared/prices/price-service.js')).getItem(1),
      );
      assert.equal(averages.avg7d, 6.5);
      assert.equal(averages.avg30d, 5.5);
      assert.match(await row.innerText(), /6.5/);
      assert.match(await row.innerText(), /5.5/);
      assert.match(await row.innerText(), /12,000/);
      assert.match(await row.innerText(), /25,000/);
      assert.equal(await page.locator('[data-price-value="1"]').inputValue(), '0');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const layout = await page
        .locator('#item-prices-dialog')
        .evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
      assert.ok(layout.scroll <= layout.client + 1);
      assert.equal(
        await page.locator('#price-import-settings, #price-import-reset, [data-price-category]').count(),
        0,
      );
      await row.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(directory, `eight-fields-${language}-${width}.png`) });
      if (width === 390) {
        await page.locator('.price-list').evaluate((el) => (el.scrollLeft = el.scrollWidth));
        await page.screenshot({ path: path.join(directory, `market-totals-${language}-${width}.png`) });
      }
      await page.locator('#price-close').click();
      await clickMenu(page, '#enhance-nav');
      await page.evaluate(async () => {
        const p = await import('/src/shared/prices/price-service.js');
        p.setPrice(208, 8);
        p.setPrice(359, 9);
        p.setPrice(212, 1);
      });
      const shard = page.locator('[data-enhance-field="shardPrice"]');
      const scrollFrom = page.locator('[data-enhance-field="protectFrom"]'),
        coreFrom = page.locator('[data-enhance-field="coreFrom"]');
      const materials = page.locator('[data-page-prices="enhance"] [data-page-price="materials"]');
      const bonuses = () => page.locator('#enhance-character-panel .character-bonus-note').allTextContents();
      assert.deepEqual(await bonuses(), ['0%', '0%', '0%']);
      const mastery = page.locator('[data-enhance-field="mastery"]');
      assert.equal(await mastery.getAttribute('max'), '200');
      assert.equal(await mastery.getAttribute('step'), '1');
      for (const [key, value] of [
        ['level', '42'],
        ['lectern', '7'],
        ['mastery', '9'],
      ]) {
        await page.locator(`[data-enhance-field="${key}"]`).fill(value);
      }
      assert.deepEqual(await bonuses(), ['+8.2%', '+7.0%', '+2.2%']);
      await mastery.fill('201');
      assert.deepEqual(await bonuses(), ['+8.2%', '+7.0%', '—']);
      await page.locator('[data-enhance-field="lectern"]').fill('');
      assert.deepEqual(await bonuses(), ['+8.2%', '—', '—']);
      await page.locator('#enhance-character-panel .character-settings summary').click();
      await page.locator('#enhance-reset').click();
      assert.deepEqual(await bonuses(), ['0%', '0%', '0%']);
      assert.equal(
        await page.locator('#enhance-item-search').inputValue(),
        language === 'zh' ? '马' : 'Horse',
      );
      assert.equal(await page.locator('[data-enhance-field="tier"]').inputValue(), '4');
      assert.equal(await page.locator('[data-enhance-field="current"]').inputValue(), '0');
      assert.equal(await page.locator('[data-enhance-field="target"]').inputValue(), '10');
      assert.equal(await scrollFrom.inputValue(), '');
      assert.equal(
        await scrollFrom.getAttribute('placeholder'),
        language === 'zh' ? '自动最佳（+1）' : 'Auto best (+1)',
      );
      assert.equal(await coreFrom.inputValue(), '');
      assert.equal(await materials.inputValue(), 'sellPrice');
      assert.equal(await shard.inputValue(), '');
      assert.equal(await shard.getAttribute('placeholder'), '8');
      await shard.fill('0');
      await page.evaluate(async () => {
        const p = await import('/src/shared/prices/price-service.js');
        p.setPrice(208, 12);
      });
      assert.equal(await shard.inputValue(), '0');
      await openPriceSettings(page, 'enhance');
      await materials.selectOption('none');
      await page.keyboard.press('Escape');
      assert.equal(await shard.isEnabled(), true);
      await shard.fill('17');
      assert.equal(await shard.inputValue(), '17');
      await shard.fill('');
      assert.equal(await shard.getAttribute('placeholder'), '0');
      await openPriceSettings(page, 'enhance');
      await materials.selectOption('sellPrice');
      await page.keyboard.press('Escape');
      assert.equal(await shard.getAttribute('placeholder'), '12');
      const scrollPrice = page.locator('[data-enhance-field="scrollPrice"]');
      await scrollPrice.fill('100000000');
      assert.equal(
        await scrollFrom.getAttribute('placeholder'),
        language === 'zh' ? '自动最佳（不使用）' : 'Auto best (off)',
      );
      await scrollFrom.fill('0');
      await scrollPrice.fill('');
      await coreFrom.fill('0');
      assert.equal(await page.locator('.enhance-inputs strong').last().textContent(), '+0');
      await coreFrom.fill('');
      await page.reload();
      assert.equal(await scrollFrom.inputValue(), '0');
      await scrollFrom.fill('');
      assert.equal(
        await scrollFrom.getAttribute('placeholder'),
        language === 'zh' ? '自动最佳（+1）' : 'Auto best (+1)',
      );
      assert.equal(await coreFrom.inputValue(), '');
      assert.equal(await shard.inputValue(), '');
      assert.equal(await shard.getAttribute('placeholder'), '12');
      await page.locator('#enhance-equipment-reset').click();
      assert.equal(await coreFrom.inputValue(), '');
      assert.equal(await scrollFrom.inputValue(), '');
      assert.equal(
        await scrollFrom.getAttribute('placeholder'),
        language === 'zh' ? '自动最佳（+1）' : 'Auto best (+1)',
      );
      const inputs = await page.locator('.enhance-inputs .stat strong').allTextContents();
      assert.equal(inputs.length, 7);
      assert.deepEqual(inputs.slice(-2), ['+1', '+1']);
      assert.equal(
        await coreFrom.getAttribute('placeholder'),
        language === 'zh' ? '自动最佳（+1）' : 'Auto best (+1)',
      );
      const corePrice = page.locator('[data-enhance-field="corePrice"]');
      await corePrice.fill('1000000000000');
      assert.equal(
        await coreFrom.getAttribute('placeholder'),
        language === 'zh' ? '自动最佳（不使用）' : 'Auto best (off)',
      );
      await corePrice.fill('');
      for (const value of inputs.slice(0, -2)) assert.match(value, /^[\d,]+\.\d{2}$/);
      await page.screenshot({ path: path.join(directory, `enhancement-${language}-${width}.png`) });
      await page.evaluate((enhancing) => {
        document.addEventListener('dvi-character-request', (event) => {
          const { id, action } = JSON.parse(event.detail);
          if (action !== 'read') return;
          const snapshot = {
            version: 2,
            capturedAt: Date.now(),
            guild: { name: 'Test', tag: 'T' },
            player: {
              skills: { enhancing },
              house: { lectern: 8 },
              houseFurniture: { lectern: { cell: 1, slot: 0 } },
              masteries: { enhance: 12 },
            },
          };
          document.dispatchEvent(
            new CustomEvent('dvi-character-response', {
              detail: JSON.stringify({ source: 'dvi-character-script', id, version: '2.4', snapshot }),
            }),
          );
        });
      }, levelXp(60));
      const importRole = async () => {
        await page.locator('#enhance-import').click();
        await page.waitForFunction(
          (key) => JSON.parse(localStorage.getItem(key))?.level === 60,
          enhancementStorageKey,
        );
      };
      const readEnhancement = () =>
        page.evaluate((key) => JSON.parse(localStorage.getItem(key)), enhancementStorageKey);
      const roleFields = ({ guild, level, lectern, mastery, ...equipment }) => ({
        role: { guild, level, lectern, mastery },
        equipment,
      });
      const resetDefaults = roleFields(enhancementDefaults());
      await importRole();
      assert.equal(await mastery.inputValue(), '12');
      assert.deepEqual(await bonuses(), ['+12%', '+8.0%', '+3.0%']);
      await shard.fill('17');
      await shard.blur();
      const beforeRoleReset = roleFields(await readEnhancement());
      const globalPrices = await page.evaluate(() => localStorage.getItem('dvi-item-prices-v1'));
      await page.locator('#enhance-character-panel .character-settings summary').click();
      await page.locator('#enhance-reset').click();
      assert.deepEqual(roleFields(await readEnhancement()), {
        role: resetDefaults.role,
        equipment: beforeRoleReset.equipment,
      });
      assert.deepEqual(await bonuses(), ['0%', '0%', '0%']);
      await importRole();
      const beforeEquipmentReset = roleFields(await readEnhancement());
      await page.locator('#enhance-equipment-reset').click();
      const resetEquipment = { role: beforeEquipmentReset.role, equipment: resetDefaults.equipment };
      assert.deepEqual(roleFields(await readEnhancement()), resetEquipment);
      assert.equal(await page.evaluate(() => localStorage.getItem('dvi-item-prices-v1')), globalPrices);
      await page.reload();
      assert.deepEqual(roleFields(await readEnhancement()), resetEquipment);
      assert.equal(await mastery.inputValue(), '12');
      assert.deepEqual(await bonuses(), ['+12%', '+8.0%', '+3.0%']);
      const groups = {
        combat: { drops: 'avg7d', consumables: 'avg7d', monsterRare: 'vendorPrice', missing: 'warn' },
        gather: { products: 'avg7d', consumables: 'avg7d', missing: 'warn' },
        craft: { products: 'avg7d', materials: 'avg7d', consumables: 'avg7d', missing: 'warn' },
        enhance: { materials: 'sellPrice' },
        'boss-feed': { materials: 'avg7d', consumables: 'avg7d', missing: 'warn' },
      };
      for (const [route, expected] of Object.entries(groups)) {
        await clickMenu(page, `#${route}-nav`);
        const config = page.locator(`[data-page-prices="${route}"]`),
          open = config.locator('[data-open-global-prices]');
        {
          const region = page.locator(
            `#${route}-section ${route === 'enhance' ? '.enhance-equipment' : route === 'boss-feed' ? '#boss-feed-comparison' : '.enemies'}`,
          );
          const trigger = region.locator(`#${route}-prices-title`);
          const simulation = region.locator(`#${route}-simulation-panel`);
          const tableDistance = () =>
            region.evaluate(
              (el) =>
                el.querySelector('.toolbar,.enhance-item-row').getBoundingClientRect().top -
                el.getBoundingClientRect().top,
            );
          const before = await tableDistance();
          assert.ok(await config.isHidden());
          if (hasSimulationSettings(route)) {
            await openSimulationSettings(page, route);
            assert.ok(await simulation.isVisible());
          }
          await openPriceSettings(page, route);
          assert.ok(await simulation.isHidden());
          assert.ok(Math.abs((await tableDistance()) - before) < 1);
          assert.ok(
            await config.evaluate((el) => {
              const box = el.getBoundingClientRect();
              const anchor = document
                .getElementById(el.getAttribute('aria-labelledby'))
                .getBoundingClientRect();
              const heading = el.closest('.result-panel-heading').getBoundingClientRect();
              const right = Math.min(heading.right, Math.max(anchor.right, heading.left + 8 + box.width));
              return (
                Math.abs(box.top - anchor.bottom - 6) < 2 &&
                Math.abs(box.right - right) < 2 &&
                box.bottom <= innerHeight + 1
              );
            }),
            `${route} ${language} ${width}: popover anchored below trigger`,
          );
          await config.locator('.result-settings-close').press('Escape');
          assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
          assert.ok(await trigger.evaluate((el) => document.activeElement === el));
          await openPriceSettings(page, route);
          await region.locator('h2').click();
          assert.ok(await config.isHidden());
          await openPriceSettings(page, route);
        }
        await config.waitFor();
        assert.deepEqual(
          await config
            .locator('select')
            .evaluateAll((els) => Object.fromEntries(els.map((el) => [el.dataset.pagePrice, el.value]))),
          expected,
        );
        const priceRows = await config.locator('select').evaluateAll((selects) =>
          selects.map((select) => {
            const row = select.closest('label');
            const label = row.querySelector('span').getBoundingClientRect();
            const control = select.getBoundingClientRect();
            const bounds = row.getBoundingClientRect();
            return {
              sideBySide:
                label.right < control.left && label.top < control.bottom && control.top < label.bottom,
              rightAligned: control.right === bounds.right,
              width: control.width,
            };
          }),
        );
        for (const row of priceRows) {
          assert.deepEqual(
            row,
            { sideBySide: true, rightAligned: true, width: priceRows[0].width },
            `${route} ${language}: item price row alignment`,
          );
        }
        if (['combat', 'craft', 'enhance', 'boss-feed'].includes(route) && width === 390)
          await config.screenshot({
            path: path.join(directory, `price-options-${route}-${language}-${width}.png`),
          });
        assert.ok(await config.evaluate((el) => Boolean(el.closest('.result-panel-heading'))));
        assert.equal(await page.locator('header [data-open-global-prices]').count(), 1);
        assert.equal(
          await page.locator('header #mobile-prices[data-open-global-prices]').isVisible(),
          width <= 1000,
        );
        assert.equal(await page.locator('#item-prices-open').count(), 0);
        const layout = await page.evaluate(() => {
          const width = document.documentElement.scrollWidth;
          if (width <= innerWidth) return { width, viewport: innerWidth };
          const overflow = [
            ...document.querySelectorAll(
              'header, [data-scroll-column], :is(main,section,aside):not([hidden]), .config-column',
            ),
          ]
            .filter((el) => el.getBoundingClientRect().right > innerWidth)
            .map((el) => [el.id || el.className, el.getBoundingClientRect().right])
            .slice(0, 10);
          return { width, viewport: innerWidth, overflow };
        });
        assert.ok(layout.width <= layout.viewport, `${route} ${language} ${JSON.stringify(layout)}`);
        const checkPanelWidths = async () => {
          assert.ok(
            await config.evaluate((el) => {
              const bounds = el.getBoundingClientRect(),
                outer = el.closest('.enemies,.enhance-equipment').getBoundingClientRect();
              return bounds.left >= outer.left && bounds.right <= outer.right;
            }),
          );
        };
        await checkPanelWidths();
        await open.click();
        await page.locator('#item-prices-dialog[open]').waitFor();
        await page.keyboard.press('Escape');
        await page.locator('#item-prices-dialog[open]').waitFor({ state: 'hidden' });
        await page.waitForFunction(
          (route) => document.activeElement.closest('[data-page-prices]')?.dataset.pagePrices === route,
          route,
        );
        await config.locator('select').first().selectOption('none');
        const consumables = config.locator('[data-page-price="consumables"]');
        if (expected.consumables) await consumables.selectOption('sellPrice');
        if (expected.missing) await config.locator('[data-page-price="missing"]').selectOption('vendorPrice');
        await page.reload();
        await openPriceSettings(page, route);
        assert.equal(await config.locator('select').first().inputValue(), 'none');
        if (expected.consumables) assert.equal(await consumables.inputValue(), 'sellPrice');
        if (expected.missing)
          assert.equal(await config.locator('[data-page-price="missing"]').inputValue(), 'vendorPrice');
        assert.equal(requests, 1);
        const globals = await page.evaluate(() => localStorage.getItem('dvi-item-prices-v1'));
        if (route === 'combat') {
          await openSimulationSettings(page, route);
          const hours = page.locator('[data-path="manual.simulationHours"]'),
            hot = page.locator('[data-path="manual.hotSetting"]'),
            enemy = page.locator('[data-path="manual.enemySelection"]');
          await hours.fill('3');
          await hours.blur();
          await hot.selectOption('off');
          const monster = await enemy.locator('option').nth(1).getAttribute('value');
          await enemy.selectOption(monster);
          page.once('dialog', (dialog) => dialog.accept());
          await page.locator('#combat-character-panel .character-settings summary').click();
          await page.locator('#reset').click();
          assert.equal(await hours.inputValue(), '3');
          assert.equal(await hot.inputValue(), 'off');
          assert.equal(await enemy.inputValue(), monster);
          assert.equal(await config.locator('select').first().inputValue(), 'none');
        }
        const readOther = () =>
          page.evaluate((route) => {
            if (route === 'enhance') return localStorage.getItem('dvi-enhancement-v1');
            if (route === 'combat') return localStorage.getItem('dvi-simulator-v1');
          }, route);
        const other = await readOther();
        if (route === 'combat') {
          await openSimulationSettings(page, route);
          await page.locator('#combat-simulation-defaults').click();
          assert.equal(await page.locator('[data-path="manual.simulationHours"]').inputValue(), '24');
          assert.equal(await page.locator('[data-path="manual.hotSetting"]').inputValue(), 'current');
          const expectedSettings = JSON.parse(other);
          assert.equal(
            await page.locator('[data-path="manual.enemySelection"]').inputValue(),
            expectedSettings.state.manual.enemySelection,
          );
          Object.assign(expectedSettings.state.manual, { simulationHours: 24, hotSetting: 'current' });
          assert.deepEqual(JSON.parse(await readOther()), expectedSettings);
          assert.equal(await config.locator('select').first().inputValue(), 'none');
        }
        const beforePriceReset = route === 'combat' ? await readOther() : other;
        await openPriceSettings(page, route);
        await page.locator(`#${route}-prices-defaults`).click();
        assert.deepEqual(
          await config
            .locator('select')
            .evaluateAll((els) => Object.fromEntries(els.map((el) => [el.dataset.pagePrice, el.value]))),
          expected,
        );
        assert.deepEqual(await readOther(), beforePriceReset);
        assert.equal(await page.evaluate(() => localStorage.getItem('dvi-item-prices-v1')), globals);

        await checkConfiguration(route);
        await openPriceSettings(page, route);
        await checkPanelWidths();
        await page.locator(`#${route}-prices-title`).press('Space');
        assert.equal(await open.isVisible(), false);
        await page.reload();
        assert.equal(await open.isVisible(), false);
      }
      await clickMenu(page, '#mastery-nav');
      await checkConfiguration('mastery');
      const optimizer = page.locator('#mastery-optimizer');
      assert.equal(await optimizer.getAttribute('open'), null);
      await optimizer.locator(':scope > summary').press('Enter');
      assert.notEqual(await optimizer.getAttribute('open'), null);
      await clickMenu(page, '#forecast-nav');
      await clickMenu(page, '#mastery-nav');
      assert.notEqual(await optimizer.getAttribute('open'), null);
      await optimizer.locator(':scope > summary').press('Space');
      assert.equal(await optimizer.getAttribute('open'), null);
      results.cases.push(
        `${language}/${width}: quotes and totals, enhancement override/blank, price row alignment, per-page defaults/persistence, shared dialog, focus return, popover anchoring, dismissal and reset isolation`,
      );
      await context.close();
    }
  assert.deepEqual(results.errors, []);
} catch (error) {
  results.failure = String(error.stack ?? error);
  throw error;
} finally {
  await fs.writeFile(path.join(directory, 'result.json'), JSON.stringify(results, null, 2) + '\n');
  await browser?.close();
  server?.kill();
}
console.log(JSON.stringify({ status: 'passed', cases: results.cases.length, directory }));
