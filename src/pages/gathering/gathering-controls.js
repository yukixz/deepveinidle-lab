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
  characterLoadout,
  characterSkills,
  characterRarityOptions,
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
import {
  bonusPercent,
  compactNumber,
  formatOneDecimal,
  formatPercent,
  formatUnitPrice,
} from '../../utils/number-format.js';
import { getSnapshot, subscribe } from '../../shared/prices/price-service.js';
import { valueCombatRewards } from '../../shared/prices/item-prices.js';
import * as game from '../../upstream.js';
import { translatedName, translatedItemName } from '../../core/i18n.js';
import { sortEnemies } from '../../shared/combat/model.js';
import { bindSimulationHours, simulationHoursField } from '../../components/simulation-hours-control.js';
import { simulationHotMarkup, rewardAmount } from '../../shared/combat/combat-hot.js';
import { randomSimulationSeed } from '../../utils/simulation-seed.js';
import { workCharacterImportWarnings } from '../../shared/character/character-import-copy.js';
import {
  registerCharacterUpdates,
  characterBuildPanel,
  characterStorageFailureText,
  renderCharacterImportStatus,
} from '../../shared/character/import-controls.js';
import {
  workEquipmentSlots,
  gatheringStorageKey,
  gatheringDefaults,
  normalizeGathering,
  gatheringSkills,
  gatheringSlots,
  slotItems,
  gatheringGear,
  gatheringPotions,
  gatheringRooms,
  gatheringMasteries,
  gatheringPerks,
  selectedGatheringJobs,
  gatheringStats,
  gatheringJobStats,
  importGathering,
} from '../../shared/work/gathering-model.js';

let state = gatheringDefaults(),
  language = 'zh',
  query = '',
  sort = 'levelReq',
  direction = 'desc',
  saveOK = true,
  status = null,
  busy = false,
  active = false;
let worker = null,
  timer = null,
  signature = '',
  current = null;
export const getGatheringConfig = () => structuredClone(state);

try {
  const saved = localStorage.getItem(gatheringStorageKey);
  if (saved) state = normalizeGathering(JSON.parse(saved));
} catch {
  status = { error: 'savedInvalid' };
}

const text = (zh, en) => (language === 'zh' ? zh : en);
const name = (s) => translatedName(s, language);
const skillName = (k) =>
  name({ mining: 'Mining', fishing: 'Fishing', woodcutting: 'Woodcutting', thieving: 'Thieving' }[k]);
const rarities = () =>
  text(['普通', '罕见', '稀有', '史诗', '传说'], ['Normal', 'Uncommon', 'Rare', 'Epic', 'Legendary']);
const itemLabel = (id) => `${translatedItemName(id, language)} · ${rarities()[game.itemTier(id)]}`;
const options = (arr, value) =>
  arr
    .map(
      ([v, label]) =>
        `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(label)}</option>`,
    )
    .join('');
const select = (key, label, choices, value = state[key]) =>
  `<label class="potion"><span>${esc(label)}</span><select ${key.startsWith('brews.') ? 'class="character-rarity"' : ''} data-gather-field="${key}" aria-label="${esc(label)}">${options(choices, value)}</select></label>`;
const field = (key, label, value, min = 0, max = Number.MAX_SAFE_INTEGER, step = 1) =>
  `<label class="number-field"><span>${esc(label)}</span><input data-gather-field="${key}" type="number" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${esc(label)}"></label>`;
// The 0.1 spinner step must not reject captured or manually entered fractions.
const validNumberInput = (el) =>
  ['weeklyXp', 'worldRarity'].includes(el.dataset.gatherField)
    ? el.value === '' ||
      (Number.isFinite(el.valueAsNumber) && el.valueAsNumber >= 0 && el.valueAsNumber <= 1e7)
    : el.checkValidity();
const check = (key, label) =>
  `<label class="check"><span>${esc(label)}</span><input type="checkbox" data-gather-field="${key}" ${state[key] ? 'checked' : ''}></label>`;
const section = (id, label, html, open = false) => characterGroup(`gather-${id}`, label, html, open);
const format = (value, digits = 1) =>
  value.toLocaleString(language === 'zh' ? 'zh-CN' : 'en', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
const amount = (value, metric = 'count') => {
  if (value === null) return text('未完整定价', 'Incomplete pricing');
  const scaled = rewardAmount(value, 'day', state.simulationHours);
  const compact = ['xp', 'coins', 'value'].includes(metric) ? compactNumber(scaled) : null;
  return compact ?? format(scaled, ['xp', 'coins', 'value'].includes(metric) ? 0 : 1);
};
const errorText = (code) =>
  ({
    invalidTime: text('设备时间无效', 'Invalid device time'),
    invalidDuration: text('模拟时长无效', 'Invalid duration'),
    noSites: text('没有有效采集点', 'No valid gathering sites'),
    invalidSite: text('采集点无效', 'Invalid gathering site'),
    invalidRoute: text('无法建立采集路线', 'Could not start a gathering route'),
    levelTooLow: text('等级不足', 'Level too low'),
    unreachable: text('无法到达采集点或仓库', 'Unreachable site or depot'),
    'routeStopped:unreachable': text('路线不可达，未生成结果', 'Route unreachable; no result was published'),
    'routeStopped:storageFull': text('仓库已满，路线停止', 'Storage full; route stopped'),
  })[code] ?? code;
function save() {
  try {
    localStorage.setItem(gatheringStorageKey, JSON.stringify(state));
    saveOK = true;
  } catch {
    saveOK = false;
  }
}
const { rememberDetails, restoreDetails } = createDetailsState('#gather-section');
function gearRow(slot) {
  const value = state.gear[slot],
    { id, tier, plus } = value;
  const encoded = id ? game.encode(game.withRarity(id, tier), plus) : null;
  const g = encoded ? gatheringGear(slot, encoded) : null;
  const movement = slot === 'mount';
  const toolNote =
    g &&
    [
      `${movement ? text('移动速度', 'Movement speed') : text('工具速度', 'Tool speed')} ${bonusPercent(g.bonus ?? 0, language)}`,
      !movement && `${text('幸运', 'Luck')} ${bonusPercent(game.toolLuck(encoded), language)}`,
    ]
      .filter(Boolean)
      .join(' · ');
  return workGearRow({
    language,
    attribute: 'data-gather-field',
    slot,
    value,
    items: slotItems(slot),
    note: g
      ? workEquipmentSlots.includes(slot) || slot === 'earring'
        ? workEquipmentNote(slot, state, language)
        : slot === 'amulet'
          ? `${text('幸运', 'Luck')} ${bonusPercent(g.luck ?? 0, language)}`
          : toolNote
      : '—',
  });
}
const detailLine = (label, value) =>
  `<div class="loot-line"><span>${label}</span><span>${value}</span></div>`;
function detail(id, summary, html) {
  return `<details class="reward-detail" id="gather-${id}"><summary>${summary}</summary><div>${html}</div></details>`;
}
function priceWarning(missing) {
  return missing?.length
    ? `<span title="${text('部分物品缺价，按 0 估值', 'Some items are missing prices and valued at zero')}" aria-label="${text('缺价', 'Unset price')}">⚠</span> `
    : '';
}
function priceNote(id, group) {
  if (game.isPet(Number(id))) return '';
  const p = pageValuation('gather', getSnapshot())(id, group);
  return (
    (p.fallback
      ? `<span title="${text('部分物品缺价，按 0 估值', 'Some items are missing prices and valued at zero')}">⚠</span> `
      : '') + formatUnitPrice(p.price, language)
  );
}
function expectedQuantity(value) {
  if (value === 0) return '0';
  if (value < 0.1) return '1/' + format(1 / value, 0);
  const digits = value >= 10 ? 0 : 2;
  return value.toLocaleString(language === 'zh' ? 'zh-CN' : 'en', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
function methodNote() {
  return (
    (state.discardGathered
      ? text(
          '已开启丢弃采集物：产物及收入仅计入已存放与期末未丢弃的机会期望，已丢弃部分不估值；特殊奖励按各自规则保留。',
          'Discard gathering is enabled: items and income include only stored and end-of-run retained opportunity expectations. Discarded items have no value; special rewards follow their own rules.',
        ) + '<br>'
      : '') +
    text(
      '采集次数、额外耗时、经验、回仓及偷窃被抓和停顿来自<strong class="simulation-caveat">原始模拟</strong>；金币按本次模拟成功次数计算，主要产物与额外掉落为基于本次模拟机会的<strong class="simulation-caveat">数学期望</strong>，活动礼盒仍按原始模拟统计；收入结合物品价格推算，利润扣除按所选时长计算的药剂成本。',
      'Gather counts, extra time, XP, banking, catches and stuns come from the <strong class="simulation-caveat">original simulation</strong>; coins use successful actions in this run, while main products and extra drops are <strong class="simulation-caveat">mathematical expectations</strong> based on its opportunities. Event boxes still use simulated counts. Income uses item prices; profit deducts potion costs based on the selected duration.',
    )
  );
}
function itemDetail(items) {
  return (
    Object.entries(items)
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(
        ([id, qty]) =>
          `<div class="gather-item"><span>${esc(itemLabel(Number(id)))} ${priceNote(id, 'products')}</span><span>${expectedQuantity(rewardAmount(qty, 'day', state.simulationHours))}</span></div>`,
      )
      .join('') || text('无', 'None')
  );
}
function potionDetail(items) {
  return (
    Object.entries(items)
      .map(
        ([id, qty]) =>
          `<div class="loot-line"><span>${esc(itemLabel(Number(id)))} ${priceNote(id, 'consumables')}</span><span>${format(rewardAmount(qty, 'day', state.simulationHours), 1)}</span></div>`,
      )
      .join('') || '0.0'
  );
}
function siteDetails(job, result) {
  return result ? detailLine(text('初始仓库', 'Starting depot'), result.homeBank) : '';
}
const periodSuffix = () => text('/天', '/day');
function headers() {
  const suffix = periodSuffix(),
    entries = [
      [text('任务', 'Task'), 'levelReq'],
      [text('经验', 'XP') + suffix, 'xp'],
      [text('收入', 'Income') + suffix, 'totalIncome'],
      [text('利润', 'Profit') + suffix, 'profit'],
      [text('额外耗时', 'Extra time'), 'movingRatio'],
      [text('采集次数', 'Gathering') + suffix, 'completed'],
      [text('金币', 'Coins') + suffix, 'coins'],
      [text('主要产物', 'Main items') + suffix, 'normalValue'],
      [text('额外掉落', 'Extra drops') + suffix, 'rareValue'],
      [text('消耗品', 'Consumables') + suffix, 'potionCost'],
    ];
  return (
    entries
      .map(
        ([label, key]) =>
          `<th aria-sort="${sort === key ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}"><button class="sort-header" data-gather-sort="${key}">${label} <span class="sort-arrow">${sort === key ? (direction === 'asc' ? '↑' : '↓') : '↕'}</span></button></th>`,
      )
      .join('') + `<th scope="col">${text('操作', 'Actions')}</th>`
  );
}
function renderStatus() {
  const el = document.getElementById('gather-import-status');
  if (!el) return;
  const warnings = workCharacterImportWarnings(language, status?.warnings);
  renderCharacterImportStatus(el, language, status, busy, { warnings });
  document.getElementById('gather-import').disabled = busy;
}
function valuedResult(result) {
  try {
    const snapshot = getSnapshot(),
      price = pageValuation('gather', snapshot);
    return valueCombatRewards(result, snapshot, {
      rewards: (id) => price(id, 'products'),
      consumables: (id) => price(id, 'consumables'),
    });
  } catch (error) {
    return result
      ? {
          ...result,
          normalValue: null,
          rareValue: null,
          totalIncome: null,
          profit: null,
          potionCost: null,
          valuationError: error.message,
        }
      : result;
  }
}
function renderResults({ tableOnly = false } = {}) {
  const host = document.getElementById('gather-result-body');
  if (!host) return;
  rememberDetails('#gather-results');
  const jobs = selectedGatheringJobs(state).filter((j) =>
    `${j.name} ${translatedName(j.name, 'zh')}`.toLowerCase().includes(query.toLowerCase()),
  );
  host.onclick = (event) => {
    const button = event.target.closest('[data-work-upgrade]');
    if (!button || button.disabled) return;
    const job = jobs.find((job) => String(job.id) === button.dataset.workUpgrade);
    const result = valuedResult(current?.results.get(job.id));
    openWorkUpgrade(button, {
      page: 'gather',
      language,
      name: name(job.name),
      level: state.levels[job.skill],
      xp: state.workXp[job.skill],
      result: { ...result, cost: result.potionCost },
      materials: result.potionItems,
      itemLabel,
      missingPrices: result.profitMissingPrices?.length,
    });
  };
  const rows = sortEnemies(jobs, sort, direction, (j) =>
    sort === 'levelReq' ? j.levelReq : valuedResult(current?.results.get(j.id))?.[sort],
  );
  const rewardRow = (job) => {
    const r = valuedResult(current?.results.get(job.id)),
      error = current?.errors.get(job.id),
      locked = state.levels[job.skill] < job.levelReq,
      preview = gatheringJobStats(state, job);
    const workInfo = [
      [
        text('平均采集耗时', 'Average gathering time'),
        formatOneDecimal(preview.seconds, language) + ' ' + text('秒', 's'),
      ],
      [
        text('每刻完成概率', 'Completion chance per tick'),
        formatOneDecimal(preview.chance * 100, language) + '%',
      ],
    ]
      .map(([label, value]) => detailLine(label, value))
      .join('');
    let cells;
    if (locked || !r) {
      const label = locked
        ? text('等级不足', 'Level too low')
        : error
          ? esc(errorText(error))
          : current?.error
            ? esc(errorText(current.error))
            : '…';
      cells = `<td class="column-highlight">${label}</td><td class="column-highlight">${label}</td><td class="column-highlight">${label}</td><td class="hourly-muted">${locked ? label : detail(`${job.id}-sites`, label, siteDetails(job))}</td>${Array.from({ length: 5 }, () => `<td class="hourly-muted">${label}</td>`).join('')}`;
    } else {
      const timing =
        timingDetails(r, language, text('采集耗时', 'Gathering time')) +
        detailLine(text('回仓次数', 'Deposits'), format(r.deposits)) +
        (job.caught ? detailLine(text('被抓次数', 'Caught'), format(r.caught)) : '') +
        siteDetails(job, r);
      cells = `<td class="column-highlight">${detail(`${job.id}-xp`, amount(r.xp, 'xp'), detailLine(text('平均单次经验', 'Average XP per action'), r.completed > 0 ? formatOneDecimal(r.xp / r.completed, language) : '—'))}</td><td class="column-highlight">${priceWarning(r.missingPrices)}${amount(r.totalIncome, 'value')}</td><td class="column-highlight">${priceWarning(r.profitMissingPrices)}${amount(r.profit, 'value')}</td><td>${detail(`${job.id}-sites`, r.movingRatio === null ? '—' : formatOneDecimal(r.movingRatio * 100, language) + '%', timing)}${r.endedEarly ? `<small class="death-note">${text('提前停止', 'Stopped early')}</small>` : ''}</td><td>${detail(`${job.id}-completed`, format(rewardAmount(r.completed, 'day', state.simulationHours), 0), workInfo)}</td><td>${amount(r.coins, 'coins')}</td><td>${detail(`${job.id}-normal`, priceWarning(r.normalMissingPrices) + amount(r.normalValue, 'value'), itemDetail(r.normalItems))}</td><td>${detail(`${job.id}-rare`, priceWarning(r.rareMissingPrices) + amount(r.rareValue, 'value'), itemDetail(r.rareItems))}</td><td>${detail(`${job.id}-potions`, priceWarning(r.potionMissingPrices) + amount(r.potionCost, 'value'), detailLine(text('药剂成本', 'Potion cost'), amount(r.potionCost, 'value')) + potionDetail(r.potionItems))}</td>`;
    }
    const jobName = `<span class="enemy-name">${gameIcon(`gather-${job.id}`)}<span><strong>${esc(name(job.name))}</strong><small>${text('等级', 'Level')} ${job.levelReq}</small></span></span>`;
    return `<tr><td class="column-highlight">${job.caught ? detail(`${job.id}-level`, jobName, detailLine(text('起始被抓概率', 'Starting catch chance'), formatPercent(preview.caught, language))) : `<span id="gather-${job.id}-level">${jobName}</span>`}</td>${cells}${workUpgradeCell(job.id, text, !locked && r && !r.valuationError)}</tr>`;
  };
  const running = current?.running,
    progress = current?.progress;
  const status = document.querySelector('#gather-results .gather-progress');
  const statusText = current?.error
    ? errorText(current.error)
    : text('正在模拟采集任务', 'Simulating gathering tasks') +
      ' · ' +
      (progress ? `${progress.completed}/${progress.total}` : '…') +
      ' · ' +
      state.simulationHours +
      'h';
  const rowsHtml = rows.length
    ? rows.map(rewardRow).join('')
    : `<tr><td colspan="11" class="empty-results">${text('没有匹配的任务', 'No matching tasks')}</td></tr>`;
  status.hidden = !running && !current?.error;
  status.textContent = statusText;
  const tbody = host.querySelector('tbody');
  if (tableOnly && tbody) {
    tbody.innerHTML = rowsHtml;
    restoreDetails('#gather-results');
    return;
  }
  const stats = gatheringStats(state);
  document.getElementById('gather-overview').innerHTML =
    `${pageHeading('gather', language, `<span class="style-badge">${skillName(state.skill)}</span>`)}<div class="stats gather-stats">${[
      [text('经验加成', 'XP bonus'), formatPercent(stats.xpBonus, language, { signed: true })],
      [
        text('采集速度加成', 'Gather speed bonus'),
        formatPercent(stats.speedBonus, language, { signed: true }),
      ],
      [text('幸运加成', 'Luck bonus'), formatPercent(stats.luckBonus, language, { signed: true })],
      [text('移动速度', 'Movement speed'), formatPercent(stats.moveSpeed, language)],
    ]
      .map(([label, value]) => `<div class="stat"><span>${label}</span><strong>${value}</strong></div>`)
      .join('')}</div>`;
  host.innerHTML = `<div class="table-scroll"><table class="gather-table"><thead><tr>${headers()}</tr></thead><tbody>${rowsHtml}</tbody></table></div><p class="table-note">${text(state.discardGathered ? '初始背包为空，仓库无限，满包丢弃当前任务产物，必要时仍回仓；药水和祝福全程生效。模拟从配置等级的最低经验开始，未保留实际库存、队列、建设进度、增益到期或账号随机种子。' : '初始背包为空，仓库无限，满包回仓；药水和祝福全程生效。模拟从配置等级的最低经验开始，未保留实际库存、队列、建设进度、增益到期或账号随机种子。', state.discardGathered ? 'Starts with an empty pack and unlimited storage; drops current task products when full and banks if still needed. Potions and blessing stay active. The simulation starts at the minimum XP for the configured level. Actual inventory, queues, construction, buff expiry and account seeds are not preserved.' : 'Starts with an empty pack and unlimited storage; banks when full. Potions and blessing stay active. The simulation starts at the minimum XP for the configured level. Actual inventory, queues, construction, buff expiry and account seeds are not preserved.')} <strong class="simulation-caveat">${text('结果可能与游戏内预测及实际情况不同，单次模拟不代表长期随机期望。', 'Results may differ from in-game predictions and gameplay; one simulation is not a long-run random expectation.')}</strong> ${text('按全局设置价格估价；未设置价格使用商人价；每种启用药剂按每小时 1 个计费，祝福不计费。', 'Uses configured prices; unset prices use vendor prices. Each enabled potion costs one item per hour; blessing has no cost.')}<br>${methodNote()}</p>`;
  host.querySelectorAll('[data-gather-sort]').forEach(
    (el) =>
      (el.onclick = () => {
        const key = el.dataset.gatherSort;
        direction = key === sort ? (direction === 'asc' ? 'desc' : 'asc') : 'asc';
        sort = key;
        renderResults();
      }),
  );
  restoreDetails('#gather-results');
}
function startSimulation(force = false) {
  const next = JSON.stringify({
    ...state,
    vendorValues: undefined,
    valuationMode: undefined,
    workXp: undefined,
  });
  if (!force && signature === next) {
    renderResults();
    return;
  }
  worker?.terminate();
  worker = null;
  clearTimeout(timer);
  signature = next;
  current = { results: new Map(), errors: new Map(), sites: new Map(), running: true, now: Date.now() };
  renderHot();
  const run = current,
    token = next;
  timer = setTimeout(() => {
    if (current !== run || signature !== token) return;
    try {
      run.seed = randomSimulationSeed();
      worker = startWorkerTask(
        new URL('./gathering-worker.js', import.meta.url),
        { state: JSON.parse(token), now: run.now, seed: run.seed },
        (data) => {
          if (current !== run || signature !== token) return;
          if (data.progress) {
            run.progress = data.progress;
            if (data.progress.site) {
              const arr = run.sites.get(data.progress.jobId) ?? [];
              arr.push(data.progress.site);
              run.sites.set(data.progress.jobId, arr);
            }
          }
          if (data.result) run.results.set(data.result.jobId, data.result);
          if (data.jobError) run.errors.set(data.jobError.jobId, data.jobError.message);
          if (data.error) run.error = data.error;
          if (data.done || data.error) {
            run.running = false;
            worker = null;
          }
          renderResults({ tableOnly: true });
        },
        (event) => {
          if (current !== run || signature !== token) return;
          run.error = event.message || text('采集模拟失败', 'Gathering simulation failed');
          run.running = false;
          worker = null;
          renderResults({ tableOnly: true });
        },
      );
    } catch (error) {
      run.error = String(error.message ?? error);
      run.running = false;
      renderResults({ tableOnly: true });
    }
  }, 150);
  renderResults();
}
function characterPanel() {
  const skills = characterSkills(
    text('技能与等级', 'Skills and levels'),
    gatheringSkills.map((k) => ({
      button: `<button type="button" data-gather-skill="${k}" aria-pressed="${state.skill === k}" class="${state.skill === k ? 'selected' : ''}">${gameIcon(k)}${skillName(k)}</button>`,
      field: field(`levels.${k}`, skillName(k), state.levels[k], 1, game.maxLevel),
    })),
    { work: true },
  );
  const equipment = section(
    'equipment',
    text('工具与装备', 'Tools & equipment'),
    `
  <div class="character-equipment">${gatheringSlots.map(gearRow).join('')}</div>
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
    true,
  );
  const potions = section(
    'potions',
    text('药水', 'Potions'),
    `<div class="character-field-grid character-potions">${gatheringPotions
      .map(
        ({ kind, itemId }) => `<div>
  ${select(`brews.${kind}`, name(game.item(itemId).name), characterRarityOptions(language, text('未启用', 'Inactive')), state.brews[kind])}
  <p class="micro">${esc(potionEffectNote(kind, state.brews[kind], language))}</p></div>`,
      )
      .join('')}</div>`,
    true,
  );
  const home = section(
    'home',
    text('家园', 'Home'),
    `<div class="character-field-grid">${gatheringRooms
      .map((r) => characterBonusField('gather', `house.${r.id}`, name(r.name), state.house[r.id], language))
      .join('')}</div>`,
    true,
  );
  const masteries = section(
    'masteries',
    text('精通', 'Masteries'),
    `<div class="character-field-grid">${gatheringMasteries
      .map((m) =>
        characterBonusField('gather', `masteries.${m.id}`, name(m.name), state.masteries[m.id], language),
      )
      .join('')}</div>`,
    true,
  );
  const perks = section(
    'perks',
    text('特权', 'Perks'),
    `<div class="character-field-grid">${gatheringPerks
      .map((p) => {
        const label = name(p.name) + (p.id === 'hands' ? text('（偷窃）', ' (Thieving)') : '');
        return characterBonusField('gather', `perks.${p.id}`, label, state.perks[p.id], language);
      })
      .join('')}</div>`,
  );
  const other = section(
    'other',
    text('其它', 'Other'),
    `<div class="character-field-grid">
  ${bonusPercentageField(text('公会经验', 'Guild XP'), 'data-gather-field="guildXp"', state.guildXp)}
  ${bonusPercentageField(text('世界增益经验', 'World buff XP'), 'data-gather-field="weeklyXp"', state.weeklyXp)}
  ${bonusPercentageField(text('世界增益稀有发现', 'World buff rare finds'), 'data-gather-field="worldRarity"', state.worldRarity)}
  ${characterFieldWithNote(check('blessing', text('矿脉祝福', 'Vein Blessing')), veinBlessingNote(language, { rarity: true }))}
  ${characterFieldWithNote(check('discardGathered', text('丢弃采集物', 'Drop what I gather')), text('满包时才会丢弃，模拟结束时背包可能仍有剩余产物。', 'Items are discarded only when the pack is full; some may remain when the simulation ends.'))}
  ${characterFieldWithNote(check('ironman', text('铁人模式', 'Ironman')), text('不掉落坐骑', 'No mount drops'))}
 </div>`,
  );
  return characterBuildPanel(language, {
    page: 'gather',
    importId: 'gather-import',
    statusId: 'gather-import-status',
    content: `
  ${characterLoadout(skills, equipment, potions + masteries + home + perks + other)}
  <p class="save-note"${saveOK ? '' : ' data-import-problem'}>${saveOK ? text('● 采集配置独立保存在此浏览器', '● Gathering settings saved separately in this browser') : characterStorageFailureText(language)}</p>`,
  });
}
export function renderGathering(nextLanguage, { isActive = active } = {}) {
  language = nextLanguage;
  active = isActive;
  const host = document.getElementById('gather-content');
  if (!host) return;
  rememberDetails();
  const taskOptions = [
    ['all', text('全部', 'All')],
    ...selectedGatheringJobs({ ...state, jobSelection: 'all' })
      .sort((a, b) => b.levelReq - a.levelReq)
      .map((j) => [j.id, name(j.name)]),
  ];
  const task = `<select data-gather-field="jobSelection" aria-label="${text('任务', 'Task')}">${options(taskOptions, state.jobSelection)}</select>`;
  const simulation =
    simulationHoursField(language, state.simulationHours, 'data-gather-field', 'simulationHours') +
    select('hotSetting', text('热门加成', 'Hot bonuses'), [
      ['game', text('沿用游戏设置', 'Use game settings')],
      ['current', text('按照当前时间', 'Use current time')],
      ['off', text('不计入', 'Exclude')],
    ]) +
    '<div id="gather-hot-schedule"></div>';
  host.innerHTML = `<div class="results"><div id="gather-overview"></div>${characterPanel()}<div id="gather-results"><section class="panel enemies">
  <div class="enemies-heading simulation-heading result-panel-heading"><h2>${text('采集任务', 'Gathering tasks')}</h2><p class="simulation-progress gather-progress" role="status" hidden></p>${resultSettings('gather', language, `<div id="gather-simulation">${simulation}</div>`, 'gather-rerun')}</div>
  <div class="toolbar target-toolbar">${task}<div class="search-wrap"><img class="search-icon" src="${searchImage}" alt="" width="14" height="14"><input id="gather-search" type="search" value="${esc(query)}" placeholder="${text('搜索任务名称（中 / 英）', 'Search tasks in English or Chinese')}" aria-label="${text('搜索采集任务', 'Search gathering tasks')}"></div><p class="micro">${text('按游戏客户端规则优先选择最靠近首选仓库的采集点。', 'Follows the game client by preferring sites closest to the preferred depot.')}</p></div>
  <div id="gather-result-body"></div>
 </section></div></div>`;
  document.getElementById('gather-search').oninput = (event) => {
    query = event.target.value;
    renderResults({ tableOnly: true });
  };
  document.getElementById('gather-rerun').onclick = () => startSimulation(true);
  bindResultSettings(
    'gather',
    () => {
      const { simulationHours, hotSetting } = gatheringDefaults();
      Object.assign(state, { simulationHours, hotSetting });
      save();
      renderGathering(language, { isActive: active });
    },
    renderResults,
  );
  bindSimulationHours(host.querySelector('[data-simulation-hours]'), (hours) => {
    if (state.simulationHours === hours) return;
    state.simulationHours = hours;
    save();
    if (active) startSimulation();
    else {
      renderHot();
      renderResults();
    }
  });
  host.querySelectorAll('[data-gather-field]:not([data-simulation-hours])').forEach((el) => {
    const key = el.dataset.gatherField,
      keys = key.split('.'),
      last = keys.pop(),
      group = keys[0];
    const showsBonus = group === 'masteries' || group === 'house' || group === 'perks';
    const saveField = (item) => {
      const target = keys.reduce((owner, part) => owner[part], state);
      if (item) Object.assign(target, item);
      else
        target[last] =
          el.type === 'checkbox'
            ? el.checked
            : ['jobSelection', 'hotSetting'].includes(key)
              ? el.value
              : Number(el.value);
      state = normalizeGathering(state);
      if (showsBonus) updateCharacterBonusNote(el, 'gather', key, state[group][last], language);
      save();
    };
    const commit = (item) => {
      if (el.type === 'number' && !validNumberInput(el)) {
        el.reportValidity();
        return;
      }
      saveField(item);
      if (key === 'jobSelection' || group === 'levels' || showsBonus) {
        el.value = key === 'jobSelection' ? state.jobSelection : state[group][last];
        if (active) startSimulation();
        else renderResults();
      } else renderGathering(language, { isActive: active });
    };
    if (el.dataset.items) bindCharacterItem(el, language, commit);
    else el.onchange = () => commit();
    if (el.type === 'number')
      el.oninput = () => {
        if (el.value === '' || !validNumberInput(el)) return;
        saveField();
        if (active) startSimulation();
        else renderResults();
      };
  });
  host.querySelectorAll('[data-gather-skill]').forEach(
    (el) =>
      (el.onclick = () => {
        const skill = el.dataset.gatherSkill;
        if (state.skill !== skill) gatheringUpdater.invalidate();
        state.skill = skill;
        state.jobSelection = 'all';
        save();
        renderGathering(language, { isActive: true });
      }),
  );
  document.getElementById('gather-reset').onclick = () => {
    gatheringUpdater.reset();
    const { skill, jobSelection, simulationHours, hotSetting } = state;
    state = { ...gatheringDefaults(), jobSelection, simulationHours, hotSetting };
    if (jobSelection !== 'all') state.skill = skill;
    status = null;
    save();
    renderGathering(language, { isActive: active });
  };
  document.getElementById('gather-import').onclick = () => gatheringUpdater.read();
  if (active) startSimulation();
  else renderResults();
  renderHot();
  renderStatus();
  restoreDetails();
}

subscribe((change) => {
  if (change.prices || change.market) renderResults();
});

const gatheringUpdater = registerCharacterUpdates('gather', {
  busy: () => busy,
  revision: () => JSON.stringify(state),
  onBusy: (value) => {
    busy = value;
    renderStatus();
  },
  apply: (snapshot) => {
    const { state: imported, ...result } = importGathering(state, snapshot);
    state = imported;
    status = result;
    save();
    renderGathering(language, { isActive: active });
    return saveOK;
  },
  onError: (error) => {
    status = { error: error.message };
    renderStatus();
  },
});

function renderHot() {
  const hot = document.getElementById('gather-hot-schedule');
  if (!hot) return;
  try {
    hot.innerHTML =
      state.hotSetting === 'current'
        ? simulationHotMarkup(
            current?.now ?? Date.now(),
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
