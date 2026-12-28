import { gunzipSync } from 'node:zlib';
import { filterSnapshot } from '../../src/core/snapshot.js';
import { chooseItem } from '../helpers/character-item.mjs';
import assert from 'node:assert/strict';
import { clickMenu, selectLanguage } from '../helpers/sidebar.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { browserPath } from '../../scripts/release-common.mjs';
import { createScenario } from '../../src/shared/combat/simulation.js';
import { game, preset } from '../../src/shared/combat/model.js';
import { craftingSkills, craftingSlots } from '../../src/shared/work/crafting-model.js';
import { gatheringSkills, gatheringSlots } from '../../src/shared/work/gathering-model.js';
import { priceDefaults } from '../../src/shared/prices/item-prices.js';
const out = path.resolve(process.argv[2] ?? '.test-artifacts/character-auto-import/browser');
await fs.mkdir(out, { recursive: true });
const socket = net.createServer();
socket.listen(0, '127.0.0.1');
await once(socket, 'listening');
const port = socket.address().port;
await new Promise((resolve) => socket.close(resolve));
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let browser, page;
const result = { cases: [], errors: [] };
try {
  await once(server.stdout, 'data');
  browser = await chromium.launch({ headless: true, executablePath: await browserPath() });
  const { player } = createScenario({});
  for (const skill of [
    ...craftingSkills,
    ...gatheringSkills,
    'melee',
    'ranged',
    'magic',
    'defence',
    'hitpoints',
    'enhancing',
  ])
    player.skills[skill] = game.levelXp(55);
  for (const slot of [...craftingSlots, ...gatheringSlots]) player.equipment[slot] = null;
  Object.assign(player, {
    id: 123456,
    name: 'Alice',
    house: {},
    houseFurniture: {},
    masteries: {},
    masteryPage: 1,
    masteryAway: { 2: { xp: 7, enhance: 8 } },
    masterySkills: { melee: 2, mining: 2, smithing: 2, enhancing: 2 },
    perks: { pockets: 2 },
    ironman: false,
    homeBank: 2,
    bank: { 1: 5 },
    pack: [{ itemId: 1, qty: 2 }],
    overflow: {},
    collections: { 40: 9 },
  });
  const snapshot = JSON.parse(
    JSON.stringify({
      version: 2,
      capturedAt: Date.now(),
      worldBuffsVersion: 1,
      worldTick: player.lastTick,
      worldBuffs: [],
      guild: null,
      player,
    }),
  );
  const build = preset('ranged');
  build.manual.simulationHours = 1;
  build.manual.enemySelection = 'monster-1';
  const prices = priceDefaults();
  prices.preferences.autoImport = false;
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const usageRequests = [],
    snapshotRequests = [];
  context.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/snapshot') snapshotRequests.push(request);
    if (new URL(request.url()).pathname === '/api/usage') usageRequests.push(request);
  });
  await context.addInitScript(
    ({ snapshot, build, prices }) => {
      if (!localStorage.getItem('dvi-simulator-v1'))
        localStorage.setItem('dvi-simulator-v1', JSON.stringify({ language: 'zh', state: build }));
      localStorage.setItem('dvi-item-prices-v1', JSON.stringify(prices));
      window.bridge = { snapshot, reads: 0, hold: false, pending: [] };
      const seen = new Set();
      window.respond = () => {
        const entry = window.bridge.pending.shift();
        if (entry)
          document.dispatchEvent(
            new CustomEvent('dvi-character-response', { detail: JSON.stringify(entry) }),
          );
      };
      document.addEventListener('dvi-character-request', (event) => {
        const req = JSON.parse(event.detail);
        if (seen.has(req.id)) return;
        seen.add(req.id);
        const data = { source: 'dvi-character-script', version: '2.4', id: req.id };
        if (req.action === 'read') {
          window.bridge.reads++;
          data.snapshot = structuredClone(window.bridge.snapshot);
          if (window.bridge.hold) {
            window.bridge.pending.push(data);
            return;
          }
        }
        document.dispatchEvent(new CustomEvent('dvi-character-response', { detail: JSON.stringify(data) }));
      });
    },
    { snapshot, build, prices },
  );
  await context.route('https://deepveinidle.com/api/market/prices.json', (route) => {
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        game: 'Deep Vein Idle',
        generatedAt: new Date().toISOString(),
        refreshSeconds: 60,
        items: { 40: { lowestSell: 20, highestBuy: 10 } },
      }),
    });
  });
  page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => result.errors.push(e.message));
  const flag = (p, k) => page.locator(`[data-character-page="${p}"][data-character-update="${k}"]`);
  const showSettings = async (p) => {
    const config = flag(p, 'config');
    if (!(await config.isVisible())) await config.locator('xpath=ancestor::details[1]/summary').click();
  };
  const status = (p) => page.locator(p === 'combat' ? '#import-status' : `#${p}-import-status`);
  const wait = async (p) => {
    const button = p === 'combat' ? 'import-character' : `${p}-import`;
    await page.waitForFunction((id) => !document.getElementById(id)?.disabled, button);
  };
  const focus = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const stock = () => page.evaluate(() => JSON.parse(localStorage.getItem('dvi-crafting-config-v1')));
  const combatButtonSizes = new Map();
  const skillGap = 7;
  const extraSections =
    '#perk-settings,#other-settings,#gather-perks,#gather-other,#craft-perks,#craft-other';
  const perkLimits = Object.fromEntries(game.perks.map(({ id, ranks }) => [id, ranks]));
  for (const width of [
    1816, 1751, 1750, 1366, 1001, 1000, 800, 741, 740, 650, 481, 480, 390, 370, 360, 350, 320,
  ])
    for (const language of ['zh', 'en'])
      for (const p of ['combat', 'gather', 'craft']) {
        await page.setViewportSize({ width, height: 768 });
        await page.goto(`http://127.0.0.1:${port}/${p}`);
        await selectLanguage(page, language);
        await page.waitForFunction(() =>
          document.querySelector('#sidebar-script [data-connection-state="ready"]'),
        );
        assert.equal(await page.locator('#app a[href="/src/character-import.user.js"]').count(), 0);
        assert.equal(await status(p).textContent(), '');
        const panel = page.locator(`#${p}-character-panel`);
        for (const id of [`${p}-character-panel`]) {
          assert.equal(await page.locator(`details[id="${id}"],[id="${id}"] > summary`).count(), 0);
        }
        const notes = panel.locator('[data-character-notes]');
        const summary = panel.locator('.character-settings summary');
        const gearGroups = panel.locator('.character-gear-groups > details');
        assert.deepEqual(await gearGroups.locator('summary').allTextContents(), [
          ...(p === 'combat' ? [] : [language === 'zh' ? '工具' : 'Tools']),
          language === 'zh' ? '装备' : 'Equipment',
        ]);
        if (p !== 'combat' && width === 390) {
          const summary = gearGroups.first().locator('summary');
          await summary.press('Enter');
          assert.equal(await gearGroups.first().locator('.gear-row').first().isVisible(), false);
          assert.equal(await gearGroups.last().locator('.gear-row').first().isVisible(), true);
          await summary.press('Enter');
        }
        const effect = panel.locator('.gear-stats').first();
        if (width === 1816 && language === 'zh') {
          assert.equal(await notes.isChecked(), false);
          assert.equal(await effect.isVisible(), false);
          await summary.press('Enter');
          await notes.check();
          await notes.press('Escape');
          assert.ok(await summary.evaluate((el) => document.activeElement === el));
        }
        assert.ok(await notes.isChecked());
        assert.ok(await effect.isVisible());
        const extra = panel.locator(extraSections);
        const closedGroups = panel.locator('details.config-detail:not([open])');
        assert.equal(await closedGroups.count(), 0);
        if (width === 1366 && language === 'zh') {
          for (const summary of await extra.locator('summary').all()) await summary.press('Enter');
          await selectLanguage(page, 'en');
          assert.deepEqual(await extra.evaluateAll((groups) => groups.map((group) => group.open)), [
            false,
            false,
          ]);
          await selectLanguage(page, 'zh');
          for (const summary of await extra.locator('summary').all()) await summary.press('Enter');
        }
        const layout = await panel.evaluate(
          (element, { extraSections, perkLimits }) => {
            const rect = (el) => el.getBoundingClientRect();
            const near = (a, b) => Math.abs(a - b) < 0.1;
            const tracks = (grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').map(parseFloat);
            const equalTracks = (grid) => {
              const widths = tracks(grid);
              return widths.every((width) => near(width, widths[0]));
            };
            const pairs = [...element.querySelectorAll('.character-skill')];
            const buttons = pairs.map((pair) => pair.querySelector('button'));
            const action = rect(element.querySelector('.character-import-action')),
              settings = rect(element.querySelector('.character-settings summary'));
            const home = element.querySelector('[id$="-home"],#home-settings');
            const bonuses = [...element.querySelectorAll('.character-bonus-field')];
            const inlineField = (field) => {
              const label = rect(field.querySelector('span')),
                input = field.querySelector('input,select'),
                control = rect(input);
              const gap = parseFloat(getComputedStyle(field).columnGap);
              return (
                label.right <= control.left &&
                label.top < control.bottom &&
                label.bottom > control.top &&
                near(2 * label.width + gap, rect(field).width) &&
                near(control.right, rect(field).right) &&
                (input.type === 'checkbox' || near(label.width, control.width))
              );
            };
            const gear = element.querySelector(
              '.character-gear-groups > details:last-child .character-equipment',
            );
            const groupGrid = element.querySelector('.character-groups');
            const equipment = rect(gear.parentElement),
              groups = rect(groupGrid);
            const build = element.closest('.character-build'),
              panel = rect(build);
            const results = build.parentElement.querySelector('.enemies');
            const taskCells = results.querySelectorAll('.task-table td');
            const simulation = results.querySelector('[id$="-simulation-panel"]');
            const stats = rect(build.parentElement.querySelector('.stats')),
              table = rect(build.parentElement.querySelector('.enemies'));
            const available = rect(element.querySelector('.character-loadout')).width;
            const labelStyle = (label) => {
              const { color, fontSize, fontFamily, fontWeight, lineHeight } = getComputedStyle(label);
              return [color, fontSize, fontFamily, fontWeight, lineHeight].join('|');
            };
            const referenceLabelStyle = labelStyle(element.querySelector('.gear-name > span'));
            const foodChoice = element.querySelector('.character-food-choice');
            const foodRow = foodChoice ? [...foodChoice.children].map(rect) : null;
            const foodNote = element.querySelector('#combat-food-healing');
            const foodPerTrip = element.querySelector('[data-path="manual.foodPerTrip"]');
            const eatAt = element.querySelector('[data-path="eatAt"]');
            const foodBuffs = [...element.querySelectorAll('#food-settings .check')];
            const selectStyle = (select) => {
              const { fontSize, height, paddingLeft, paddingTop } = getComputedStyle(select);
              return [fontSize, height, paddingLeft, paddingTop].join('|');
            };
            const potionSelect = element.querySelector('.character-potions select');
            const potionNote = element.querySelector('.character-potions .micro');
            const potions = potionSelect.closest('.character-potions');
            const labels = [...element.querySelectorAll('.gear-name>span,.character-bonus-field label>span')];
            const levelInputs = pairs.map((pair) => pair.querySelector('input'));
            return {
              pairs: pairs.length,
              aligned: pairs.every(
                (pair) => rect(pair.querySelector('button')).right < rect(pair.querySelector('input')).left,
              ),
              buttonSizes: buttons.map((button) => ({
                width: rect(button).width,
                height: rect(button).height,
              })),
              buttonLabelsFit: buttons.every((button) => {
                if (getComputedStyle(button).fontSize !== '14px') return false;
                const range = document.createRange();
                range.selectNodeContents(button);
                const label = range.getBoundingClientRect(),
                  bounds = rect(button);
                return label.left >= bounds.left && label.right <= bounds.right;
              }),
              combatLevels:
                element.id === 'combat-character-panel'
                  ? {
                      order: levelInputs.map((input) => input.dataset.path),
                      buttonsDisabled: buttons.map((button) => button.disabled),
                      editableLevels: levelInputs.every((input) => !input.disabled && !input.readOnly),
                      rowCount: new Set(pairs.map((pair) => rect(pair).top)).size,
                      adjacent: pairs
                        .slice(1)
                        .every(
                          (pair, index) =>
                            rect(pair).top !== rect(pairs[index]).top ||
                            Math.abs(rect(pair).left - rect(pairs[index]).right - 7) < 1,
                        ),
                    }
                  : null,
              importOrder:
                action.right < settings.left && action.top < settings.bottom && settings.top < action.bottom,
              importToolsMoved:
                !element.querySelector(
                  '.character-import,[data-script-indicator],a[href="/src/character-import.user.js"]',
                ) &&
                simulation.hidden &&
                results.querySelector('[id$="-prices-panel"]').hidden,
              extraOpen: [...element.querySelectorAll(extraSections)].filter(
                (details) => details.open && details.parentElement.matches('.character-groups'),
              ).length,
              depotSelectors: element.querySelectorAll(
                '[data-path="homeBank"],[data-gather-field="homeBank"],[data-craft-field="homeBank"]',
              ).length,
              home: home.open,
              homeNotes: home.querySelectorAll('.character-bonus-note').length,
              taskFonts:
                taskCells.length > 0 &&
                [
                  ...taskCells,
                  ...results.querySelectorAll('.task-table :is(.enemy-name strong, .work-upgrade-button)'),
                ].every((el) => getComputedStyle(el).fontSize === '14px'),
              matchingFieldSizes: [
                ...element.querySelectorAll(
                  '.character-build-fields :is(label, select, option, input, .compact-select-label, .consumable-current)',
                ),
              ].every((field) => {
                const size = innerWidth <= 480 && !field.matches('label') ? 16 : 14;
                return getComputedStyle(field).fontSize === size + 'px';
              }),
              matchingFieldLabels:
                labels.length > 0 &&
                labels.every(
                  (label) =>
                    labelStyle(label) === referenceLabelStyle && getComputedStyle(label).fontSize === '14px',
                ),
              inlineFields: [
                ...groupGrid.querySelectorAll('.character-field-grid :is(.number-field,.potion,.check)'),
              ].every(inlineField),
              equalColumns:
                equalTracks(groupGrid.parentElement) &&
                [...groupGrid.querySelectorAll('.character-field-grid')].every(equalTracks),
              groupColumns: tracks(groupGrid.parentElement).length,
              combinedPotions: [...potions.querySelectorAll('select.character-rarity')].every(
                (control) =>
                  control.offsetHeight === (innerWidth <= 480 ? 32 : 28) &&
                  near(rect(control).width, rect(control.parentElement).width) &&
                  [...control.options].every((choice) => choice.textContent.includes('·')),
              ),
              potionColumns: tracks(potions).length,
              foodRow:
                foodRow === null ||
                (foodRow.length === 1 &&
                  near(foodRow[0].width, rect(foodChoice).width) &&
                  foodChoice.querySelector('input').hasAttribute('aria-label') &&
                  rect(foodPerTrip).bottom <= rect(eatAt).top &&
                  foodRow[0].right === rect(foodPerTrip).right &&
                  foodRow[0].right === rect(eatAt).right &&
                  foodBuffs.length === 2 &&
                  foodBuffs.every((buff, index) => {
                    const note = buff.nextElementSibling;
                    return (
                      near(rect(buff).left, rect([foodPerTrip, eatAt][index].closest('label')).left) &&
                      rect(note).top >= rect(buff).bottom &&
                      near(rect(note).width, rect(buff).width) &&
                      buff.querySelector('input').getAttribute('aria-describedby') === note.id
                    );
                  }) &&
                  rect(foodNote).top >= rect(foodChoice).bottom &&
                  rect(foodNote).width === rect(foodChoice).width &&
                  [...foodChoice.querySelectorAll('input')].every(
                    (select) => selectStyle(select) === selectStyle(potionSelect),
                  ) &&
                  labelStyle(foodNote) === labelStyle(potionNote)),
              bonusRows: bonuses.every((field) => {
                const input = field.querySelector('input'),
                  note = field.querySelector('.character-bonus-note');
                const perk = note.id.match(/-perks-(\w+)$/)?.[1];
                const max = perk ? perkLimits[perk] : input.closest('details') === home ? 50 : 200;
                const label = input.closest('label');
                return (
                  input.min === '0' &&
                  input.max === String(max) &&
                  input.step === '1' &&
                  rect(note).top >= rect(label).bottom &&
                  rect(note).width === rect(label).width &&
                  input.getAttribute('aria-describedby') === note.id
                );
              }),
              gearRows: [...element.querySelectorAll('.character-equipment > .gear-row')].every((row) => {
                const label = rect(row.querySelector('.gear-name span')),
                  item = rect(row.querySelector('.gear-name input'));
                const enhance = rect(row.querySelector('.enhance'));
                const effect = rect(row.querySelector('small.gear-stats')),
                  bounds = rect(row);
                const gap = parseFloat(getComputedStyle(row).columnGap);
                return (
                  near(label.left, bounds.left) &&
                  near(enhance.right, bounds.right) &&
                  [item.left - label.right, enhance.left - item.right].every((space) => near(space, gap)) &&
                  near(enhance.width, label.width) &&
                  near(item.width, 3 * label.width + 2 * gap) &&
                  [label, enhance].every((control) =>
                    near(control.top + control.bottom, item.top + item.bottom),
                  ) &&
                  effect.top >= Math.max(label.bottom, item.bottom, enhance.bottom) &&
                  near(effect.width, bounds.width)
                );
              }),
              allGear: element.querySelectorAll('[data-path="manual.allGear"]').length,
              loadout: {
                beside: groups.left >= equipment.right && Math.abs(groups.top - equipment.top) < 1,
                below: groups.top >= equipment.bottom && Math.abs(groups.left - equipment.left) < 1,
                equipmentWidth: equipment.width,
                groupWidth: rect(groupGrid.firstElementChild).width,
                toolWidth: gear.parentElement.previousElementSibling?.getBoundingClientRect().width,
                available,
                nameWidth: rect(gear.querySelector('.gear-name input')).width,
                equipmentColumns: getComputedStyle(gear).gridTemplateColumns.split(' ').length,
              },
              simulationLayout: {
                ordered:
                  panel.top >= stats.bottom &&
                  rect(results).top >= panel.bottom &&
                  table.top >= rect(results).top,
                aligned: near(rect(results).left, panel.left) && near(rect(results).width, panel.width),
                split: Boolean(element.closest('.page-stack').querySelector('.config-column')),
                scrollMode: getComputedStyle(build.parentElement).overflowY,
                viewportFixed: document.documentElement.scrollHeight <= innerHeight + 1,
              },
              overflow: document.documentElement.scrollWidth > innerWidth,
            };
          },
          { extraSections, perkLimits },
        );
        const { buttonSizes, loadout, combatLevels, groupColumns, potionColumns, simulationLayout, ...rest } =
          layout;
        assert.deepEqual(
          rest,
          {
            pairs: { combat: 5, gather: 4, craft: 6 }[p],
            aligned: true,
            buttonLabelsFit: true,
            importOrder: true,
            importToolsMoved: true,
            extraOpen: 2,
            depotSelectors: 0,
            home: true,
            homeNotes: p === 'gather' ? 5 : 6,
            taskFonts: true,
            matchingFieldSizes: true,
            matchingFieldLabels: true,
            inlineFields: true,
            combinedPotions: true,
            equalColumns: true,
            foodRow: true,
            bonusRows: true,
            gearRows: true,
            allGear: 0,
            overflow: false,
          },
          `${p} ${language} ${width}`,
        );
        const wide = width > 650 && loadout.available >= 650;
        const columns = wide ? 2 * Math.min(8, Math.floor((loadout.available + 8) / 134)) : 1;
        assert.equal(groupColumns, columns);
        assert.equal(potionColumns, 1);
        assert.equal(loadout.equipmentColumns, 1);
        assert.ok(
          simulationLayout.ordered && simulationLayout.aligned && !simulationLayout.split,
          `${p} ${language} ${width}: single-column panels`,
        );
        if (width > 740) {
          assert.equal(simulationLayout.scrollMode, 'auto');
          assert.ok(simulationLayout.viewportFixed);
        } else assert.notEqual(simulationLayout.scrollMode, 'auto');
        const ironman = panel.getByRole('checkbox', {
          name: language === 'zh' ? '铁人模式' : 'Ironman',
          exact: true,
        });
        assert.equal(
          await ironman.locator('xpath=../following-sibling::p').textContent(),
          language === 'zh' ? '不掉落坐骑' : 'No mount drops',
        );
        if (p === 'combat') {
          const [fed, rooted, damage, protection] =
            language === 'zh'
              ? ['饱食', '扎根', '伤害 +25%', '受到伤害 -20%']
              : ['Fed', 'Rooted', 'Damage +25%', 'Damage taken -20%'];
          assert.equal(await panel.getByRole('checkbox', { name: fed, exact: true }).count(), 1);
          assert.equal(await panel.getByRole('checkbox', { name: rooted, exact: true }).count(), 1);
          assert.equal(await panel.locator('#combat-food-fed-note').textContent(), damage);
          assert.equal(await panel.locator('#combat-food-rooted-note').textContent(), protection);
        }
        const skillPairWidth = loadout.available < 339 ? 158 : 166;
        if (width === 370 && p === 'combat') assert.equal(combatLevels.rowCount, 3);
        const viewport = `${language} ${width}`;
        if (p === 'combat')
          assert.deepEqual(
            combatLevels,
            {
              order: ['melee', 'ranged', 'magic', 'defence', 'hitpoints'].map((skill) => `levels.${skill}`),
              buttonsDisabled: [false, false, false, true, true],
              editableLevels: true,
              rowCount: Math.ceil(
                5 / Math.max(1, Math.floor((loadout.available + skillGap) / (skillPairWidth + skillGap))),
              ),
              adjacent: true,
            },
            `${viewport}: combat levels`,
          );
        if (p === 'combat') combatButtonSizes.set(viewport, buttonSizes[0]);
        const baseline = combatButtonSizes.get(viewport);
        assert.ok(
          buttonSizes.every(
            (size) => Math.abs(size.width - baseline.width) < 1 && size.height === baseline.height,
          ),
          `${p} ${viewport}: skill button sizes ${JSON.stringify(buttonSizes)}`,
        );
        if (wide) {
          const track = (loadout.available + 8) / columns;
          assert.ok(Math.abs(loadout.groupWidth + 8 - 2 * track) < 1);
          assert.ok(
            loadout.beside && Math.abs(loadout.equipmentWidth + 8 - (p === 'combat' ? 4 : 3) * track) < 1,
            `${p} ${language}: wide layout ${JSON.stringify(loadout)}`,
          );
          assert.ok(loadout.nameWidth >= 100);
          if (p !== 'combat') assert.ok(Math.abs(loadout.toolWidth - loadout.equipmentWidth) < 1);
        } else {
          assert.ok(
            loadout.below && Math.abs(loadout.equipmentWidth - loadout.available) < 1,
            `${p} ${viewport}: stacked layout ${JSON.stringify(loadout)}`,
          );
        }
        if (width <= 650) {
          const expectedWidth = loadout.available >= 260 ? (loadout.available - 8) / 2 : loadout.available;
          assert.ok(Math.abs(loadout.groupWidth - expectedWidth) < 1, `${p} ${viewport}: group width`);
        }
        const extraLayouts = await panel.evaluate((element, extraSections) => {
          const bounds = (node) => node.getBoundingClientRect();
          const mastery = element.querySelector('.character-bonus-field label');
          const masteryStyle = getComputedStyle(mastery);
          return [...element.querySelectorAll(extraSections)].map((details) => {
            const grid = details.querySelector(':scope > .character-field-grid');
            const cells = [...grid.children];
            const columns = new Set(cells.map((cell) => bounds(cell).left)).size;
            const fields = cells.every((cell) => {
              const label = cell.matches('label') ? cell : cell.querySelector('label');
              const span = label.querySelector('span'),
                control = label.querySelector('input,select');
              const style = getComputedStyle(label);
              return (
                bounds(span).right < bounds(control).left &&
                style.color === masteryStyle.color &&
                style.fontSize === masteryStyle.fontSize &&
                style.columnGap === masteryStyle.columnGap
              );
            });
            const notes = [...grid.querySelectorAll('.micro')];
            const notesMatch = notes.every((note) => {
              const label = bounds(note.previousElementSibling);
              return bounds(note).top >= label.bottom && bounds(note).width === label.width;
            });
            const overflow = document.documentElement.scrollWidth > innerWidth;
            return { columns, fields, notes: notes.length, notesMatch, overflow };
          });
        }, extraSections);
        assert.deepEqual(
          extraLayouts,
          [3, p === 'gather' ? 3 : 2].map((notes) => ({
            columns: 1,
            fields: true,
            notes,
            notesMatch: true,
            overflow: false,
          })),
          `${p} ${viewport}: perks and other match the mastery grid`,
        );
        if (width === 1366 && language === 'zh') {
          if (p === 'combat') {
            const food = panel.locator('#combat-food');
            const note = panel.locator('#combat-food-healing');
            await chooseItem(food, '170');
            assert.equal(await note.textContent(), '基础恢复 3 点生命值 · 实际恢复 3 点生命值');
            await chooseItem(food, 170, 1);
            assert.equal(await note.textContent(), '基础恢复 4 点生命值 · 实际恢复 4 点生命值');
            await panel.locator('[data-path="meals"]').fill('10');
            assert.equal(await note.textContent(), '基础恢复 4 点生命值 · 实际恢复 5 点生命值');
            await panel.locator('[data-path="brews.nourish"]').selectOption('4');
            assert.equal(await note.textContent(), '基础恢复 4 点生命值 · 实际恢复 8 点生命值');
            await page.reload();
            assert.equal(await closedGroups.count(), 0);
            assert.equal(await food.getAttribute('data-item-id'), '170');
            assert.equal(await food.getAttribute('data-tier'), '1');
            assert.equal(await note.textContent(), '基础恢复 4 点生命值 · 实际恢复 8 点生命值');
            await selectLanguage(page, 'en');
            assert.equal(await note.textContent(), 'Base healing 4 HP · Actual healing 8 HP');
            await selectLanguage(page, 'zh');
          }
          await panel.locator('.character-build-heading h2').click();
          assert.equal(await panel.locator('.character-import-action').isVisible(), true);
          const skillButtons = panel.locator('.character-skill button[aria-pressed]');
          const selected = await skillButtons.evaluateAll((buttons) =>
            buttons.findIndex((button) => button.getAttribute('aria-pressed') === 'true'),
          );
          const pair = panel.locator('.character-skill:has(button[aria-pressed])').last(),
            level = pair.locator('input'),
            skill = pair.locator('button');
          const visibleFields = panel.locator(
            '.character-equipment .gear-row:visible, .character-groups input:visible',
          );
          const fieldCount = await visibleFields.count();
          assert.equal(await skill.getAttribute('aria-pressed'), 'false');
          await level.fill('42');
          await skill.click();
          assert.equal(await skill.getAttribute('aria-pressed'), 'true');
          assert.equal(await level.inputValue(), '42');
          assert.equal(await visibleFields.count(), fieldCount);
          await skillButtons.nth(selected).click();
          const dataField = p === 'combat' ? 'data-path' : `data-${p}-field`;
          const mastery = panel.locator(`[${dataField}="masteries.xp"]`);
          const room = { combat: 'target', gather: 'mine', craft: 'forge' }[p];
          const homeLevel = panel.locator(`[${dataField}="house.${room}"]`);
          await mastery.fill('13');
          assert.equal(await panel.locator(`#${p}-bonus-masteries-xp`).textContent(), '当前加成 +6.5%');
          await mastery.blur();
          assert.equal(await mastery.inputValue(), '13');
          await homeLevel.fill('7');
          assert.match(
            await panel.locator(`#${p}-bonus-house-${room}`).textContent(),
            p === 'combat' ? /\+3\.5%$/ : /\+7\.0%$/,
          );
          await homeLevel.blur();
          assert.equal(await homeLevel.inputValue(), '7');
          if (p === 'craft') {
            const labLevel = panel.locator('[data-craft-field="house.lab"]');
            await labLevel.fill('7');
            assert.equal(
              await panel.locator('#craft-bonus-house-lab').textContent(),
              '溶解速度 +7.0%（不加速钥匙）',
            );
            await labLevel.blur();
            assert.equal(await labLevel.inputValue(), '7');
          }
          const perkEffects = {
            combat: [
              ['pockets', '3', '背包容量 +3 格'],
              ['meals', '7', '食物恢复 +18%'],
              ['rest', '4', '泉水每点恢复时间缩短 2.4 秒'],
            ],
            gather: [
              ['pockets', '3', '背包容量 +3 格'],
              ['quick', '5', '采集速度 +2.5%'],
              ['hands', '7', '偷窃被抓概率相对降低 21%'],
            ],
            craft: [
              ['pockets', '3', '背包容量 +3 格'],
              ['quick', '5', '制造速度 +2.5%'],
              ['hands', '7', '烹饪烧焦概率相对降低 21%'],
            ],
          }[p];
          assert.equal(await panel.locator(`#${p}-bonus-perks-pockets`).textContent(), '背包容量 +0 格');
          for (const [id, rank, expected] of perkEffects) {
            const noteId = `${p}-bonus-perks-${id}`;
            const input = panel.locator(`[aria-describedby="${noteId}"]`);
            await input.fill(rank);
            assert.equal(await panel.locator(`#${noteId}`).textContent(), expected);
            await input.blur();
          }
          await page.reload();
          assert.equal(await closedGroups.count(), 0);
          await selectLanguage(page, 'en');
          assert.equal(await panel.locator(`#${p}-bonus-perks-pockets`).textContent(), 'Pack slots +3');
          if (p === 'craft')
            assert.equal(
              await panel.locator('#craft-bonus-house-lab').textContent(),
              'Dissolving speed +7.0% (does not speed keys)',
            );
          await selectLanguage(page, 'zh');
        }
      }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await selectLanguage(page, 'zh');
  result.cases.push(
    'single-column layout, result header settings, 16-column character layout, and all character groups expanded by default with state preserved across language changes',
  );
  for (const p of ['combat', 'gather', 'enhance', 'mastery', 'craft']) {
    await page.goto(`http://127.0.0.1:${port}/${p === 'combat' ? 'combat' : p}`);
    await wait(p);
    await page.waitForFunction(() =>
      document.querySelector('#sidebar-script [data-connection-state="ready"]'),
    );
    await showSettings(p);
    const checkDot = async (enabled) => {
      const dots = await page
        .locator('.character-build:visible .character-import-tools')
        .evaluate((tools) =>
          ['button', 'summary'].map(
            (selector) => getComputedStyle(tools.querySelector(selector), '::after').content !== 'none',
          ),
        );
      assert.deepEqual(dots, [enabled, false]);
    };
    await checkDot(false);
    assert.equal(await flag(p, 'config').isChecked(), false);
    assert.equal(await flag(p, 'inventory').count(), 0);

    const before = await page.evaluate(() => window.bridge.reads);
    await flag(p, 'config').check();
    await checkDot(true);
    await wait(p);
    assert.equal(await page.evaluate(() => window.bridge.reads), before + 1);
    const settings = await page.evaluate(
      (p) => JSON.parse(localStorage.getItem(`dvi-character-auto-import-${p}-v1`)),
      p,
    );
    assert.equal(settings.config, true);
    assert.equal(settings.inventory, undefined);
    const imported = await status(p).innerText();
    const importedPage = ['combat', 'gather', 'enhance'].includes(p) ? 2 : 1;
    assert.match(imported, new RegExp(`^已导入 · 精通第 ${importedPage} 页 · 快照时间：.*秒前`));
    assert.equal(await status(p).getAttribute('data-import-problem'), null);
    if (p === 'combat') {
      await page.waitForFunction(
        (previous) => document.querySelector('#import-status').firstChild.nodeValue !== previous,
        imported.split('\n')[0],
      );
      assert.equal(await page.evaluate(() => window.bridge.reads), before + 1);
    }
    if (['combat', 'gather', 'craft'].includes(p))
      assert.equal(await page.locator(`#${p}-bonus-perks-pockets`).textContent(), '背包容量 +2 格');
    if (p === 'craft')
      await page.evaluate((xp) => {
        window.bridge.snapshot.player.skills.smithing = xp;
        window.bridge.snapshot.player.house.lab = 12;
        window.bridge.snapshot.player.houseFurniture.lab = { cell: 0, slot: 1 };
      }, game.levelXp(56));
    if (p === 'craft') {
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await wait(p);
      assert.equal((await stock()).build.levels.smithing, 55);
    }
    await page.evaluate(() => window.bridge.snapshot.capturedAt++);
    const baseline = await page.evaluate(() => {
      window.bridge.hold = true;
      window.dispatchEvent(new Event('focus'));
      return window.bridge.reads;
    });
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new Event('focus'));
    });
    assert.equal(await page.evaluate(() => window.bridge.reads), baseline);
    await selectLanguage(page, 'en');
    await selectLanguage(page, 'zh');
    await page.evaluate(() => {
      window.respond();
      window.bridge.hold = false;
    });
    await wait(p);
    if (p === 'craft') {
      assert.equal((await stock()).build.levels.smithing, 56);
      assert.equal((await stock()).build.house.lab, 12);
      assert.equal(await page.locator('[data-craft-field="house.lab"]').inputValue(), '12');
    }
    await selectLanguage(page, 'en');
    await selectLanguage(page, 'zh');
    assert.equal(await page.evaluate(() => window.bridge.reads), baseline);
    if (p === 'gather' || p === 'combat') {
      await showSettings(p);
      await flag(p, 'config').uncheck();
      await checkDot(false);
      const reads = await page.evaluate(() => window.bridge.reads);
      const rank =
        p === 'gather'
          ? () => page.evaluate(() => JSON.parse(localStorage.getItem('dvi-gathering-v1')).masteries.xp)
          : () =>
              page.evaluate(() => JSON.parse(localStorage.getItem('dvi-simulator-v1')).state.masteries.xp);
      const alternate = p === 'gather' ? '[data-gather-skill="fishing"]' : '[data-preset="ranged"]';
      const original = p === 'gather' ? '[data-gather-skill="mining"]' : '[data-preset="melee"]';
      assert.equal(await rank(), 7);
      await page.click(alternate);
      assert.equal(await rank(), 7);
      await focus();
      await page.click(original);
      assert.equal(await rank(), 7);
      assert.equal(await page.evaluate(() => window.bridge.reads), reads);
    }
    result.cases.push(
      `${p}: configuration option, no inventory option, independent persistence, automatic import, coalesced focus and redraw stability`,
    );
  }
  // Invalid warehouse data must not prevent configuration updates.
  await page.goto(`http://127.0.0.1:${port}/craft`);
  await wait('craft');
  await page.evaluate(() => {
    window.bridge.snapshot.capturedAt++;
    window.bridge.snapshot.player.bank = null;
    window.bridge.snapshot.player.pack = null;
    window.bridge.snapshot.player.skills.smithing = 0;
    window.dispatchEvent(new Event('focus'));
  });
  await wait('craft');
  assert.equal((await stock()).build.levels.smithing, 1);
  assert.equal((await stock()).inventory, undefined);
  assert.equal((await stock()).orders, undefined);
  await page.evaluate((xp) => {
    window.bridge.snapshot.capturedAt++;
    window.bridge.snapshot.player.skills.smithing = xp;
    window.dispatchEvent(new Event('focus'));
  }, game.levelXp(56));
  await wait('craft');
  await page.locator('#craft-character-panel .character-settings summary').click();
  await page.locator('#craft-reset').click();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await wait('craft');
  assert.equal((await stock()).build.levels.smithing, 56);
  result.cases.push('same-time capture skips configuration apply; explicit reset permits reimport');
  result.cases.push('craft imports configuration with invalid warehouse and pack; no stock or orders saved');
  const selectCraftSkill = (skill) => page.locator(`[data-craft-skill="${skill}"]`).click();
  assert.equal((await stock()).build.masteries.xp, 0);
  await page.evaluate(() => {
    window.bridge.snapshot.capturedAt++;
    window.bridge.snapshot.player.masteries.xp = 4;
    window.bridge.hold = true;
  });
  await focus();
  await page.waitForFunction(() => window.bridge.pending.length === 1);
  await selectCraftSkill('smithing');
  await selectCraftSkill('cooking');
  await page.evaluate(() => {
    window.respond();
    window.bridge.hold = false;
  });
  await wait('craft');
  assert.equal((await stock()).build.masteries.xp, 0);
  await focus();
  await wait('craft');
  assert.equal((await stock()).build.masteries.xp, 4);
  const beforeSwitch = await page.evaluate(() => window.bridge.reads);
  await selectCraftSkill('smithing');
  assert.equal((await stock()).build.masteries.xp, 4);
  assert.equal(await page.evaluate(() => window.bridge.reads), beforeSwitch);
  await page.evaluate(() => {
    window.bridge.snapshot.capturedAt++;
    window.bridge.snapshot.player.masteryAway = {};
  });
  await page.locator('#craft-import').click();
  await wait('craft');
  assert.equal((await stock()).build.masteries.xp, 4);
  assert.match(await status('craft').innerText(), /^已导入 · 精通第 1 页/);
  assert.match(await status('craft').innerText(), /精通绑定不可用/);
  await selectLanguage(page, 'en');
  assert.match(await status('craft').innerText(), /Mastery binding unavailable/);
  await page.evaluate(() => (window.bridge.snapshot.player.masteryAway = { 2: { xp: 7 } }));
  await page.locator('#craft-import').click();
  await wait('craft');
  assert.equal((await stock()).build.masteries.xp, 7);
  result.cases.push(
    'skill switches keep shared masteries, imports use the game binding and show the actual page, and stale responses are discarded',
  );
  for (const width of [1440, 390])
    for (const lang of ['zh', 'en']) {
      await page.setViewportSize({ width, height: 1000 });
      await selectLanguage(page, lang);
      const imported = await status('craft').innerText();
      assert.match(
        imported,
        lang === 'zh'
          ? /^已导入 · 精通第 2 页 · 快照时间：.*秒前/
          : /^Imported · Mastery page 2 · Snapshot: .*s ago/,
      );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await showSettings('craft');
      await page.screenshot({ path: path.join(out, `craft-${lang}-${width}.png`) });
    }
  await showSettings('craft');
  await flag('craft', 'config').uncheck();
  await page.evaluate(() => {
    delete window.bridge.snapshot.player.masteryPage;
  });
  await page.locator('#craft-import').click();
  await wait('craft');
  assert.match(await status('craft').innerText(), /^Imported · Snapshot: .*s ago/);
  assert.equal(await status('craft').getAttribute('data-import-mastery-page'), null);
  const validCapture = await page.evaluate(() => {
    const snapshot = window.bridge.snapshot;
    window.bridge.snapshot = null;
    return snapshot;
  });
  await page.locator('#craft-import').click();
  await wait('craft');
  assert.match(await status('craft').innerText(), /No character data/);
  assert.equal(await status('craft').getAttribute('data-import-problem'), '');
  assert.equal(await status('craft').getAttribute('data-import-captured-at'), null);
  await page.evaluate((snapshot) => {
    window.bridge.snapshot = snapshot;
  }, validCapture);
  await page.locator('#craft-import').click();
  await wait('craft');
  assert.equal(await status('craft').getAttribute('data-import-problem'), null);
  const craftXp = page.locator('[data-craft-field="masteries.xp"]');
  await craftXp.evaluate((input) => (input.closest('details').open = true));
  await craftXp.fill('13');
  assert.equal(await page.locator('#craft-bonus-masteries-xp').textContent(), 'Current bonus +6.5%');
  await craftXp.blur();
  assert.equal((await stock()).build.masteries.xp, 13);
  await selectCraftSkill('cooking');
  assert.equal((await stock()).build.masteries.xp, 13);
  await page.reload();
  await selectCraftSkill('smithing');
  assert.equal((await stock()).build.masteries.xp, 13);
  assert.equal(await page.evaluate(() => window.bridge.reads), 0);
  result.cases.push(
    'shared options and capture time are visible in Chinese/English desktop and 390px without page overflow',
  );
  result.cases.push('shared mastery adjustments survive skill changes and reload');
  assert.equal(usageRequests.length, 0);

  assert.equal(snapshotRequests.length, 0);
  const production = 'https://dvi-lab.pages.dev';
  await context.route(production + '/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/usage' || url.pathname === '/api/snapshot')
      return route.fulfill({ status: 204 });
    const response = await context.request.get(`http://127.0.0.1:${port}${url.pathname}${url.search}`);
    await route.fulfill({ response });
  });
  const posted = () =>
    Promise.all(
      ['/api/usage', '/api/snapshot'].map((path) =>
        page.waitForResponse((response) => response.url() === production + path && response.status() === 204),
      ),
    );
  await Promise.all([posted(), page.goto(production + '/combat')]);
  await wait('combat');
  assert.equal(await status('combat').textContent(), '');
  await page.locator('#import-character').click();
  const upload = snapshotRequests[0];
  assert.equal(upload.headers()['content-type'], 'application/gzip');
  assert.equal(upload.headers()['content-encoding'], undefined);
  assert.deepEqual(JSON.parse(gunzipSync(upload.postDataBuffer())), filterSnapshot(snapshot));
  const first = usageRequests[0];
  assert.equal(first.method(), 'POST');
  assert.deepEqual(first.postDataJSON(), { id: '313233343536', name: '416c696365' });
  const session = first.headers()['x-session-id'];
  assert.match(session, /^[0-9a-f-]{36}$/);
  await showSettings('combat');
  await flag('combat', 'config').check();
  await wait('combat');
  await clickMenu(page, '#gather-nav');
  await wait('gather');
  await page.locator('#gather-import').click();
  await wait('gather');
  assert.equal(usageRequests.length, 1);
  await clickMenu(page, '#combat-nav');
  await wait('combat');
  await focus();
  assert.equal(usageRequests.length, 1);
  assert.equal(snapshotRequests.length, 1);
  await Promise.all([posted(), page.reload()]);
  assert.equal(snapshotRequests.length, 2);
  assert.equal(usageRequests.length, 2);
  assert.notEqual(usageRequests[1].headers()['x-session-id'], session);
  result.cases.push(
    'usage reports on focused load before import, stays once per document, and reports with a new session after reload',
  );
  assert.deepEqual(result.errors, []);
  await context.unrouteAll({ behavior: 'wait' });
  await context.close();
  result.status = 'passed';
} catch (error) {
  result.errors.push(error.stack ?? String(error));
  if (page) await page.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill();
  await fs.writeFile(path.join(out, 'results.json'), JSON.stringify(result, null, 2) + '\n');
}
console.log(JSON.stringify(result, null, 2));
