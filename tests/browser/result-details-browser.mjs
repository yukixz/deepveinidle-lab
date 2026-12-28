import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { browserPath } from '../../scripts/release-common.mjs';
import { priceDefaults } from '../../src/shared/prices/item-prices.js';
import { selectLanguage } from '../helpers/sidebar.mjs';

const base = process.argv[2] ?? 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath: await browserPath() });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const prices = priceDefaults();
  prices.preferences.autoImport = false;
  await page.addInitScript(
    (settings) => localStorage.setItem('dvi-item-prices-v1', JSON.stringify(settings)),
    prices,
  );
  for (const [path, selector] of Object.entries({
    combat: '#rows details[id$="-xp"] > summary',
    gather: '#gather-results details[id$="-completed"] > summary',
    craft: '#craft-results details[id$="-completed"] > summary',
    dungeon: '#dungeon-chest-profit > summary',
    'boss-feed': '.boss-expand',
  })) {
    await page.goto(new URL('/' + path, base).href);
    if (path === 'boss-feed') await page.locator('#boss-feed-eligible').uncheck();
    const trigger = page.locator(selector).first();
    await trigger.waitFor({ timeout: 90000 });
    const id = await trigger.evaluate((el) => el.dataset.expand ?? el.parentElement.id);
    const active =
      path === 'boss-feed'
        ? page.locator(`[data-expand="${id}"][aria-expanded="true"]`)
        : page.locator(`details[id="${id}"][open]`);
    await trigger.press('Enter');
    await active.waitFor();
    if (path === 'combat') {
      await page.locator('#search').fill('no-such-enemy');
      await page.locator('#search').fill('');
      await page.locator('#combat-section [data-sort="xp"]').click();
      await active.waitFor();
    }
    for (const language of ['zh', 'en']) {
      await selectLanguage(page, language);
      await active.waitFor();
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 960 });
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          path + ' ' + language + ' ' + width,
        );
        const lines =
          path === 'boss-feed'
            ? page.locator('.boss-row-detail .loot-line')
            : active.locator('.loot-line:visible');
        assert.ok(
          await lines.evaluateAll(
            (rows) =>
              rows.length > 0 &&
              rows.every((row) => {
                const [label, value] = row.children;
                return (
                  label.getBoundingClientRect().right <= value.getBoundingClientRect().left &&
                  getComputedStyle(value).whiteSpace === 'nowrap'
                );
              }),
          ),
          path + ' ' + language + ' ' + width,
        );
      }
    }
    console.log(path, 'passed');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
