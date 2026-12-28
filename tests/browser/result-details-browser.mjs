import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { browserPath } from '../../scripts/release-common.mjs';
import { priceDefaults } from '../../src/shared/prices/item-prices.js';
import { detail, itemLine } from '../../src/components/result-details.js';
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
      if (path === 'combat') {
        await page.locator('#simulation-status').waitFor({ state: 'hidden', timeout: 180000 });
        const name = language === 'zh' ? '巨像碎片 · 传说' : 'Colossus fragment · Legendary';
        const html = detail(
          'price-alignment',
          '143.65M',
          itemLine(1, name, '54.04M', '1.86', '100.41M') +
            itemLine(2, language === 'zh' ? '碎片' : 'Fragment', '1.27K', '2,433', '3.08M') +
            itemLine(
              3,
              language === 'zh' ? '矿石' : 'Ore',
              '—',
              '1/33',
              '—',
              '<span aria-label="Missing">⚠</span> ',
            ),
          true,
        );
        await page
          .locator('#rows tr')
          .first()
          .locator('td')
          .nth(7)
          .evaluate((cell, markup) => {
            cell.innerHTML = markup;
          }, html);
      }
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 960 });
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          path + ' ' + language + ' ' + width,
        );
        if (path === 'combat' || path === 'dungeon') {
          const items =
            path === 'combat'
              ? page.locator('#price-alignment .result-item')
              : active.locator('.detail-breakdown').first().locator(':scope > .result-item');
          assert.deepEqual(
            await items
              .first()
              .evaluate((row) =>
                ['.item-price', '.item-quantity', '.item-amount', ':scope > span:last-child'].map(
                  (selector) => getComputedStyle(row.querySelector(selector)).color,
                ),
              ),
            ['rgb(161, 181, 185)', 'rgb(125, 201, 179)', 'rgb(237, 243, 244)', 'rgb(143, 165, 170)'],
          );
          assert.ok(
            await items.evaluateAll((rows) => {
              const bounds = (node) => {
                const range = document.createRange();
                range.selectNodeContents(node);
                return range.getBoundingClientRect();
              };
              const boxes = rows.map((row) => [
                bounds(row.querySelector('.item-rarity')),
                bounds(row.querySelector('.item-price')),
                ...Array.from(row.lastElementChild.childNodes, bounds),
              ]);
              return (
                boxes.length >= 2 &&
                boxes.every(
                  (cells) =>
                    cells.length === 6 &&
                    cells.every((cell, index) => {
                      const edge = index === 0 ? 'left' : 'right';
                      return (
                        Math.abs(cell[edge] - boxes[0][index][edge]) < 1 &&
                        Math.abs(cell.top - cells[0].top) < 1 &&
                        cell.height <= cells[0].height + 1 &&
                        (!index || cells[index - 1].right < cell.left)
                      );
                    }),
                )
              );
            }),
            [path, language, width].join(' '),
          );
        }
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
