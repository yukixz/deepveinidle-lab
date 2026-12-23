import { gameIcon } from '../../components/game-icon.js';
import { bonusPercentageField } from '../../components/percentage-field.js';
import { searchImage } from '../../core/images.js';
import { startWorkerTask } from '../../core/worker-task.js';
import { workGearRow, workEquipmentNote } from '../../components/work-gear.js';
import { createDetailsState } from '../../components/details-state.js';
import { escapeHtml as esc } from '../../utils/html.js';
import { pageHeading } from '../../components/page-heading.js';
import {
  bindCharacterItem,
  characterGroup,
  characterOutfitBlock,
  characterGearRows,
  characterLoadout,
  characterSkills,
  consumableSelect,
} from '../../components/character-build.js';
import { bindResultSettings, pageValuation, resultSettings } from '../../shared/prices/page-prices.js';
import { timingDetails } from '../../components/activity-timing.js';
import { openWorkUpgrade, workUpgradeCell } from '../../components/work-upgrade.js';
import {
  configuredWorkEquipment,
  veinBlessingNote,
  outfitEffectsNote,
  workOutfitXpEffect,
} from '../../shared/work/work-config-effects.js';
import { potionEffectNote } from '../../shared/character/potion-effects.js';
import {
  characterBonusField,
  characterFieldWithNote,
  updateCharacterBonusNote,
} from '../../components/character-bonus-fields.js';
import { bindSimulationHours, simulationHoursField } from '../../components/simulation-hours-control.js';
import { simulationHotMarkup } from '../../shared/combat/combat-hot.js';
import {
  loadCraftingConfig,
  saveCraftingConfig,
  resetCraftingConfig,
} from '../../shared/work/crafting-store.js';
import * as game from '../../upstream.js';
import { translatedName, translatedItemName } from '../../core/i18n.js';
import { gatheringGear } from '../../shared/work/gathering-model.js';
import { getSnapshot, subscribe } from '../../shared/prices/price-service.js';
import {
  bonusPercent,
  compactNumber,
  formatDropQuantity,
  formatPercent,
  formatOneDecimal,
  formatUnitPrice,
} from '../../utils/number-format.js';
import {
  registerCharacterUpdates,
  characterBuildPanel,
  characterStorageFailureText,
  renderCharacterImportStatus,
  setImportProblem,
} from '../../shared/character/import-controls.js';
import { workCharacterImportWarnings } from '../../shared/character/character-import-copy.js';
import { randomSimulationSeed } from '../../utils/simulation-seed.js';
import {
  craftingDefaults,
  craftingTiers,
  normalizeCrafting,
  craftingSkills,
  craftingSlots,
  craftingSlotItems,
  craftingToolSlots,
  craftingJobs,
  craftingPotions,
  craftingRooms,
  craftingMasteries,
  craftingPerks,
  recipeKey,
  craftingMaterials,
  safeAdd,
  priceItems,
  craftingJobStats,
  craftingStats,
  importCrafting,
} from '../../shared/work/crafting-model.js';

let state = craftingDefaults(),
  language = 'zh',
  query = '',
  group = '',
  sort = 'levelReq',
  direction = 'desc',
  notice = '',
  importStatus = null,
  importBusy = false,
  saveOK = true,
  active = false;
let worker = null,
  timer = null,
  renderTimer = null,
  running = false,
  progress = null,
  workerError = null,
  clock = Date.now(),
  roundSeed = null;
let storageBlocked = false;
const selectedTiers = new Set([0]);
const rateCache = new Map();
try {
  state = loadCraftingConfig(localStorage);
} catch {
  notice = 'savedInvalid';
  storageBlocked = true;
  saveOK = false;
}

const text = (zh, en) => (language === 'zh' ? zh : en);
const name = (s) => (s === 'Keys' ? text('钥匙', 'Keys') : translatedName(s, language));
const skillNames = {
  cooking: 'Cooking',
  smithing: 'Smithing',
  fletching: 'Fletching',
  herblore: 'Herblore',
  crafting: 'Crafting',
  alchemy: 'Alchemy',
};
const skillName = (k) => name(skillNames[k]);
const rarities = () =>
  text(['普通', '罕见', '稀有', '史诗', '传说'], ['Normal', 'Uncommon', 'Rare', 'Epic', 'Legendary']);
const format = (n, digits = 0) =>
  n.toLocaleString(language === 'zh' ? 'zh-CN' : 'en', { maximumFractionDigits: digits });
const formatResult = (value) => compactNumber(value) ?? format(value, 2);
const options = (values, current) =>
  values
    .map(
      ([v, label]) =>
        `<option value="${esc(v)}" ${String(v) === String(current) ? 'selected' : ''}>${esc(label)}</option>`,
    )
    .join('');
const errors = {
  saveFailed: [
    '制造配置保存失败，当前内存配置仍可使用。',
    'Crafting settings could not be saved; the in-memory build remains usable.',
  ],
  invalidTime: ['设备时间无效', 'Invalid device time'],
  invalidDuration: ['模拟时长无效', 'Invalid duration'],
  savedInvalid: [
    '已保存的制造配置无法读取，当前使用默认配置。',
    'Saved crafting settings could not be read; defaults are shown.',
  ],
  invalidQuantity: ['配方品质或模拟材料数量无效。', 'Invalid recipe rarity or simulated material quantity.'],
  quantityOverflow: ['模拟数量超出安全计算范围。', 'Simulated quantity exceeds the safe calculation range.'],
  priceOverflow: [
    '金额超出安全计算范围，请检查全局物品价格。',
    'Amount exceeds the safe calculation range; check global item prices.',
  ],
  timeLimit: [
    '达到计算时长上限，模拟未完成。',
    'Reached the computation time limit; simulation is incomplete.',
  ],
  levelTooLow: ['等级不足', 'Level too low'],
  noSites: ['没有有效制造点', 'No valid crafting site'],
  invalidRoute: ['无法建立制造路线', 'Could not start crafting route'],
  unreachable: ['无法到达制造点或仓库', 'Unreachable crafting site or depot'],
  'routeStopped:noMaterials': ['材料不足，路线停止', 'Materials depleted; route stopped'],
  'routeStopped:storageFull': ['仓库已满，路线停止', 'Storage full; route stopped'],
  'routeStopped:unreachable': ['路线不可达', 'Route unreachable'],
  routeStopped: ['路线提前停止', 'Route stopped early'],
  workerFailed: [
    '制造计算失败，请检查浏览器是否支持 Worker。',
    'Crafting computation failed; check browser Worker support.',
  ],
};
const errorText = (code) => (errors[code] ?? [code, code])[language === 'zh' ? 0 : 1];
const warn = (missing) =>
  missing?.length
    ? `<span title="${text('部分物品缺价，按 0 估值', 'Some items are missing prices and valued at zero')}" aria-label="${text('缺价', 'Unset price')}">⚠</span> `
    : '';
const itemLabel = (id) => `${translatedItemName(id, language)} · ${rarities()[game.itemTier(id)]}`;
function save() {
  try {
    if (storageBlocked) throw Error('savedInvalid');
    saveCraftingConfig(localStorage, state);
    saveOK = true;
    if (notice === 'saveFailed') notice = '';
  } catch {
    saveOK = false;
  }
  renderNotice();
}
function renderNotice() {
  const el = document.getElementById('craft-notice');
  if (el) el.textContent = notice ? (errors[notice] ? errorText(notice) : notice) : '';
  const saveEl = document.getElementById('craft-save');
  if (!saveEl) return;
  setImportProblem(saveEl, storageBlocked || !saveOK);
  saveEl.textContent = storageBlocked
    ? text(
        '制造存档无法读取，请重置后恢复保存。',
        'Crafting storage could not be read; reset it to restore saving.',
      )
    : saveOK
      ? text('● 制造配置独立保存在此浏览器', '● Crafting settings saved separately in this browser')
      : characterStorageFailureText(language);
}
const { rememberDetails, restoreDetails } = createDetailsState();
function replaceSiblings(anchor, nextAnchor) {
  const siblings = [...nextAnchor.parentNode.children],
    index = siblings.indexOf(nextAnchor);
  for (const child of [...anchor.parentElement.children]) if (child !== anchor) child.remove();
  anchor.before(...siblings.slice(0, index));
  anchor.after(...siblings.slice(index + 1));
}
// Keep the focused search or filter control across result updates.
function replaceResults(host, html, keepToolbar) {
  rememberDetails(host);
  const scrolls = [...host.querySelectorAll('.table-scroll')].map((el) => ({
    left: el.scrollLeft,
    top: el.scrollTop,
  }));
  const input =
    host.contains(document.activeElement) && document.activeElement.matches('input,select')
      ? document.activeElement
      : null;
  const fragment = document.createElement('template');
  fragment.innerHTML = html;
  if (input?.id && !(keepToolbar && input.closest('.craft-toolbar'))) {
    const replacement = [...fragment.content.querySelectorAll('[id]')].find((el) => el.id === input.id);
    if (replacement) {
      replacement.replaceWith(input);
    }
  }
  const toolbar = keepToolbar && host.querySelector('.craft-toolbar');
  if (toolbar) {
    // Keep the toolbar and its ancestors attached while replacing surrounding content.
    const nextToolbar = fragment.content.querySelector('.craft-toolbar');
    replaceSiblings(toolbar, nextToolbar);
  } else host.replaceChildren(fragment.content);
  host.querySelectorAll('.table-scroll').forEach((el, i) => {
    if (scrolls[i]) {
      el.scrollLeft = scrolls[i].left;
      el.scrollTop = scrolls[i].top;
    }
  });
  restoreDetails(host);
  if (input?.isConnected && document.activeElement !== input) input.focus({ preventScroll: true });
}
const detailLine = (label, value) =>
  `<div class="loot-line"><span>${label}</span><span>${value}</span></div>`;
function detail(id, summary, body) {
  return `<details class="reward-detail" id="craft-${id}"><summary>${summary}</summary><div>${body}</div></details>`;
}
function itemLines(items, priceFor, factor = 1, quantityLabel = format) {
  return (
    Object.entries(items)
      .map(([key, quantity]) => {
        const id = Number(key);
        const { price, fallback } = priceFor(id);
        const unitPrice = game.isPet(id)
          ? ''
          : ` ${warn(fallback ? [id] : [])}${formatUnitPrice(price, language)}`;
        return `<div class="gather-item"><span>${esc(itemLabel(id))}${unitPrice}</span><span>${quantityLabel(quantity * factor)}</span></div>`;
      })
      .join('') || text('无', 'None')
  );
}
function selectedRateJobs() {
  return craftingJobs
    .filter((job) => job.skill === state.skill && (!group || job.group === group))
    .flatMap((job) =>
      craftingTiers(job)
        .filter((tier) => selectedTiers.has(tier))
        .map((tier) => ({ job, tier, key: recipeKey(job.id, tier) })),
    );
}
function visibleJobs() {
  const search = query.toLowerCase();
  return selectedRateJobs().filter((p) =>
    `${p.job.name} ${translatedName(p.job.name, 'zh')}`.toLowerCase().includes(search),
  );
}
function rateFor(recipe) {
  const entry = rateCache.get(recipe.key);
  return entry?.signature === signature(recipe) ? entry : null;
}
function methodNote() {
  return text(
    '制造次数、耗时、移动、回仓、经验及材料消耗来自<strong class="simulation-caveat">原始模拟</strong>。普通制造产物按指定稀有度计算，烹饪产物与稀有掉落为基于本次模拟机会的<strong class="simulation-caveat">数学期望</strong>，活动礼盒仍按原始模拟统计。利润从产物估值中扣除实际材料消耗和药水费用，每种启用的药水每小时计 1 瓶，忽略市场手续费。装备升级按原始工位路线计时。',
    'Craft counts, elapsed time, movement, banking, XP and material consumption come from the <strong class="simulation-caveat">original simulation</strong>. Ordinary products use the selected rarity, while cooking products and rare drops are <strong class="simulation-caveat">mathematical expectations</strong> based on opportunities in this run. Event boxes still use simulated counts. Profit deducts the cost of materials used and one bottle of each active potion per hour. Market fees are excluded. Gear upgrades follow the original station route.',
  );
}
function rarityFilters() {
  return `<div class="presets craft-rarity-filters" role="group" aria-label="${text('稀有度筛选', 'Rarity filter')}">${rarities()
    .map(
      (r, tier) =>
        `<button type="button" data-craft-rarity="${tier}" aria-pressed="${selectedTiers.has(tier)}" class="${selectedTiers.has(tier) ? 'selected' : ''}">${r}</button>`,
    )
    .join('')}</div>`;
}
function signature(recipe) {
  const skill = recipe.job.skill;
  return JSON.stringify({
    simulationHours: state.simulationHours,
    tier: recipe.tier,
    level: state.levels[skill],
    tool: state.gear[craftingToolSlots[skill]],
    mount: state.gear.mount,
    workEquipment: ['shield', 'helmet', 'body', 'legs'].map((k) => state.gear[k]),
    brews: state.brews,
    house: craftingRooms.filter((r) => r.bonus.skill === skill).map((r) => [r.id, state.house[r.id]]),
    masteries: state.masteries,
    perks: {
      pockets: state.perks.pockets,
      quick: state.perks.quick,
      hands: skill === 'cooking' ? state.perks.hands : 0,
    },
    guildXp: state.guildXp,
    weeklyXp: state.weeklyXp,
    ironman: state.ironman,
    blessing: state.blessing,
    hotSetting: state.hotSetting,
    clock: state.hotSetting === 'current' ? clock : null,
  });
}
function recipeValuation() {
  const prices = getSnapshot(),
    price = pageValuation('craft', prices);
  const materials = (id) => price(id, 'materials'),
    consumables = (id) => price(id, 'consumables'),
    products = (id) => price(id, 'products');
  return {
    materials,
    consumables,
    products,
    cost: (items, priceFor = materials) => priceItems(items, prices, { priceFor }),
    value: (items, expected = false) => priceItems(items, prices, { expected, priceFor: products }),
  };
}
function valuedRate(result, valuation) {
  const output = valuation.value(result.items, true),
    consumed = valuation.cost(result.consumed),
    potions = valuation.cost(result.potionItems ?? {}, valuation.consumables),
    cost = consumed.value + potions.value;
  if (cost > Number.MAX_SAFE_INTEGER) throw Error('priceOverflow');
  return {
    cost,
    potionCost: potions.value,
    profit: output.value - cost,
    missing: [...output.missing, ...consumed.missing, ...potions.missing],
  };
}
function extraProducts(result, mainId, valuation) {
  if (!result?.completed || result.error) return null;
  const items = Object.fromEntries(
    Object.entries(result.items).filter(([id, qty]) => Number(id) !== mainId && qty > 0),
  );
  if (!Object.keys(items).length) return null;
  const { value, missing } = valuation.value(items, true);
  return { items, value: value / result.completed, missing };
}
function sortedJobs() {
  const valuation = recipeValuation();
  const metric = (p) => {
    if (sort === 'levelReq') return game.craftingLevel(p.job, p.tier);
    try {
      const r = rateFor(p)?.result;
      if (sort === 'extras')
        return extraProducts(r, game.withRarity(p.job.output.itemId, p.tier), valuation)?.value;
      return {
        xp: r?.xp,
        completed: r?.completed,
        movingRatio: r?.elapsedTicks > 0 ? r.extraTicks / r.elapsedTicks : undefined,
        materialValue: valuation.cost(craftingMaterials(p.job, p.tier, 1)).value,
        outputValue: valuation.value({ [game.withRarity(p.job.output.itemId, p.tier)]: p.job.output.qty })
          .value,
        profit: r ? valuedRate(r, valuation).profit : undefined,
      }[sort];
    } catch {
      return undefined;
    }
  };
  return visibleJobs().sort((a, b) => {
    const x = metric(a),
      y = metric(b);
    if (x === undefined)
      return y === undefined ? String(a.job.id).localeCompare(String(b.job.id)) || a.tier - b.tier : 1;
    if (y === undefined) return -1;
    return (
      (x - y) * (direction === 'asc' ? 1 : -1) ||
      String(a.job.id).localeCompare(String(b.job.id)) ||
      a.tier - b.tier
    );
  });
}
function headers() {
  const day = text('天', 'day');
  return (
    [
      [text('配方', 'Recipe'), 'levelReq'],
      [text('经验', 'XP') + '/' + day, 'xp'],
      [text('利润', 'Profit') + '/' + day, 'profit'],
      [text('额外耗时', 'Extra time'), 'movingRatio'],
      [text('制造次数', 'Crafts') + '/' + day, 'completed'],
      [text('单次材料成本', 'Material cost / craft'), 'materialValue'],
      [text('单次产物价值', 'Product value / craft'), 'outputValue'],
      [text('额外产物', 'Extra products'), 'extras'],
    ]
      .map(
        ([label, key]) =>
          `<th aria-sort="${sort === key ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}"><button class="sort-header" data-craft-sort="${key}">${label} <span class="sort-arrow">${sort === key ? (direction === 'asc' ? '↑' : '↓') : '↕'}</span></button></th>`,
      )
      .join('') + `<th scope="col">${text('操作', 'Actions')}</th>`
  );
}
function recipeRow(recipe) {
  const { job, tier, key } = recipe,
    locked = state.levels[job.skill] < game.craftingLevel(job, tier);
  const lead = `<tr><td><span class="enemy-name" id="craft-${key}-recipe">${gameIcon(`item-${game.withRarity(job.output.itemId, tier)}`)}<span><strong>${esc(name(job.name))}</strong> <span class="item-rarity" data-rarity="${tier}">${rarities()[tier]}</span></span></span></td>`;

  try {
    const valuation = recipeValuation();
    const materials = craftingMaterials(job, tier, 1),
      cost = valuation.cost(materials),
      products = { [game.withRarity(job.output.itemId, tier)]: job.output.qty },
      value = valuation.value(products),
      entry = rateFor(recipe),
      r = entry?.result,
      factor = 24 / state.simulationHours;
    const preview = craftingJobStats(state, job),
      workInfo =
        detailLine(
          text('平均制造耗时', 'Average crafting time'),
          formatOneDecimal(preview.seconds, language) + ' ' + text('秒', 's'),
        ) +
        detailLine(
          text('每刻完成概率', 'Completion chance per tick'),
          preview.chance === null
            ? text('固定耗时，无随机完成判定', 'Fixed duration; no random completion check')
            : formatOneDecimal(preview.chance * 100, language) + '%',
        );
    const unitValues = `<td>${detail(`${key}-cost`, warn(cost.missing) + formatResult(cost.value), itemLines(materials, valuation.materials))}</td><td>${detail(`${key}-value`, warn(value.missing) + formatResult(value.value), itemLines(products, valuation.products))}</td>`;
    const label = locked
      ? `<span class="task-status">${errorText('levelTooLow')}</span>`
      : entry?.error
        ? errorText(entry.error)
        : r?.error
          ? errorText(r.error)
          : text('计算中…', 'Calculating…');
    let profitCell = label;
    let extrasCell = label;
    if (r && !r.error) {
      const { profit, missing, potionCost } = valuedRate(r, valuation);
      const extras = extraProducts(r, game.withRarity(job.output.itemId, tier), valuation);
      extrasCell = extras
        ? detail(
            key + '-extras',
            warn(extras.missing) + formatResult(extras.value),
            detailLine(text('单次额外价值', 'Extra value / craft'), formatResult(extras.value)) +
              itemLines(extras.items, valuation.products, 1 / r.completed, (n) =>
                formatDropQuantity(n, language),
              ),
          )
        : '—';
      profitCell = warn(missing) + formatResult(profit * factor);
      if (Object.keys(r.potionItems ?? {}).length) {
        profitCell = detail(
          `${key}-profit`,
          profitCell,
          detailLine(text('消耗品/天', 'Consumables/day'), formatResult(potionCost * factor)) +
            itemLines(r.potionItems, valuation.consumables, factor),
        );
      }
    }
    return (
      lead +
      `<td class="column-highlight">${r && !r.error ? detail(`${key}-xp`, formatResult(r.xp * factor), detailLine(text('平均单次经验', 'Average XP per action'), r.completed > 0 ? formatOneDecimal(r.xp / r.completed, language) : '—')) : label}</td><td class="column-highlight">${profitCell}</td><td>${r && !r.error ? (r.elapsedTicks > 0 ? detail(`${key}-timing`, formatOneDecimal((r.extraTicks / r.elapsedTicks) * 100, language) + '%', timingDetails(r, language, text('制造耗时', 'Crafting time')) + detailLine(text('初始仓库', 'Starting depot'), r.homeBank) + detailLine(text('回仓次数', 'Deposits'), format(r.deposits ?? 0))) : '—') : label}</td><td>${r && !r.error ? detail(`${key}-completed`, format(r.completed * factor), workInfo) : label}</td>` +
      unitValues +
      `<td>${extrasCell}</td>` +
      workUpgradeCell(key, text, !locked && r && !r.error) +
      '</tr>'
    );
  } catch (error) {
    return (
      lead +
      [
        'column-highlight',
        'column-highlight',
        'hourly-muted',
        'hourly-muted',
        'hourly-muted',
        'hourly-muted',
        'hourly-muted',
      ]
        .map((style) => `<td class="${style}">${esc(errorText(error.message))}</td>`)
        .join('') +
      workUpgradeCell(key, text, false) +
      '</tr>'
    );
  }
}
function paintCraftingProgress() {
  const status = document.querySelector('#craft-results .craft-progress');
  const message = workerError
    ? errorText(workerError)
    : text('正在计算', 'Calculating') + (progress ? ` · ${progress.completed}/${progress.total}` : '…');
  status.classList.toggle('is-idle', !running && !workerError);
  status.title = message;
  status.textContent = message;
}
function renderResults({ keepToolbar = false } = {}) {
  const host = document.getElementById('craft-result-body');
  if (!host) return;
  paintCraftingProgress();
  const stats = craftingStats(state),
    jobs = sortedJobs();
  const groups = [...new Set(craftingJobs.filter((j) => j.skill === state.skill).map((j) => j.group))];
  if (group && !groups.includes(group)) groups.push(group);
  document.getElementById('craft-overview').innerHTML =
    `${pageHeading('craft', language, `<span class="style-badge">${skillName(state.skill)}</span>`)}<div class="stats gather-stats">${[
      [text('经验加成', 'XP bonus'), formatPercent(stats.xpBonus, language, { signed: true })],
      [
        text('制造速度加成', 'Craft speed bonus'),
        formatPercent(stats.speedBonus, language, { signed: true }),
      ],
      [text('移动速度', 'Movement speed'), formatPercent(stats.moveSpeed, language)],
    ]
      .map(([label, v]) => `<div class="stat"><span>${label}</span><strong>${v}</strong></div>`)
      .join('')}</div>`;
  replaceResults(
    host,
    `<div class="toolbar craft-toolbar"><select id="craft-group" aria-label="${text('配方分类', 'Recipe group')}">${options([['', text('全部分类', 'All groups')], ...groups.map((g) => [g, name(g)])], group)}</select>${rarityFilters()}<div class="search-wrap"><img class="search-icon" src="${searchImage}" alt="" width="14" height="14"><input id="craft-search" type="search" value="${esc(query)}" placeholder="${text('搜索配方名称（中 / 英）', 'Search recipes in English or Chinese')}" aria-label="${text('搜索制造配方', 'Search crafting recipes')}"></div></div><p id="craft-notice" class="table-note" role="status"></p><div class="table-scroll"><table class="gather-table craft-table task-table"><thead><tr>${headers()}</tr></thead><tbody>${jobs.length ? jobs.map(recipeRow).join('') : `<tr><td colspan="9" class="empty-results">${text('没有匹配的配方', 'No matching recipes')}</td></tr>`}</tbody></table></div><p id="craft-method-note" class="table-note">${methodNote()}</p>`,
    keepToolbar,
  );
  host.onclick = (event) => {
    const button = event.target.closest('[data-work-upgrade]');
    if (!button || button.disabled) return;
    const recipe = jobs.find((job) => job.key === button.dataset.workUpgrade);
    const { job, tier } = recipe,
      result = rateFor(recipe).result,
      values = valuedRate(result, recipeValuation());
    const materials = { ...result.consumed };
    for (const [id, quantity] of Object.entries(result.potionItems))
      materials[id] = safeAdd(materials[id] ?? 0, quantity);
    openWorkUpgrade(button, {
      page: 'craft',
      language,
      name: `${name(job.name)} · ${rarities()[tier]}`,
      level: state.levels[job.skill],
      xp: state.workXp[job.skill],
      result: { ...result, ...values },
      materials,
      itemLabel,
      missingPrices: values.missing.length,
    });
  };
  bindResults();
  renderNotice();
}
function bindResults() {
  document.getElementById('craft-search').oninput = (e) => {
    query = e.target.value;
    renderResults({ keepToolbar: true });
  };
  document.getElementById('craft-group').onchange = (e) => {
    group = e.target.value;
    refreshTaskSelection();
  };
  document.querySelectorAll('[data-craft-rarity]').forEach(
    (el) =>
      (el.onclick = () => {
        const tier = Number(el.dataset.craftRarity);
        if (selectedTiers.has(tier)) selectedTiers.delete(tier);
        else selectedTiers.add(tier);
        refreshTaskSelection();
      }),
  );
  document.querySelectorAll('[data-craft-sort]').forEach(
    (el) =>
      (el.onclick = () => {
        const key = el.dataset.craftSort;
        direction = sort === key && direction === 'asc' ? 'desc' : 'asc';
        sort = key;
        renderResults();
      }),
  );
}
function stopWorker() {
  clearTimeout(renderTimer);
  renderTimer = null;
  worker?.terminate();
  worker = null;
  running = false;
  progress = null;
}
// Filtering keeps the run's time, seed and completed caches; only unfinished work is cancelled.
function refreshTaskSelection() {
  stopWorker();
  clearTimeout(timer);
  if (active)
    timer = setTimeout(() => {
      timer = null;
      startSimulation();
    }, 0);
  renderResults();
}
function pendingRecipes() {
  return selectedRateJobs().filter(
    (p) => state.levels[p.job.skill] >= game.craftingLevel(p.job, p.tier) && !rateFor(p),
  );
}
function schedule() {
  stopWorker();
  clearTimeout(timer);
  workerError = null;
  roundSeed = null;
  clock = Date.now();
  renderHot();
  rateCache.clear();
  if (active) timer = setTimeout(startSimulation, 180);
}
function startSimulation() {
  if (workerError) return;
  clearTimeout(timer);
  timer = null;
  const recipes = pendingRecipes();
  if (!recipes.length) {
    renderResults({ keepToolbar: true });
    return;
  }
  stopWorker();
  const signatures = new Map(recipes.map((p) => [p.key, signature(p)]));
  running = true;
  workerError = null;
  try {
    roundSeed ??= randomSimulationSeed();
    worker = startWorkerTask(
      new URL('./crafting-worker.js', import.meta.url),
      {
        state,
        now: clock,
        seed: roundSeed ?? 0,
        recipes: recipes.map((p) => ({ jobId: p.job.id, key: p.key, tier: p.tier })),
      },
      (data) => {
        if (data.result)
          rateCache.set(data.result.key, { signature: signatures.get(data.result.key), result: data.result });
        if (data.jobError)
          rateCache.set(data.jobError.key, {
            signature: signatures.get(data.jobError.key),
            error: data.jobError.message,
          });
        if (data.progress) progress = data.progress;
        if (data.error) workerError = data.error;
        if (data.done || data.error) {
          running = false;
          worker = null;
        }
        if (data.done || data.error) {
          clearTimeout(renderTimer);
          renderTimer = null;
          renderResults({ keepToolbar: true });
          if (data.done && active) startSimulation();
        } else if (!renderTimer)
          renderTimer = setTimeout(() => {
            renderTimer = null;
            renderResults({ keepToolbar: true });
          }, 200);
      },
      () => {
        workerError = 'workerFailed';
        stopWorker();
        renderResults({ keepToolbar: true });
      },
    );
  } catch (error) {
    workerError = String(error.message ?? error);
    stopWorker();
    console.error(error);
  }
  renderResults({ keepToolbar: true });
}
const field = (path, label, value, min = 0, max = Number.MAX_SAFE_INTEGER, step = 1) =>
  `<label class="number-field"><span>${esc(label)}</span><input type="number" data-craft-field="${path}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${esc(label)}"></label>`;
const select = (path, label, values, value) =>
  `<label class="potion"><span>${esc(label)}</span><select data-craft-field="${path}" aria-label="${esc(label)}">${options(values, value)}</select></label>`;
const section = (id, label, html) => characterGroup(`craft-${id}`, label, html);
function gearRow(slot) {
  const value = state.gear[slot],
    { id, tier, plus } = value;
  const encoded = id ? game.encode(game.withRarity(id, tier), plus) : null;
  const g = id ? gatheringGear(slot, encoded) : null;
  const savingSkill = game.bossFeedRules.materialSavingSkill(id || null);
  const toolNote =
    slot === 'flask' && g
      ? text('钥匙制作速度 ', 'Key crafting speed ') +
        bonusPercent(game.keySpeedMultiplier({ equipment: { flask: encoded } }) - 1, language)
      : g &&
        [
          text(
            slot === 'mount' ? '移动速度' : '工具速度',
            slot === 'mount' ? 'Movement speed' : 'Tool speed',
          ) +
            ' ' +
            bonusPercent(g.bonus, language),
          savingSkill &&
            `${skillName(savingSkill)} · ${text('配方材料免耗概率', 'Recipe material saving chance')} ${formatPercent(game.materialSaveChance, language)}`,
        ]
          .filter(Boolean)
          .join(' · ');
  return workGearRow({
    language,
    attribute: 'data-craft-field',
    slot,
    value,
    items: craftingSlotItems(slot),
    note: g
      ? ['shield', 'helmet', 'body', 'legs', 'earring'].includes(slot)
        ? workEquipmentNote(slot, state, language)
        : toolNote
      : '—',
  });
}
function renderImport() {
  const el = document.getElementById('craft-import-status');
  if (!el) return;
  const warnings = workCharacterImportWarnings(language, importStatus?.warnings, { rarity: false });
  renderCharacterImportStatus(el, language, importStatus, importBusy, { warnings });
  document.getElementById('craft-import').disabled = importBusy;
}
function characterPanel() {
  const skills = characterSkills(
    text('技能与等级', 'Skills and levels'),
    craftingSkills.map((k) => ({
      button: `<button type="button" data-craft-skill="${k}" aria-pressed="${state.skill === k}" class="${state.skill === k ? 'selected' : ''}">${gameIcon(k)}${skillName(k)}</button>`,
      field: field(`levels.${k}`, skillName(k), state.levels[k], 1, game.maxLevel),
    })),
    { work: true },
  );
  const toolSlotsForPage = Object.values(craftingToolSlots);
  const tools = section('tools', text('工具', 'Tools'), characterGearRows(toolSlotsForPage, gearRow));
  const equipment = section(
    'equipment',
    text('装备', 'Equipment'),
    `
  ${characterGearRows(
    craftingSlots.filter((slot) => !toolSlotsForPage.includes(slot)),
    gearRow,
  )}
  ${characterOutfitBlock(
    outfitEffectsNote(
      [
        workOutfitXpEffect(
          configuredWorkEquipment(state.gear),
          state.skill,
          skillName(state.skill),
          language,
        ),
      ],
      language,
    ),
  )}`,
  );
  const potions = section(
    'potions',
    text('药水', 'Potions'),
    `<div class="character-field-grid character-potions">${craftingPotions
      .map(
        ({ kind, itemId }) => `<div>
  ${consumableSelect({ language, name: name(game.item(itemId).name), itemId, value: state.brews[kind], field: `data-craft-field="brews.${kind}"` })}
  <p class="micro">${esc(potionEffectNote(kind, state.brews[kind], language))}</p></div>`,
      )
      .join('')}</div>`,
  );
  const home = section(
    'home',
    text('家园', 'Home'),
    `<div class="character-field-grid">${craftingRooms
      .map((r) => characterBonusField('craft', `house.${r.id}`, name(r.name), state.house[r.id], language))
      .join('')}</div>`,
  );
  const masteries = section(
    'masteries',
    text('精通', 'Masteries'),
    `<div class="character-field-grid">${craftingMasteries
      .map((m) =>
        characterBonusField('craft', `masteries.${m.id}`, name(m.name), state.masteries[m.id], language),
      )
      .join('')}</div>`,
  );
  const perks = section(
    'perks',
    text('特权', 'Perks'),
    `<div class="character-field-grid">${craftingPerks
      .map((p) => characterBonusField('craft', `perks.${p.id}`, name(p.name), state.perks[p.id], language))
      .join('')}</div>`,
  );
  const other = section(
    'other',
    text('其它', 'Other'),
    `<div class="character-field-grid">
  ${bonusPercentageField(text('公会经验', 'Guild XP'), 'data-craft-field="guildXp"', state.guildXp)}
  ${bonusPercentageField(text('世界增益经验', 'World buff XP'), 'data-craft-field="weeklyXp"', state.weeklyXp)}
  ${characterFieldWithNote(`<label class="check"><span>${text('矿脉祝福', 'Vein Blessing')}</span><input type="checkbox" data-craft-field="blessing" ${state.blessing ? 'checked' : ''}></label>`, veinBlessingNote(language))}
  ${characterFieldWithNote(`<label class="check"><span>${text('铁人模式', 'Ironman')}</span><input type="checkbox" data-craft-field="ironman" ${state.ironman ? 'checked' : ''}></label>`, text('不掉落坐骑', 'No mount drops'))}
 </div>`,
  );
  return characterBuildPanel(language, {
    page: 'craft',
    importId: 'craft-import',
    statusId: 'craft-import-status',
    content: `
  ${characterLoadout(skills, tools + equipment, potions + masteries + home + perks + other)}
  <p id="craft-save" class="save-note"></p>${storageBlocked ? `<button id="craft-reset-storage" class="text-button">${text('重置制造存档', 'Reset crafting storage')}</button>` : ''}`,
  });
}
export function renderCrafting(lang, { isActive = false } = {}) {
  language = lang;
  active = isActive;
  const host = document.getElementById('craft-content');
  if (!host) return;
  rememberDetails(host);
  const simulation =
    simulationHoursField(language, state.simulationHours, 'data-craft-field', 'simulationHours') +
    select(
      'hotSetting',
      text('热门加成', 'Hot bonuses'),
      [
        ['game', text('沿用游戏设置', 'Use game settings')],
        ['current', text('按照当前时间', 'Use current time')],
        ['off', text('不计入', 'Exclude')],
      ],
      state.hotSetting,
    ) +
    '<div id="craft-hot-schedule"></div>' +
    `<p class="micro">${text('按原始距离规则选择最近制造点；各配方从相同初始配置独立模拟。', 'Uses the nearest crafting site by upstream distance rules; each recipe starts independently.')}</p>`;
  host.innerHTML = `<div class="results"><div id="craft-overview"></div>${characterPanel()}<div id="craft-results"><section id="craft-recipes-panel" class="panel enemies">
  <div class="enemies-heading simulation-heading craft-recipe-heading result-panel-heading"><div class="craft-recipe-title"><h2>${text('制造任务', 'Crafting tasks')}</h2></div><div class="simulation-progress craft-progress is-idle" role="status"></div>${resultSettings('craft', language, `<div id="craft-settings">${simulation}</div>`, 'craft-rerun')}</div>
  <div id="craft-result-body"></div>
 </section></div></div>`;
  document.getElementById('craft-rerun').onclick = () => {
    schedule();
    renderResults();
  };
  bindResultSettings(
    'craft',
    () => {
      const { simulationHours, hotSetting } = craftingDefaults();
      const changed = state.simulationHours !== simulationHours || state.hotSetting !== hotSetting;
      Object.assign(state, { simulationHours, hotSetting });
      save();
      if (changed) schedule();
      renderCrafting(language, { isActive: active });
    },
    () => renderResults({ keepToolbar: true }),
  );
  bindSimulationHours(host.querySelector('[data-simulation-hours]'), (hours) => {
    if (state.simulationHours === hours) return;
    state.simulationHours = hours;
    save();
    schedule();
    renderResults({ keepToolbar: true });
  });
  restoreDetails(host);
  host.querySelectorAll('[data-craft-skill]').forEach(
    (el) =>
      (el.onclick = () => {
        const skill = el.dataset.craftSkill;
        if (state.skill !== skill) craftingUpdater.invalidate();
        stopWorker();
        clearTimeout(timer);
        state.skill = skill;
        group = '';
        save();
        renderCrafting(language, { isActive: active });
      }),
  );
  host.querySelectorAll('[data-craft-field]:not([data-simulation-hours])').forEach((el) => {
    const key = el.dataset.craftField,
      keys = key.split('.'),
      last = keys.pop(),
      group = keys[0];
    const showsBonus = group === 'masteries' || group === 'house' || group === 'perks';
    if (showsBonus)
      el.oninput = () => {
        if (el.value !== '' && el.checkValidity())
          updateCharacterBonusNote(el, 'craft', key, el.valueAsNumber, language);
      };
    const commit = (item) => {
      if (
        el.type === 'number' &&
        (el.value === '' ||
          !(key === 'weeklyXp'
            ? Number.isFinite(el.valueAsNumber) && el.valueAsNumber >= 0 && el.valueAsNumber <= 1e7
            : el.checkValidity()))
      ) {
        el.setAttribute('aria-invalid', 'true');
        el.reportValidity();
        return;
      }
      const target = keys.reduce((owner, part) => owner[part], state);
      if (item) Object.assign(target, item);
      else
        target[last] =
          el.type === 'checkbox' ? el.checked : key === 'hotSetting' ? el.value : Number(el.value);
      state = normalizeCrafting(state);
      clock = Date.now();
      save();
      schedule();
      if (group === 'levels' || showsBonus) {
        el.removeAttribute('aria-invalid');
        el.value = state[group][last];
        if (showsBonus) updateCharacterBonusNote(el, 'craft', key, state[group][last], language);
        renderResults({ keepToolbar: true });
      } else renderCrafting(language, { isActive: active });
    };
    if (el.dataset.items) bindCharacterItem(el, language, commit);
    else el.onchange = () => commit();
  });
  document.getElementById('craft-reset').onclick = () => {
    craftingUpdater.reset();
    const { simulationHours, hotSetting } = state;
    state = { ...craftingDefaults(), simulationHours, hotSetting };
    importStatus = null;
    save();
    schedule();
    renderCrafting(language, { isActive: active });
  };
  document.getElementById('craft-import').onclick = () => craftingUpdater.read();
  const reset = document.getElementById('craft-reset-storage');
  if (reset)
    reset.onclick = () => {
      if (!confirm(text('删除制造存档并恢复默认配置？', 'Delete crafting storage and restore defaults?')))
        return;
      try {
        resetCraftingConfig(localStorage);
      } catch {
        notice = 'savedInvalid';
        renderNotice();
        return;
      }
      craftingUpdater.reset();
      state = craftingDefaults();
      storageBlocked = false;
      notice = '';
      importStatus = null;
      save();
      schedule();
      renderCrafting(language, { isActive: active });
    };
  renderHot();
  renderResults();
  renderImport();
  renderNotice();
  if (active && !running) startSimulation();
}
subscribe((change) => {
  if (change.prices || change.market) renderResults({ keepToolbar: true });
});

const craftingUpdater = registerCharacterUpdates('craft', {
  busy: () => importBusy || storageBlocked,
  revision: () => JSON.stringify(state),
  onBusy: (value) => {
    importBusy = value;
    renderImport();
  },
  apply: (snapshot) => {
    const { state: imported, ...result } = importCrafting(state, snapshot);
    state = imported;
    importStatus = result;
    clock = Date.now();
    save();
    schedule();
    renderCrafting(language, { isActive: active });
    return saveOK;
  },
  onError: (error) => {
    importStatus = { error: error.message };
    renderImport();
  },
});

function renderHot() {
  const hot = document.getElementById('craft-hot-schedule');
  if (!hot) return;
  try {
    hot.innerHTML =
      state.hotSetting === 'current'
        ? simulationHotMarkup(
            clock,
            state.simulationHours,
            language,
            esc,
            state.skill,
            skillName(state.skill),
            state.gear.earring,
          )
        : state.hotSetting === 'game'
          ? `<p class="micro">${text('沿用游戏内置预测的热门规则。', 'Uses the in-game predictor hot bonus rules.')}</p>`
          : '';
  } catch (error) {
    hot.textContent = errorText(error.message);
  }
}

export function getCraftingConfig() {
  return structuredClone(state);
}
