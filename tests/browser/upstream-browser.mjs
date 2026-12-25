import { chooseItem } from '../helpers/character-item.mjs';
import { clickMenu, openMenu, selectLanguage } from '../helpers/sidebar.mjs';
import { gatheringDefaults, gatheringStorageKey } from '../../src/shared/work/gathering-model.js';
import { craftingStorageKey } from '../../src/shared/work/crafting-model.js';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { browserPath } from '../../scripts/release-common.mjs';
import { game, preset } from '../../src/shared/combat/model.js';
import { enhancementDefaults, enhancementStorageKey } from '../../src/shared/enhancement/enhancement.js';
import { masteryDefaults, masteryStorageKey } from '../../src/shared/mastery/mastery.js';
import { craftingDefaults } from '../../src/shared/work/crafting-model.js';
import { translatedItemName } from '../../src/core/i18n.js';
import { priceDefaults, setItemPrice, lockItemPrices } from '../../src/shared/prices/item-prices.js';

const args = process.argv.slice(2),
  option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const output = path.resolve(option('--out') ?? '.test-artifacts/upstream-1212/browser');
await fs.mkdir(output, { recursive: true });
const servers = [],
  result = { cases: [], errors: [] };
let browser;
async function serve(script) {
  const socket = net.createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const child = spawn(process.execPath, [script], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  servers.push(child);
  await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(([code]) => {
      throw Error(`Server exited ${code}`);
    }),
  ]);
  return `http://127.0.0.1:${port}`;
}
try {
  const base = option('--url') ?? (await serve('scripts/serve.mjs'));
  result.target = base;
  browser = await chromium.launch({ headless: true, executablePath: await browserPath() });
  const viewports = args.includes('--combat-1225') ? [1366, 1280, 390] : [1280, 390];
  for (const language of ['zh', 'en'])
    for (const width of viewports) {
      const context = await browser.newContext({ viewport: { width, height: 900 } }),
        page = await context.newPage();
      page.setDefaultTimeout(20000);
      page.on('pageerror', (error) => result.errors.push(error.stack ?? error.message));
      const state = preset('ranged');
      state.manual.simulationHours = 1;
      state.manual.enemySelection = 'monster-11';
      state.manual.hotSetting = 'off';
      state.gear.amulet = { id: 357, tier: 4, plus: 17 };
      const craft = craftingDefaults();
      craft.skill = 'smithing';
      craft.simulationHours = 1;
      craft.levels.smithing = 99;
      craft.levels.crafting = 99;
      const prices = lockItemPrices(setItemPrice(priceDefaults(), 700, 50), [700], true).state;
      prices.preferences.autoImport = false;
      await context.addInitScript(
        ({ state, craft, key, language, prices }) => {
          if (!localStorage.getItem('dvi-simulator-v1'))
            localStorage.setItem('dvi-simulator-v1', JSON.stringify({ language, state }));
          if (!localStorage.getItem(key))
            localStorage.setItem(key, JSON.stringify({ version: 1, build: craft }));
          if (!localStorage.getItem('dvi-item-prices-v1'))
            localStorage.setItem('dvi-item-prices-v1', JSON.stringify(prices));
        },
        { state, craft, key: craftingStorageKey, language, prices },
      );
      await page.goto(base + '/combat');
      await page.locator('#combat-character-panel .character-settings summary').click();
      await page.locator('#combat-character-panel [data-character-notes]').check();
      await page.locator('#combat-character-panel .character-settings summary').click();
      await selectLanguage(page, language);
      if (args.includes('--combat-1225')) {
        await page.locator('#equipment-settings').evaluate((el) => (el.open = true));
        const field = (path) => page.locator(`[data-path="gear.${path}"]`);
        await chooseItem(field('weapon.id'), '861');
        assert.equal(await field('weapon.plus').getAttribute('max'), '40');
        await field('weapon.plus').fill('40');
        await chooseItem(field('earring.id'), '980');
        assert.equal(await field('earring.plus').getAttribute('max'), '25');
        await chooseItem(field('body.id'), '924');
        assert.equal(await field('body.relics').getAttribute('min'), '1');
        assert.equal(await field('body.relics').getAttribute('max'), '5000');
        assert.equal(
          await field('body.relics').evaluate((input) => {
            const rect = (element) => element.getBoundingClientRect();
            const row = input.closest('.gear-row');
            const progress = rect(input.labels[0]);
            const item = rect(row.querySelector('.gear-name input'));
            const plus = rect(row.querySelector('.enhance'));
            const stats = rect(row.querySelector('small.gear-stats'));
            return (
              item.right < progress.left &&
              progress.right < plus.left &&
              Math.abs(item.top - progress.top) < 1 &&
              Math.abs(plus.top - progress.top) < 1 &&
              stats.top >= progress.bottom
            );
          }),
          true,
          `Relics between item and enhancement in ${language} at ${width}px`,
        );
        await field('body.id').press('Tab');
        assert.ok(await field('body.relics').evaluate((el) => el.matches(':focus')));
        await field('body.relics').press('Tab');
        assert.ok(await field('body.plus').evaluate((el) => el.matches(':focus')));
        await field('body.relics').fill('');
        await field('body.relics').press('Tab');
        assert.equal(await field('body.id').getAttribute('data-item-id'), '924');
        assert.equal(await field('body.relics').inputValue(), '1');
        await field('body.relics').fill('2200');
        await field('body.relics').press('Tab');
        await field('body.relics').fill('');
        await field('body.relics').press('Tab');
        assert.equal(await field('body.relics').inputValue(), '2200');
        await page.reload();
        assert.equal(await field('weapon.plus').inputValue(), '40');
        assert.equal(await field('earring.id').getAttribute('data-item-id'), '980');
        assert.equal(await field('body.relics').inputValue(), '2200');
        await page.locator('#equipment-settings').evaluate((el) => (el.open = true));
        for (const tier of [2, 4]) {
          await chooseItem(field('body.id'), 924, tier);
          const color = await field('body.id').evaluate((el) => getComputedStyle(el).color);
          const relicColors = await field('body.relics').evaluate((input) => [
            getComputedStyle(input.labels[0].querySelector('span')).color,
            getComputedStyle(input).color,
          ]);
          assert.deepEqual(relicColors, [color, color]);
        }
        assert.equal(await field('body.relics').inputValue(), '2200');
        await field('body.plus').fill('10');
        await field('body.relics').fill('0');
        assert.equal(await field('body.id').getAttribute('data-item-id'), '924');
        await field('body.relics').press('Tab');
        assert.equal(await field('body.id').getAttribute('data-item-id'), '924');
        assert.equal(await field('body.id').getAttribute('data-tier'), '4');
        assert.equal(await field('body.plus').inputValue(), '10');
        assert.equal(await field('body.relics').inputValue(), '1');
        const threshold = page.locator('[data-path="eatAt"]');
        await threshold.evaluate((el) => (el.closest('details').open = true));
        assert.deepEqual(
          await threshold.evaluate((input) => [input.type, input.min, input.max, input.step]),
          ['number', '20', '90', '5'],
        );
        await threshold.fill('50');
        await threshold.press('ArrowUp');
        assert.equal(await threshold.inputValue(), '55');
        for (const value of ['', '53', '95']) {
          await threshold.fill(value);
          await threshold.press('Tab');
          assert.equal(await threshold.inputValue(), '55');
        }
        await page.reload();
        assert.equal(await threshold.inputValue(), '55');
        assert.equal(await field('body.id').getAttribute('data-item-id'), '924');
        assert.equal(await field('body.relics').inputValue(), '1');
        await page.locator('#equipment-settings').evaluate((el) => (el.open = true));
        await chooseItem(field('body.id'), String(game.unfinishedGear(924).from));
        assert.equal(await field('body.relics').count(), 0);
        assert.equal(await page.locator('[data-path="manual.allGear"]').count(), 0);
        await field('body.id').click();
        assert.equal(
          await field('body.id').locator('..').locator('[role=option][data-item-id="129"]').count(),
          0,
        );
        await field('body.id').press('Escape');
        await page.locator('[data-preset="melee"]').click();
        assert.equal(await field('body.id').getAttribute('data-item-id'), '0');
        const body = field('body.id');
        await body.press('Enter');
        const rows = await body
          .locator('..')
          .getByRole('option')
          .evaluateAll((nodes) => nodes.map(({ dataset }) => [Number(dataset.itemId), Number(dataset.tier)]));
        assert.deepEqual(rows.shift(), [0, 0]);
        const ranks = rows.map(([id, tier]) => [tier, game.gear(id).levelReq]);
        assert.deepEqual(
          ranks,
          [...ranks].sort(([a, x], [b, y]) => b - a || y - x),
        );
        await body.press('ArrowDown');
        await body.press('Enter');
        assert.equal(await body.getAttribute('data-item-id'), String(rows[0][0]));
        assert.equal(await body.getAttribute('data-tier'), '4');
        await chooseItem(field('body.id'), '129');
        assert.equal(await field('body.relics').count(), 0);
        assert.equal(await field('body.plus').getAttribute('max'), '20');
        await page.waitForFunction(
          () =>
            document.querySelector('#rows tr[data-enemy]') &&
            !document.querySelector('#rows td.hourly-muted'),
        );
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await page.screenshot({
          path: path.join(output, `combat-1225-${language}-${width}.png`),
          fullPage: true,
        });
        result.cases.push(`Combat ${game.bossWorkTimeGame.source.sourceVersion} ${language} ${width}`);
        await context.close();
        continue;
      }
      if (args.includes('--caps-only')) {
        for (const [route, prefix] of [
          ['combat', 'data-path'],
          ['gather', 'data-gather-field'],
          ['craft', 'data-craft-field'],
        ]) {
          await page.goto(base + '/' + route);
          const houses = page.locator(`[${prefix}^="house."]`),
            masteries = page.locator(`[${prefix}^="masteries."]`);
          assert.ok((await houses.count()) > 0);
          assert.ok((await masteries.count()) > 0);
          assert.ok(
            (await houses.evaluateAll((els) => els.map((el) => el.max))).every((max) => max === '50'),
          );
          const accuracy = page.locator(`[${prefix}="masteries.accuracy"]`);
          if (await accuracy.count()) assert.equal(await accuracy.getAttribute('max'), '200');
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        }
        await page.goto(base + '/enhance');
        assert.equal(await page.locator('[data-enhance-field="lectern"]').getAttribute('max'), '50');
        await page.locator('#enhance-home-settings').evaluate((el) => (el.open = true));
        await page.locator('[data-enhance-field="lectern"]').fill('51');
        await page.locator('#enhance-results [role="alert"]').waitFor();
        await page.locator('[data-enhance-field="lectern"]').fill('50');
        const scroll = page.locator('[data-enhance-field="protectFrom"]');
        assert.equal(await scroll.getAttribute('placeholder'), language === 'zh' ? '自动最佳' : 'Auto best');
        await scroll.fill('2');
        await page.locator('.enhance-table tbody tr').first().waitFor();
        await page.goto(base + '/mastery');
        await page.locator('#mastery-total').fill('100000');
        const target = page.locator('[data-mastery-id="xp"][data-mastery-field="target"]');
        assert.equal(await target.getAttribute('max'), '200');
        await target.fill('201');
        assert.match(await page.locator('#mastery-issue').innerText(), /200/);
        await target.fill('200');
        assert.equal(await page.locator('#mastery-issue').innerText(), '');
        await page.screenshot({ path: path.join(output, `caps-${language}-${width}.png`), fullPage: true });
        for (const [route, key, invalid, note] of [
          [
            'enhance',
            enhancementStorageKey,
            { ...enhancementDefaults(), mastery: 201 },
            '#enhance-import-status',
          ],
          [
            'mastery',
            masteryStorageKey,
            { ...masteryDefaults(), target: { ...masteryDefaults().target, xp: 201 } },
            '#mastery-save-note',
          ],
        ]) {
          const saved = JSON.stringify(invalid);
          await page.evaluate(({ key, saved }) => localStorage.setItem(key, saved), { key, saved });
          await page.goto(base + '/' + route);
          assert.match(
            await page.locator(note).textContent(),
            language === 'zh' ? /无法读取/ : /could not be read/,
          );
          assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), saved);
        }
        result.cases.push({ language, width, status: 'passed', caps: true });
        await context.close();
        continue;
      }
      await page.waitForFunction(
        () =>
          document.querySelector('#simulation-status').hidden && !document.querySelector('#rows .pending'),
      );
      assert.equal(await page.locator('#rows tr[data-enemy]').count(), 1);
      assert.ok(!/Simulation failed|模拟失败/.test(await page.locator('#rows').innerText()));
      const invite = 'https://deepveinidle.com/?ref=Alice';
      const brand = page.locator('.brand');
      const home = brand.getByRole('link', {
        name: language === 'zh' ? "Alice's 实验室" : 'Alice’s Lab',
        exact: true,
      });
      const subtitle = brand.getByRole('link', { name: 'Deep Vein Idle', exact: true });
      const footer = page.locator('.project-footer');
      const footerGame = footer.getByRole('link', { name: 'Deep Vein Idle ↗', exact: true });
      assert.equal(
        await footer.locator('.footer-contact span').innerText(),
        language === 'zh' ? '项目作者：Alice' : 'Project author: Alice',
      );
      assert.doesNotMatch(await footer.innerText(), /897891232|2026-11-09|1\.0\.1214/);
      assert.equal(await footer.locator('p').count(), 2);
      const row = await footer.locator('.footer-contact').boundingBox();
      const author = await footer.locator('.footer-contact span').boundingBox();
      const link = await footerGame.boundingBox();
      assert.ok(Math.abs(author.x - row.x) < 1 && Math.abs(link.x + link.width - row.x - row.width) < 1);
      assert.ok(Math.abs(author.y - link.y) < 3 && author.x + author.width < link.x);
      await context.route(invite, (route) => route.fulfill({ body: 'Game link verified' }));
      const opened = await openMenu(page);
      assert.equal(await home.getAttribute('href'), '/combat');
      await home.focus();
      await page.keyboard.press('Tab');
      assert.ok(await subtitle.evaluate((el) => document.activeElement === el));
      for (const gameLink of [subtitle, footerGame]) {
        if (gameLink === footerGame && opened) await page.locator('#sidebar-close').click();
        assert.equal(await gameLink.getAttribute('href'), invite);
        await gameLink.focus();
        const [popup] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('Enter')]);
        await popup.waitForURL(invite);
        await popup.close();
      }
      assert.ok(
        (await page.locator('[data-path^="house."]').evaluateAll((els) => els.map((el) => el.max))).every(
          (max) => max === '50',
        ),
      );
      assert.equal(await page.locator('[data-path="masteries.accuracy"]').getAttribute('max'), '200');
      const amuletNote = /总等级|total level/i;
      assert.doesNotMatch(await page.locator('#issues').innerText(), amuletNote);
      assert.equal(await page.locator('#issues .issue-box').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.reload();
      assert.doesNotMatch(await page.locator('#issues').innerText(), amuletNote);
      assert.equal(await page.locator('#issues .issue-box').count(), 0);
      await page.waitForFunction(
        () =>
          document.querySelector('#simulation-status').hidden && !document.querySelector('#rows .pending'),
      );
      const combatScreenshot = `combat-${language}-${width}.png`;
      await page.screenshot({ path: path.join(output, combatScreenshot), fullPage: true });
      if (args.includes('--combat-only')) {
        await page.goto(base + '/mastery');
        assert.doesNotMatch(
          await page.locator('#optimizer-scenario').textContent(),
          /配装提示|loadout warnings/,
        );
        await page.evaluate(() => {
          const saved = JSON.parse(localStorage.getItem('dvi-simulator-v1'));
          saved.state.levels.ranged = 1;
          localStorage.setItem('dvi-simulator-v1', JSON.stringify(saved));
        });
        await page.goto(base + '/combat');
        assert.match(
          await page.locator('#issues').innerText(),
          language === 'zh' ? /等级不足，仍计入/ : /Level too low; included/,
        );
        assert.doesNotMatch(await page.locator('#issues').innerText(), amuletNote);
        await page.goto(base + '/mastery');
        assert.match(
          await page.locator('#optimizer-scenario').textContent(),
          language === 'zh' ? /配装提示/ : /loadout warnings/,
        );
        result.cases.push({ language, width, status: 'passed', screenshots: [combatScreenshot] });
        await context.close();
        continue;
      }
      const gather = gatheringDefaults();
      gather.levels.mining = 99;
      gather.jobSelection = 344;
      gather.simulationHours = 1;
      gather.hotSetting = 'off';
      gather.worldRarity = 100;
      await page.evaluate(({ key, gather }) => localStorage.setItem(key, JSON.stringify(gather)), {
        key: gatheringStorageKey,
        gather,
      });
      await page.goto(base + '/gather');
      const gatherEarring = page.locator('[data-gather-field="gear.earring.id"]');
      const gatherSpeed = page
        .locator('#gather-overview .stat')
        .filter({ hasText: /采集速度加成|Gather speed bonus/ })
        .locator('strong');
      assert.equal(await gatherSpeed.textContent(), '0%');
      await chooseItem(gatherEarring, String(game.earringIds.steadfast), 3);
      assert.equal(
        await gatherEarring.locator('xpath=ancestor::div[contains(@class,"gear-row")]/small').textContent(),
        language === 'zh' ? '全程速度加成 +7.3%' : 'Constant speed bonus +7.3%',
      );
      assert.equal(await gatherSpeed.textContent(), '+7.3%');
      assert.ok(
        (
          await page.locator('[data-gather-field^="house."]').evaluateAll((els) => els.map((el) => el.max))
        ).every((max) => max === '50'),
      );
      assert.match(
        await page.locator('[data-gather-field="jobSelection"] option[value="344"]').textContent(),
        language === 'zh' ? /纯净煤矿/ : /Pure coal/,
      );
      await page.waitForFunction(
        () =>
          document.getElementById('gather-344-level') &&
          document.querySelector('#gather-results .gather-progress')?.hidden &&
          !/计算中|Calculating/.test(document.querySelector('#gather-results tbody').textContent),
      );
      assert.ok(
        !/模拟失败|Simulation failed|invalidRoute/.test(await page.locator('#gather-results').innerText()),
      );
      const completed = page.locator('#gather-344-completed');
      await completed.locator('summary').press('Enter');
      // Level 99 pure coal with an Epic +0 earring: 1.295 × 1.07333… / 8 per tick.
      assert.equal(await completed.locator('.loot-line').last().locator('span').last().innerText(), '17.4%');
      await page.reload();
      assert.equal(await page.locator('[data-gather-field="jobSelection"]').inputValue(), '344');
      assert.equal(await gatherEarring.getAttribute('data-item-id'), String(game.earringIds.steadfast));
      await page.waitForFunction(
        () =>
          document.getElementById('gather-344-level') &&
          document.querySelector('#gather-results .gather-progress')?.hidden &&
          !/计算中|Calculating/.test(document.querySelector('#gather-results tbody').textContent),
      );
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const gatherScreenshot = `gather-${language}-${width}.png`;
      await page.screenshot({ path: path.join(output, gatherScreenshot), fullPage: true });
      await clickMenu(page, '#craft-nav');
      const craftEarring = page.locator('[data-craft-field="gear.earring.id"]');
      await chooseItem(craftEarring, String(game.earringIds.scholar));
      assert.match(
        await craftEarring.locator('xpath=ancestor::div[contains(@class,"gear-row")]/small').textContent(),
        language === 'zh' ? /额外热门加成/ : /Extra hot bonus/,
      );
      assert.equal(await page.locator('[data-craft-field="house.forge"]').getAttribute('max'), '50');
      await page.locator('[data-craft-rarity="4"]').click();
      await page.selectOption('#craft-group', 'Upgrades');
      await page.locator('#craft-search').fill('Colossus blade');
      const upgradeRow = page
        .locator('.craft-table tbody tr')
        .filter({ has: page.locator('[id="craft-upgrade-271:4-recipe"]') });
      const recipeName = upgradeRow.locator('td').first();
      assert.equal(await recipeName.locator('details, small').count(), 0);
      assert.equal(await recipeName.locator('.item-rarity[data-rarity="4"]').count(), 1);
      assert.doesNotMatch(await recipeName.innerText(), /·/);
      const upgradeCost = upgradeRow.locator('td').nth(5);
      await upgradeCost.locator('summary').click();
      for (const id of [4114, 4252])
        assert.equal(
          await upgradeCost
            .locator('.gather-item')
            .filter({ hasText: translatedItemName(id, language) })
            .count(),
          1,
        );
      assert.equal(await upgradeCost.locator('input').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const craftScreenshot = `craft-${language}-${width}.png`;
      await page.screenshot({ path: path.join(output, craftScreenshot), fullPage: true });
      await page.reload();
      await page.locator('#craft-section').waitFor({ state: 'visible' });
      assert.equal(await craftEarring.getAttribute('data-item-id'), String(game.earringIds.scholar));
      assert.equal(
        await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).build.skill, craftingStorageKey),
        'smithing',
      );
      await page.locator('[data-craft-skill="crafting"]').click();
      await page.locator('[data-craft-rarity="4"]').click();
      await page.selectOption('#craft-group', 'Fireworks');
      assert.equal(await page.locator('.craft-table tbody tr').count(), 9);
      assert.equal(await page.locator('[id="craft-421:4-recipe"]').count(), 0);
      const powder = page
        .locator('.craft-table .gather-item')
        .filter({ hasText: translatedItemName(700, language) })
        .first();
      await powder.locator('xpath=ancestor::details').evaluate((e) => (e.open = true));
      await page.waitForFunction(
        () => document.querySelector('.craft-progress').classList.contains('is-idle'),
        {},
        { timeout: 120000 },
      );
      assert.ok(
        !/制造计算失败|Crafting computation failed|invalidRoute|noSites/.test(
          await page.locator('#craft-results').innerText(),
        ),
      );
      assert.match(await powder.locator('span').first().innerText(), / 50$/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const fireworksScreenshot = `fireworks-${language}-${width}.png`;
      await page.screenshot({ path: path.join(output, fireworksScreenshot), fullPage: true });
      await page.reload();
      await page.selectOption('#craft-group', 'Fireworks');
      assert.equal(await page.locator('[id="craft-420:4-recipe"]').count(), 0);
      await powder.locator('xpath=ancestor::details').evaluate((e) => (e.open = true));
      assert.match(await powder.locator('span').first().innerText(), / 50$/);
      const enhance = { ...enhancementDefaults(), protect: true, protectFrom: 4, mastery: 200, target: 100 };
      delete enhance.lectern;
      await page.evaluate(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), {
        key: enhancementStorageKey,
        state: enhance,
      });
      await page.goto(base + '/enhance');
      const target = page.locator('[data-enhance-field="target"]'),
        mastery = page.locator('[data-enhance-field="mastery"]'),
        lectern = page.locator('[data-enhance-field="lectern"]');
      assert.equal(await lectern.inputValue(), '0');
      assert.equal(await lectern.getAttribute('max'), '50');
      assert.equal(await target.inputValue(), '100');
      assert.equal(await target.getAttribute('max'), '20');
      await page.locator('#enhance-results [role="alert"]').waitFor();
      assert.match(await page.locator('#enhance-results').innerText(), /\+20/);
      await page.reload();
      assert.equal(await target.inputValue(), '100');
      assert.equal(await page.locator('[data-enhance-field="protectFrom"]').inputValue(), '4');
      await page.locator('#enhance-mastery-settings').evaluate((el) => (el.open = true));
      assert.equal(await mastery.inputValue(), '200');
      assert.equal(await mastery.getAttribute('max'), '200');
      assert.equal(await page.locator('#enhance-bonus-mastery').textContent(), '+50%');
      await target.fill('20');
      await page.locator('.enhance-table tbody tr').first().waitFor();
      assert.equal(await page.locator('.enhance-table tbody tr').count(), 20);
      assert.equal(
        await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).mastery, enhancementStorageKey),
        200,
      );
      assert.match(await page.locator('.enhance-table tbody tr').nth(19).innerText(), /30%/);
      await page.locator('#enhance-home-settings').evaluate((el) => (el.open = true));
      await lectern.fill('7');
      assert.equal(
        await page.locator('.enhance-table tbody tr').nth(19).locator('td').nth(1).innerText(),
        '32%',
      );
      assert.equal(
        await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).lectern, enhancementStorageKey),
        7,
      );
      await page.reload();
      assert.equal(await lectern.inputValue(), '7');
      assert.equal(await target.inputValue(), '20');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const enhanceScreenshot = `enhance-${language}-${width}.png`;
      await page.screenshot({ path: path.join(output, enhanceScreenshot), fullPage: true });
      await page.locator('#enhance-mastery-settings').evaluate((el) => (el.open = true));
      await mastery.fill('201');
      await page.locator('#enhance-results [role="alert"]').waitFor();
      assert.equal(
        await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).mastery, enhancementStorageKey),
        200,
      );
      await mastery.fill('200');
      const current = page.locator('[data-enhance-field="current"]');
      await current.fill('100');
      await current.dispatchEvent('change');
      assert.equal(await current.evaluate((el) => document.activeElement === el), true);
      assert.equal(await target.getAttribute('max'), '100');
      await target.fill('100');
      await page.locator('.enhance-table tbody').waitFor();
      assert.match(
        await page.locator('.enhance-table tbody').innerText(),
        language === 'zh' ? /无需强化/ : /no enhancement needed/,
      );
      await page.reload();
      assert.equal(await page.locator('[data-enhance-field="current"]').inputValue(), '100');
      assert.equal(await target.inputValue(), '100');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const highScreenshot = `enhance-existing-${language}-${width}.png`;
      await page.screenshot({ path: path.join(output, highScreenshot), fullPage: true });
      await page.locator('#enhance-home-settings').evaluate((el) => (el.open = true));
      await page.locator('#enhance-mastery-settings').evaluate((el) => (el.open = true));
      await page.locator('[data-enhance-field="current"]').fill('0');
      await page.locator('[data-enhance-field="current"]').dispatchEvent('change');
      await target.fill('1');
      await lectern.fill('0');
      await mastery.fill('0');
      assert.equal(
        await page.locator('.enhance-inputs .stat').last().locator('strong').innerText(),
        language === 'zh' ? '2.40 秒' : '2.40 s',
      );
      const masteryState = masteryDefaults();
      masteryState.totalPoints = 100000;
      masteryState.current.enhance = 200;
      masteryState.target.enhance = 200;
      await page.evaluate(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), {
        key: masteryStorageKey,
        state: masteryState,
      });
      await page.goto(base + '/mastery');
      const card = page.locator('[data-mastery-row="enhance"]');
      assert.equal(await card.locator('[data-mastery-current="enhance"]').innerText(), '200');
      assert.equal(await card.locator('[data-mastery-field="target"]').getAttribute('max'), '200');
      assert.equal(await card.locator('[data-mastery-value="target"]').innerText(), '+50%');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const masteryScreenshot = `mastery-${language}-${width}.png`;
      await page.screenshot({ path: path.join(output, masteryScreenshot), fullPage: true });
      result.cases.push({
        language,
        width,
        status: 'passed',
        screenshots: [
          gatherScreenshot,
          combatScreenshot,
          craftScreenshot,
          fireworksScreenshot,
          enhanceScreenshot,
          highScreenshot,
          masteryScreenshot,
        ],
      });
      await context.close();
    }
  if (
    !option('--url') &&
    !args.includes('--combat-only') &&
    !args.includes('--caps-only') &&
    !args.includes('--combat-1225')
  ) {
    const captureBase = await serve('scripts/check-capture-browser.mjs'),
      page = await browser.newPage();
    await page.goto(captureBase);
    await page.waitForFunction(
      () => {
        const text = document.querySelector('#results').textContent;
        return text.includes('"PASS"') || text.includes('"error"');
      },
      {},
      { timeout: 20000 },
    );
    result.capture = JSON.parse(await page.locator('#results').textContent());
    assert.ok(result.capture.passed.includes('PASS'), JSON.stringify(result.capture));
  }
  assert.deepEqual(result.errors, []);
  result.status = 'passed';
  console.log(
    `PASS upstream browser: ${result.cases.length} bilingual/viewport cases${result.capture ? ', character capture passed' : ''}`,
  );
} catch (error) {
  result.status = 'failed';
  result.error = error.stack;
  throw error;
} finally {
  await fs.writeFile(path.join(output, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  if (browser) await browser.close();
  for (const server of servers) server.kill();
}
