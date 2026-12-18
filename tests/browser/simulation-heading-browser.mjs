import { chooseItem } from '../helpers/character-item.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { browserPath } from '../../scripts/release-common.mjs';
import { priceDefaults } from '../../src/shared/prices/item-prices.js';
import { selectLanguage } from '../helpers/sidebar.mjs';

const directory = path.resolve(process.argv[2] ?? '.test-artifacts/heading-status');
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
import { defaults } from '../../src/shared/combat/model.js';
try {
  if (server)
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => {
        throw Error('Server stopped');
      }),
    ]);
  browser = await chromium.launch({ headless: true, executablePath: await browserPath() });
  for (const section of ['combat', 'gather', 'craft'])
    for (const language of ['zh', 'en'])
      for (const width of section === 'combat' ? [1440, 390] : [1440, 390, 320]) {
        const context = await browser.newContext({ viewport: { width, height: 1000 } }),
          page = await context.newPage();
        page.setDefaultTimeout(20000);
        page.on('pageerror', (e) => results.errors.push(e.message));
        const state = defaults();
        state.manual.enemySelection = 'monster-1';
        state.manual.simulationHours = 1;
        state.manual.worldRarity = 12.5;
        const prices = priceDefaults();
        prices.preferences.autoImport = false;
        await context.addInitScript(
          ({ state, language, prices, section }) => {
            localStorage.setItem('dvi-simulator-v1', JSON.stringify({ state, language }));
            localStorage.setItem('dvi-item-prices-v1', JSON.stringify(prices));
            window.holdSimulation = true;
            const workerName = {
              combat: 'simulation-worker',
              gather: 'gathering-worker',
              craft: 'crafting-worker',
            }[section];
            window.simulationStarts = 0;
            window.characterSaves = 0;
            const write = Storage.prototype.setItem;
            Storage.prototype.setItem = function (key, value) {
              if (key === 'dvi-simulator-v1') window.characterSaves++;
              return write.call(this, key, value);
            };
            const OriginalWorker = Worker;
            window.Worker = class extends OriginalWorker {
              constructor(url, options) {
                super(url, options);
                if (String(url).includes(workerName)) {
                  window.simulationStarts++;
                  window.activeSimulation = this;
                }
              }
              terminate() {
                if (window.activeSimulation === this) window.activeSimulation = null;
                super.terminate();
              }
              postMessage(data, ...rest) {
                if (window.holdSimulation) return;
                return super.postMessage(data, ...rest);
              }
            };
          },
          { state, language, prices, section },
        );
        await page.goto(`${base}/${section}`);
        if (section !== 'combat') {
          const stats = await page.locator('.gather-stats:visible').evaluate((grid) => ({
            labels: [...grid.children].map((card) => card.querySelector('span').textContent),
            values: [...grid.children].map((card) => card.querySelector('strong').textContent),
            rows: new Set([...grid.children].map((card) => card.offsetTop)).size,
            fits:
              grid.scrollWidth === grid.clientWidth &&
              [...grid.children].every((card) => card.scrollWidth === card.clientWidth),
          }));
          const labels =
            language === 'zh'
              ? [
                  '经验加成',
                  ...(section === 'gather' ? ['采集速度加成', '幸运加成'] : ['制造速度加成']),
                  '移动速度',
                ]
              : [
                  'XP bonus',
                  ...(section === 'gather' ? ['Gather speed bonus', 'Luck bonus'] : ['Craft speed bonus']),
                  'Movement speed',
                ];
          assert.deepEqual(stats, {
            labels,
            values: [...labels.slice(1).map(() => '0%'), '100%'],
            rows: width === 1440 ? 1 : 2,
            fits: true,
          });
        }
        if (section === 'combat') {
          const cards = page.locator('#stats .stat');
          assert.ok(
            await cards.evaluateAll((cards) => cards.every((card) => card.scrollWidth === card.clientWidth)),
          );
          assert.equal(
            await cards.evaluateAll((cards) => new Set(cards.map((card) => card.offsetTop)).size),
            width === 1440 ? 1 : 3,
          );
          assert.deepEqual(
            await cards.locator('span').allTextContents(),
            language === 'zh'
              ? [
                  '最大伤害',
                  '最小伤害',
                  '命中',
                  '闪避',
                  '生命上限',
                  '力量',
                  '攻击间隔',
                  '掉落加成',
                  '移动速度',
                ]
              : [
                  'Max hit',
                  'Min hit',
                  'Accuracy',
                  'Evasion',
                  'Max HP',
                  'Strength',
                  'Attack interval',
                  'Drop bonus',
                  'Movement speed',
                ],
          );
          const values = await cards.locator('strong').allTextContents();
          for (const index of [0, 1, 2, 3, 4, 5]) assert.match(values[index], /^\d[\d,]*$/);
          assert.match(values[6], /^\d[\d,]*\.\d{2}(?: |$)/);
          assert.deepEqual(values.slice(7), ['+13%', '100%']);
          const food = page.locator('#combat-food');
          await food.evaluate((el) => (el.closest('details').open = true));
          await page.waitForFunction(() => !!window.activeSimulation);
          const counts = () => page.evaluate(() => [window.characterSaves, window.simulationStarts]);
          const [saves, workers] = await counts();
          const original = await food.inputValue();
          await food.click();
          const list = page.locator('#combat-food-list');
          const active = list.locator('[aria-selected=true]');
          assert.equal(await active.textContent(), await food.getAttribute('title'));
          assert.ok(
            await active.evaluate((row) => {
              const box = row.getBoundingClientRect(),
                menu = row.parentElement.getBoundingClientRect();
              return (
                box.top >= menu.top && box.bottom <= menu.bottom && menu.left >= 0 && menu.right <= innerWidth
              );
            }),
          );
          await food.fill('no-such-food');
          await food.press('Escape');
          assert.equal(await food.inputValue(), original);
          await food.click();
          const option = list.locator('[data-item-id="170"][data-tier="3"]');
          const title = await option.textContent();
          const color = await option.evaluate((el) => getComputedStyle(el).color);
          assert.equal(color, 'rgb(207, 165, 240)');
          await food.fill(title.replace('·', ' ').toUpperCase());
          assert.equal(await list.getByRole('option').count(), 1);
          await food.press('ArrowDown');
          assert.deepEqual(await counts(), [saves, workers]);
          const scroll = await page.evaluate(() => window.scrollY);
          await food.press('Enter');
          await page.waitForFunction((n) => window.simulationStarts > n, workers);
          assert.deepEqual(await counts(), [saves + 1, workers + 1]);
          assert.equal(await food.inputValue(), title.split('·')[0]);
          assert.equal(await food.getAttribute('title'), title);
          assert.ok((await food.getAttribute('aria-label')).endsWith(title));
          assert.deepEqual(
            await food.evaluate((el) => [
              el === document.activeElement,
              getComputedStyle(el).color,
              window.scrollY,
              JSON.parse(localStorage.getItem('dvi-simulator-v1')).state.food,
            ]),
            [true, color, scroll, { id: 170, tier: 3 }],
          );
          await food.press('Enter');
          assert.equal(await active.textContent(), title);
          await food.press('ArrowUp');
          await food.press('Tab');
          assert.equal(await food.getAttribute('aria-expanded'), 'false');
          assert.deepEqual(await counts(), [saves + 1, workers + 1]);
          await chooseItem(page.locator('[data-path="gear.mount.id"]'), '328');
          await page.locator('[data-path="brews.swift"]').selectOption('0');
          assert.equal(await cards.nth(8).locator('strong').textContent(), '134%');
          for (const lang of [language === 'zh' ? 'en' : 'zh', language]) {
            await selectLanguage(page, lang);
            const cell = page.locator('#rows td:first-child').first();
            assert.equal(await cell.locator('.enemy-name strong').count(), 1);
            assert.equal(await cell.locator('details, small').count(), 0);
            assert.equal(await cell.getAttribute('class'), null);
          }
        }
        const root =
          section === 'combat'
            ? '#combat-section'
            : section === 'gather'
              ? '#gather-results'
              : '#craft-recipes-panel';
        if (section === 'craft')
          assert.equal(
            await page.locator(root + ' h2').textContent(),
            language === 'zh' ? '制造任务' : 'Crafting tasks',
          );
        const status = page.locator(root + ' .simulation-progress');
        await status.waitFor({ state: 'visible' });
        await page.waitForFunction(() => !!window.activeSimulation);
        const table = page.locator(root + ' .task-table');
        const edges = await table.evaluate((el) => {
          const cells = el.rows[0].cells;
          const heading = el.closest('section').querySelector('.enemies-heading');
          return {
            singleLine: [...el.querySelectorAll('thead th, thead .sort-header')].every(
              (header) => getComputedStyle(header).whiteSpace === 'nowrap',
            ),
            left: getComputedStyle(cells[0]).paddingLeft,
            right: getComputedStyle(cells[cells.length - 1]).paddingRight,
            inset: getComputedStyle(heading).paddingLeft,
            overflow: el.parentElement.scrollWidth - el.parentElement.clientWidth,
          };
        });
        assert.ok(edges.singleLine);
        assert.equal(edges.left, edges.inset);
        assert.equal(edges.right, edges.inset);
        if (width === 1440) assert.equal(edges.overflow, 0);
        if (width <= 390) {
          const layout = await table.evaluate((el) => {
            const scroll = el.parentElement;
            const cells = el.rows[0].cells;
            const name = el.querySelector('.enemy-name strong');
            const action = el.querySelector('.work-upgrade-button');
            const icon = el.querySelector('.enemy-name .game-icon');
            return {
              visible: [...cells].filter(
                (cell) => cell.offsetLeft - cells[0].offsetLeft + cell.offsetWidth <= scroll.clientWidth,
              ).length,
              name: getComputedStyle(name).whiteSpace,
              action: getComputedStyle(action).whiteSpace,
              icon: icon.offsetWidth,
              fits: cells[0].offsetWidth + cells[cells.length - 1].offsetWidth <= scroll.clientWidth,
            };
          });
          assert.ok(layout.visible >= (width === 390 && language === 'zh' ? 4 : 2), JSON.stringify(layout));
          assert.equal(layout.name, 'nowrap');
          assert.equal(layout.action, 'nowrap');
          assert.equal(layout.icon, 20);
          assert.ok(layout.fits);
        }
        const rerun = page.locator(
          section === 'combat' ? '#rerun-combat' : section === 'gather' ? '#gather-rerun' : '#craft-rerun',
        );
        assert.ok(
          await rerun.evaluate((button) => {
            const next = button.nextElementSibling;
            const a = button.getBoundingClientRect(),
              b = next.getBoundingClientRect();
            return (
              next.id.endsWith('-simulation-title') &&
              a.right <= b.left &&
              a.bottom > b.top &&
              b.bottom > a.top
            );
          }),
        );
        if (section !== 'craft') {
          assert.ok(
            await page.locator(root + ' .target-toolbar').evaluate(
              (toolbar, label) => {
                const select = toolbar.querySelector('select'),
                  search = toolbar.querySelector('input[type="search"]');
                const a = select.getBoundingClientRect(),
                  b = search.getBoundingClientRect();
                return (
                  toolbar.firstElementChild === select &&
                  !toolbar.querySelector('label') &&
                  select.getAttribute('aria-label') === label &&
                  a.right <= b.left &&
                  a.bottom > b.top &&
                  b.bottom > a.top &&
                  !toolbar
                    .closest('.enemies')
                    .querySelector(
                      '.result-settings-panel select[data-path="manual.enemySelection"],.result-settings-panel select[data-gather-field="jobSelection"]',
                    )
                );
              },
              section === 'combat'
                ? language === 'zh'
                  ? '敌人'
                  : 'Enemies'
                : language === 'zh'
                  ? '任务'
                  : 'Task',
            ),
          );
        }
        const check = async () => {
          assert.ok(
            await status.evaluate((el) => {
              const heading = el.parentElement,
                box = el.getBoundingClientRect(),
                parent = heading.getBoundingClientRect();
              const buttons = heading.querySelector('.result-settings-buttons'),
                actions = buttons.getBoundingClientRect();
              return (
                heading.classList.contains('simulation-heading') &&
                heading.lastElementChild === buttons &&
                getComputedStyle(el).textAlign === 'right' &&
                (box.right <= actions.left + 1 || box.bottom <= actions.top + 1) &&
                Math.abs(
                  actions.right - (parent.right - parseFloat(getComputedStyle(heading).paddingRight)),
                ) < 2
              );
            }),
          );
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        };
        await check();
        if (section !== 'combat') {
          const priceToggle = page.locator(`#${section}-prices-title`);
          await priceToggle.press('Enter');
          const priceSource = page.locator(`#${section}-prices-panel select`).first();
          await priceSource.focus();
          await page.evaluate(() =>
            window.activeSimulation.onmessage({ data: { progress: { completed: 1, total: 8 } } }),
          );
          await page.waitForFunction(
            (selector) => document.querySelector(selector).textContent.includes('1/8'),
            root + ' .simulation-progress',
          );
          await check();
          assert.ok(await priceSource.evaluate((el) => el === document.activeElement));
          assert.equal(await priceToggle.getAttribute('aria-expanded'), 'true');
          await priceToggle.press('Space');
        }
        await status.scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(directory, `${section}-${language}-${width}-running.png`) });
        await page.evaluate(() =>
          window.activeSimulation.onmessage({ data: { error: 'invalidRoute', done: true } }),
        );
        await page.waitForFunction(
          (selector) =>
            document.querySelector(selector).textContent.includes('invalidRoute') ||
            document.querySelector(selector).textContent.includes('路线') ||
            document.querySelector(selector).textContent.includes('route'),
          root + ' .simulation-progress',
        );
        await check();
        await status.scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(directory, `${section}-${language}-${width}-failed.png`) });
        await page.evaluate(() => (window.holdSimulation = false));
        await page.locator(`#${section}-prices-title`).click();
        await rerun.click();
        assert.ok(await page.locator(`#${section}-prices-panel`).isHidden());
        await status.waitFor({ state: 'hidden' });
        results.cases.push(
          `${section} ${language} ${width}: header controls, filters, progress, failure and rerun`,
        );
        await context.close();
      }
  assert.deepEqual(results.errors, []);
} catch (error) {
  results.errors.push(error.stack ?? String(error));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server?.kill();
  await fs.writeFile(path.join(directory, 'results.json'), JSON.stringify(results, null, 2) + '\n');
}
console.log(JSON.stringify(results, null, 2));
