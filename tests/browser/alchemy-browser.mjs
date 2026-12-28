import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { browserPath } from '../../scripts/release-common.mjs';
import { selectLanguage } from '../helpers/sidebar.mjs';

const browser = await chromium.launch({ executablePath: await browserPath() });
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    page.on('pageerror', (error) => {
      errors.push(error.message);
      console.error(error.message);
    });
    page.setDefaultTimeout(5000);
    await page.route('**/api/usage', (route) => route.fulfill({ status: 204 }));
    await page.goto(new URL('/alchemy', process.argv[2] ?? 'http://127.0.0.1:4173').href);
    const level = page.locator('[data-alchemy-field="levels.alchemy"]');
    await level.fill('110');
    await level.press('Tab');
    const total = page.locator('#alchemy-total');
    assert.match(await total.innerText(), /3219/);
    await page.locator('#alchemy-size').selectOption('100');
    assert.equal(await page.locator('#alchemy-rows tr').count(), 100);
    await page.click('#alchemy-next');
    assert.equal(await page.innerText('#alchemy-page'), '2 / 33');
    await page.click('[data-clear="products"]');
    assert.equal(await page.locator('#alchemy-rows [data-expand]').count(), 0);
    await page.check('[data-filter="products"][value="house"]');
    await page.check('[data-filter="products"][value="enhance"]');
    assert.match(await total.innerText(), /2754/);
    await page.click('[data-clear="tiers"]');
    await page.check('[data-filter="tiers"][value="0"]');
    await page.reload();
    assert.equal(await level.inputValue(), '110');
    for (const lang of ['zh', 'en']) {
      await selectLanguage(page, lang);
      const query = page.locator('#alchemy-filters input[type=search]');
      await query.fill(lang === 'zh' ? '铜' : 'Copper');
      const row = page.locator('[data-expand="house-1"]');
      await row.click();
      assert.ok(await page.locator('.alchemy-breakdown').isVisible());
      await page.click('#alchemy-head [data-sort="level"]');
      assert.ok(await page.locator('.alchemy-breakdown').isVisible());
      await row.click();
      await query.fill('');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      console.log(lang, width, await total.innerText());
    }
    await page.click('#alchemy-prices-title');
    for (const key of ['materials', 'products'])
      await page.selectOption('#alchemy-section [data-page-price="' + key + '"]', 'vendorPrice');
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
