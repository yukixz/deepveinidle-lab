import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { browserPath } from '../../scripts/release-common.mjs';
import { selectLanguage } from '../helpers/sidebar.mjs';

const browser = await chromium.launch({ executablePath: await browserPath() });
try {
  for (const width of [1200, 390])
    for (const language of ['zh', 'en']) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto((process.argv[2] ?? 'http://127.0.0.1:4173') + '/dungeon');
      await selectLanguage(page, language);
      const button = page.locator('#dungeon-check > summary');
      const panel = page.locator('#dungeon-member + #dungeon-check:has(+ #dungeon-settings)');
      assert.equal(await panel.getAttribute('open'), null);
      await button.press('Enter');

      const tier = panel.locator('[data-rule="back.food.tier"]');
      const groups = panel.locator('#check-fields > details');
      assert.deepEqual(await groups.evaluateAll((els) => els.map((el) => [el.id, el.open])), [
        ['check-front', false],
        ['check-back', false],
        ['check-camp', false],
      ]);
      for (const summary of await groups.locator(':scope > summary').all()) await summary.press('Enter');
      assert.equal(await panel.locator('#check-fields > details[open]').count(), 3);
      const compareColumns = async () => {
        const counts = await page
          .locator('#check-fields .character-groups')
          .evaluateAll((els) => els.map((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length));
        const contentWidth = await panel
          .locator('#check-fields')
          .evaluate((el) => el.getBoundingClientRect().width);
        const expected = contentWidth >= 1064 ? 5 : counts[0];
        assert.deepEqual(counts, Array(3).fill(expected));
        assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
        return counts[0];
      };
      if (width === 1200) {
        for (const viewport of [650, 651, 740, 741, 1000, 1001, 1366, 1440, 1920]) {
          await page.setViewportSize({ width: viewport, height: 844 });
          await compareColumns();
        }
        const panels = page.locator('#dungeon-character-panel, #dungeon-check');
        for (const [size, expected] of [
          [573, 1],
          [574, 2],
          [867, 2],
          [868, 3],
          [1063, 3],
          [1064, 5],
        ]) {
          await panels.evaluateAll(
            (els, w) => els.forEach((el) => (el.style.cssText = 'box-sizing:content-box;width:' + w + 'px')),
            size,
          );
          assert.equal(await compareColumns(), expected);
        }
        await panels.evaluateAll((els) => els.forEach((el) => el.removeAttribute('style')));
        await page.setViewportSize({ width, height: 844 });
      }
      const columns = await compareColumns();
      assert.ok(width === 390 ? columns === 1 : columns > 1);
      const foodInput = page.locator('#dungeon-member .character-food-choice input');
      const foodLabels = page.locator('#check-fields .character-food-choice > label');
      assert.equal(
        await foodInput.evaluate((el) => getComputedStyle(el).fontSize),
        width <= 480 ? '16px' : '14px',
      );
      assert.deepEqual(
        await foodLabels.evaluateAll((els) => els.map((el) => getComputedStyle(el).fontSize)),
        Array(3).fill('12px'),
      );
      assert.ok(await tier.isDisabled());
      const food = panel.locator('[data-rule="back.food.id"]');
      await food.selectOption({ index: 1 });
      await tier.selectOption('4');
      await food.selectOption('');
      assert.equal(await tier.inputValue(), '');
      const foodBox = await food.boundingBox();
      const tierBox = await tier.boundingBox();
      assert.equal(foodBox.y, tierBox.y);
      assert.ok(foodBox.x + foodBox.width <= tierBox.x);
      const titles = await panel
        .locator('#check-front .character-groups > details > summary')
        .allTextContents();
      assert.deepEqual(
        titles,
        (await page.locator('#dungeon-member .character-groups > details > summary').allTextContents()).slice(
          0,
          5,
        ),
      );
      assert.equal(
        await panel.locator('[data-rule="camp.food.id"]').getAttribute('aria-label'),
        language === 'zh' ? '装入' : 'Packs',
      );
      const level = panel.locator('[data-rule="back.build.masteries.hp"]');
      const house = panel.locator('[data-rule^="camp.build.house."]').first();
      assert.equal(await house.getAttribute('max'), '50');
      await house.fill('1');
      await house.press('ArrowDown');
      await house.blur();
      assert.equal(await house.inputValue(), '');
      await level.fill('199');
      await level.press('ArrowUp');
      assert.equal(await level.inputValue(), '200');
      await level.fill('201');
      await level.blur();
      assert.equal(await level.inputValue(), '200');
      const appearance = (el) => {
        const style = getComputedStyle(el);
        return [el.type, el.max, el.step, style.height, style.fontSize, style.padding];
      };
      assert.deepEqual(
        await level.evaluate(appearance),
        await page.locator('[data-dungeon-field="build.masteries.hp"]').evaluate(appearance),
      );
      assert.equal(await panel.locator('tbody tr').count(), 2);
      assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
      await page.locator('[data-dungeon-member="1"]').click();
      const hp = page.locator('[data-dungeon-field="build.masteries.hp"]');
      await hp.fill('200');
      assert.equal(await panel.locator('#check-fields > details[open]').count(), 3);
      assert.ok(await panel.isVisible());
      assert.equal(await panel.locator('tbody tr').count(), 1);
      assert.ok(await hp.evaluate((el) => document.activeElement === el));
      await button.press('Space');
      assert.equal(await panel.getAttribute('open'), null);
      assert.ok(await button.evaluate((el) => document.activeElement === el));
      await page.reload();
      await button.click();
      assert.equal(await panel.locator('tbody tr').count(), 1);
      assert.equal(
        await panel.locator('th').first().textContent(),
        language === 'zh' ? '角色名' : 'Character',
      );
      assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
      await button.click();
      await page.evaluate(() =>
        localStorage.setItem(
          'dvi-dungeon-check-v1',
          JSON.stringify({
            'front.build.house.post': 5,
            'front.build.house.target': 5,
            'front.build.house.altar': 5,
            'camp.build.house.range': 3,
          }),
        ),
      );
      await page.reload();
      await button.click();
      assert.ok(await panel.locator('#check-migration').isVisible());
      assert.equal(await panel.locator('[data-rule="front.build.house.linked"]').inputValue(), '5');
      assert.equal(await panel.locator('[data-rule^="camp.build.house."]').count(), 2);
      const building = panel.locator('tbody tr').first().locator('td').nth(1);
      const label = language === 'zh' ? '战斗建筑' : 'Combat building';
      assert.equal(await building.textContent(), label);
      await page.locator('[data-dungeon-field="build.house.altar"]').fill('3');
      await page.locator('[data-dungeon-style="magic"]').click();
      assert.equal(await building.textContent(), label);
      assert.equal(await panel.locator('tbody tr').first().locator('td').nth(2).textContent(), '3');
      await panel.locator('#check-camp > summary').click();
      await panel.locator('[data-rule="camp.build.house.linked"]').fill('4');
      assert.ok(await panel.locator('#check-migration').isHidden());
      assert.equal(await panel.locator('tbody tr').count(), 3);
      await page.evaluate(() =>
        localStorage.setItem(
          'dvi-dungeon-check-v1',
          JSON.stringify({
            'front.food.tier': 3,
            'front.build.masteries.hp': 999,
            'back.build.masteries.hp': 200,
          }),
        ),
      );
      await page.reload();
      await button.click();
      assert.ok(await panel.locator('[role=alert]').isVisible());
      assert.equal(await panel.locator('[data-rule="front.food.tier"]').inputValue(), '');
      assert.equal(await level.inputValue(), '200');
      assert.equal(await panel.locator('tbody tr').count(), 1);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(width, language, 'OK');
    }
} finally {
  await browser.close();
}
