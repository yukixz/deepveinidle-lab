import { selectLanguage } from '../helpers/sidebar.mjs';
import { openMasteryBrowser } from '../helpers/mastery-browser.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { game } from '../../src/shared/combat/model.js';
import { selectSearchOption } from '../helpers/search-select.mjs';
import { translatedName } from '../../src/core/i18n.js';
import { gatheringJobs, gatheringSkills } from '../../src/shared/work/gathering-model.js';
import { craftingJobs, craftingSkills } from '../../src/shared/work/crafting-model.js';

const directory = path.resolve(process.argv[2] ?? '.test-artifacts/mastery-search/search');
await fs.mkdir(directory, { recursive: true });
const baseURL = process.argv[3]?.replace(/\/$/, '');
const results = { base: baseURL ?? 'local', cases: [], errors: [] };
let session;
try {
  session = await openMasteryBrowser({ url: baseURL, results });
  const { page, context } = session;

  await page.locator('#mastery-optimizer>summary').click();
  await page.locator('#mastery-total').fill('0');
  assert.equal(await page.locator('#optimizer-effort').inputValue(), 'deep');
  const cases = [
    {
      objective: 'combatXp',
      id: 'optimizer-monster',
      item: game.monsters.find((m) => m.id === 7),
      key: 'monsterId',
      catalog: [...game.monsters].sort((a, b) => b.level - a.level),
    },
    {
      objective: 'gatherXp',
      id: 'optimizer-job',
      item: gatheringJobs.find((j) => j.skill === 'mining' && j.levelReq === 1),
      key: 'jobId',
      catalog: [...gatheringJobs].sort(
        (a, b) =>
          gatheringSkills.indexOf(a.skill) - gatheringSkills.indexOf(b.skill) || b.levelReq - a.levelReq,
      ),
    },
    {
      objective: 'craftXp',
      id: 'optimizer-recipe',
      item: craftingJobs.find((j) => j.levelReq === 1),
      key: 'recipeId',
      catalog: [...craftingJobs].sort(
        (a, b) =>
          craftingSkills.indexOf(a.skill) - craftingSkills.indexOf(b.skill) || b.levelReq - a.levelReq,
      ),
    },
  ];
  for (const c of cases) {
    await page.selectOption('#optimizer-goal', c.objective);
    await selectSearchOption(page, c.id, c.item);
    for (const language of ['zh', 'en']) {
      await selectLanguage(page, language);
      assert.deepEqual(
        await page.locator('#optimizer-effort option').allTextContents(),
        language === 'zh'
          ? ['快速：最多 120 个配置', '标准：最多 360 个配置', '全面：最多 720 个配置']
          : [
              'Fast: up to 120 configurations',
              'Standard: up to 360 configurations',
              'Comprehensive: up to 720 configurations',
            ],
      );
      assert.equal(await page.locator('#optimizer-effort').inputValue(), 'deep');
      const input = page.locator(`#${c.id}`),
        list = page.locator(`#${c.id}-list`);
      const selected = `${translatedName(c.item.name, language)} · ${c.item.levelReq ?? c.item.level}`;
      assert.equal(await input.getAttribute('role'), 'combobox');
      assert.equal(await input.inputValue(), selected);
      await input.focus();
      assert.deepEqual(
        await list.getByRole('option').allTextContents(),
        c.catalog.map((j) => `${translatedName(j.name, language)} · ${j.levelReq ?? j.level}`),
      );
      assert.equal(await input.getAttribute('aria-expanded'), 'true');
      assert.equal(await list.locator('[role=option] .game-icon').count(), c.catalog.length);
      for (const query of [translatedName(c.item.name, 'zh'), c.item.name.toUpperCase()]) {
        await input.fill(query);
        assert.equal(await list.getByRole('option', { name: selected, exact: true }).count(), 1);
      }
      await input.fill('unmatched-example-xyz');
      assert.equal(await list.getByRole('option').count(), 0);
      assert.equal(
        await page.locator(`#${c.id}-status`).innerText(),
        language === 'zh' ? '没有匹配的选项' : 'No matching options',
      );
      await input.press('Enter');
      assert.equal(await input.inputValue(), 'unmatched-example-xyz');
      await input.press('Escape');
      assert.equal(await input.inputValue(), selected);
      assert.equal(await input.getAttribute('aria-expanded'), 'false');
      await input.click();
      await input.fill('unmatched-example-xyz');
      await input.press('Tab');
      assert.equal(await input.inputValue(), selected);
      await input.click();
      await input.fill('unmatched-example-xyz');
      await page.locator('#optimizer-scenario').click();
      assert.equal(await input.inputValue(), selected);
      await input.click();
      await input.press('ArrowDown');
      assert.ok(await input.getAttribute('aria-activedescendant'));
      await input.press('Enter');
      assert.equal(
        await page.locator(`#${c.id}`).inputValue(),
        `${translatedName(c.catalog[0].name, language)} · ${c.catalog[0].levelReq ?? c.catalog[0].level}`,
      );
      await selectSearchOption(page, c.id, c.item);
      await page.locator(`#${c.id}`).fill(c.item.name);
      await page.locator(`#${c.id}`).press('Enter');
      assert.equal(await page.locator(`#${c.id}`).inputValue(), selected);
      for (const width of [1440, 1280, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.locator(`#${c.id}`).click();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const ids = [
          'optimizer-allocation-mode',
          'optimizer-effort',
          'optimizer-goal',
          c.id,
          ...(c.objective === 'craftXp' ? ['optimizer-tier'] : []),
          ...(c.objective === 'combatXp' ? [] : ['optimizer-work-mode']),
        ];
        assert.deepEqual(
          await page
            .locator('.optimizer-fields')
            .evaluate((el) => [...el.querySelectorAll('select,input[role=combobox]')].map((e) => e.id)),
          ids,
        );
        if (width >= 1280) {
          const fields = await page.locator('.optimizer-fields').evaluate((el) =>
            [...el.children].map((e) => {
              const { top, width } = e.getBoundingClientRect();
              return { top, width };
            }),
          );
          assert.ok(
            fields.every(({ top }) => Math.abs(top - fields[0].top) < 1),
            'all calculation options share one desktop row',
          );
          assert.ok(
            fields.every(({ width }) => Math.abs(width - fields[0].width) < 1),
            'desktop calculation options have equal widths',
          );
        }
        assert.equal((await list.boundingBox()).width, (await input.boundingBox()).width);
        assert.ok(await list.evaluate((el) => el.clientHeight <= 260 && el.scrollHeight >= el.clientHeight));
        assert.ok(
          await list
            .getByRole('option')
            .first()
            .evaluate((el) => el.getBoundingClientRect().height >= 44),
        );
        await page
          .locator('#mastery-optimizer')
          .screenshot({ path: path.join(directory, `${c.id}-${language}-${width}.png`) });
        await page.locator(`#${c.id}`).press('Escape');
      }
    }
    await page.setViewportSize({ width: 1440, height: 1100 });
    await selectLanguage(page, 'zh');
    await page.evaluate(() => (window.optimizerMode = 'wait'));
    await page.click('#optimizer-start');
    assert.equal(await page.evaluate((key) => window.optimizerWorkers.at(-1).request[key], c.key), c.item.id);
    assert.equal(await page.evaluate(() => window.optimizerWorkers.at(-1).request.effort), 'deep');
    await page.locator(`#${c.id}`).fill('unmatched-example-xyz');
    assert.equal(await page.evaluate(() => window.optimizerWorkers.at(-1).wasTerminated === true), false);
    await page.locator(`#${c.id}`).press('Escape');
    await selectSearchOption(page, c.id, c.item);
    assert.equal(await page.evaluate(() => window.optimizerWorkers.at(-1).wasTerminated === true), false);
    const alternative = c.catalog.find((j) => j.id !== c.item.id);
    await selectSearchOption(page, c.id, alternative);
    assert.equal(await page.evaluate(() => window.optimizerWorkers.at(-1).wasTerminated), true);
    await selectLanguage(page, 'en');
    assert.equal(
      await page.locator(`#${c.id}`).inputValue(),
      `${alternative.name} · ${alternative.levelReq ?? alternative.level}`,
    );
    results.cases.push(
      `${c.id}: sorted complete catalog; bilingual case-insensitive search; keyboard, no-match, escape, tab and blur; desktop/mobile; confirmed-only cancellation and correct Worker target`,
    );
  }
  await page.selectOption('#optimizer-effort', 'standard');
  await selectLanguage(page, 'zh');
  assert.equal(await page.locator('#optimizer-effort').inputValue(), 'standard');
  await page.reload();
  await page.locator('#mastery-optimizer>summary').click();
  assert.equal(await page.locator('#optimizer-effort').inputValue(), 'deep');
  results.cases.push(
    'three bilingual search allowances; default 360, session selection and refresh; ordered options share an equal-width desktop row and fit mobile',
  );
  assert.deepEqual(results.errors, []);
  await context.close();
} catch (error) {
  results.errors.push(error.stack ?? String(error));
  console.error(error.stack ?? String(error));
  process.exitCode = 1;
} finally {
  await fs.writeFile(path.join(directory, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  await session?.close();
}
console.log(JSON.stringify(results, null, 2));
