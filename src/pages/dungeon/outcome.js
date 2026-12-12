import { formatCardNumber, formatPercent, formatUnitPrice } from '../../utils/number-format.js';

import * as game from '../../upstream.js';
import { characterRarities, escapeCharacterText as esc } from '../../components/character-build.js';

import {
  dungeonChestValuation,
  dungeonCostCategory,
  dungeonCostEstimate,
  dungeonDailyEstimate,
} from './dungeon-economics.js';
import { dungeonItemLine, dungeonProfitMarkup } from './dungeon-profit-results.js';
import { pageValuation } from '../../shared/prices/page-prices.js';
import { getSnapshot } from '../../shared/prices/price-service.js';

import { dungeonObservationMarkup } from './dungeon-results.js';

import { translatedItemName } from '../../core/i18n.js';

import { dungeonEquipmentIssues, validDungeonLineup } from './dungeon-model.js';

export function outcomeView({
  language,
  text,
  outcome,
  state,
  runsDraft,
  enteredSeed,
  named,
  memberLabel,
  itemName,
  pathNames,
  getZone,
  title,
}) {
  function stat(label, value, primary = false) {
    return `<div class="stat${primary ? ' primary' : ''}"><span>${label}</span><strong>${value}</strong></div>`;
  }

  function formatDungeonTime(ticks) {
    const duration = (ticks * game.tickMs) / 1000;
    if (duration < 60) return `${formatCardNumber(duration, language)} ${text('秒', 's')}`;
    const seconds = Math.round(duration);
    const minutes = Math.floor(seconds / 60),
      remainder = seconds % 60;
    return text(`${minutes}分${remainder}秒`, `${minutes} min ${remainder} s`);
  }

  function renderOutcome() {
    const host = document.getElementById('dungeon-outcome');
    if (!host) return;
    const session = outcome,
      tally = session?.tally,
      summary = tally?.runs ? game.summarizeDungeon(tally) : null;
    const status = session?.status,
      count = session ? ` · ${tally?.runs ?? 0} / ${session.runs}` : '';
    const duplicate = !validDungeonLineup(state);
    const equipmentIssues = dungeonEquipmentIssues(state);
    const message = duplicate
      ? text('两名后勤须选择不同路线。', 'Choose a different path for each skiller.')
      : ({
          running: text('正在模拟', 'Simulating') + count,
          stopped: text('已停止', 'Stopped') + count,
          done: text('已完成', 'Complete') + count,
          error: text('地牢模拟失败。', 'Dungeon simulation failed.'),
          rejected: text('原版模拟未能让队伍入场。', 'The original simulator could not admit the party.'),
        }[status] ?? '');
    document.getElementById('dungeon-start').disabled =
      runsDraft !== null ||
      enteredSeed() === null ||
      duplicate ||
      equipmentIssues.length > 0 ||
      status === 'running';
    document.getElementById('dungeon-stop').disabled = status !== 'running';
    document.getElementById('dungeon-progress-text').textContent = message;
    const equipmentError = document.getElementById('dungeon-equipment-error');
    equipmentError.innerHTML = equipmentIssues
      .map(({ index, id, skill, level }) => {
        const requirement = text(
          `需要${named(skill)} ${level} 级`,
          `requires ${named(skill)} level ${level}`,
        );
        return `<li>${esc(`${memberLabel(state.members[index], index)} · ${itemName(id)} · ${requirement}`)}</li>`;
      })
      .join('');
    equipmentError.hidden = !equipmentIssues.length;
    const progress = document.getElementById('dungeon-progress');
    progress.hidden = status !== 'running';
    progress.max = session?.runs ?? 1;
    progress.value = tally?.runs ?? 0;
    const members = (session?.members ?? []).map((member, index) => ({
      ...member,
      label: memberLabel(member, index),
      route: member.path ? text(...pathNames[member.path]) : null,
    }));
    const relics = session?.observation?.relics;
    const relicsPer = tally?.seats > 0 && relics !== undefined ? relics / tally.seats : null;
    const cycleHours = (tally?.cycleTicks * game.tickMs) / 3600000;
    const uncertainty = summary && formatCardNumber(summary.plus, language, 0);
    const clearChance = summary
      ? formatPercent(tally.cleared / tally.runs, language) +
        `<small>${text(`（±${uncertainty} 个百分点）`, ` (±${uncertainty} pp)`)}</small>`
      : '—';
    host.innerHTML = `
  ${session?.stale ? `<p class="table-note">${text('结果来自修改前的配置。', 'These results use the previous configuration.')}</p>` : ''}
  <div class="stats dungeon-stats">
   ${stat(text('通关率', 'Clear chance'), clearChance, true)}
   ${stat(text('平均通关时间', 'Average clear time'), summary ? (summary.clearTicks === null ? text('未通关', 'No clears') : formatDungeonTime(summary.clearTicks)) : '—')}
   ${stat(text('每小时通关次数', 'Clears per hour'), summary && cycleHours > 0 ? formatCardNumber(tally.cleared / cycleHours, language, 1) : '—')}
   ${stat(text('每人每小时宝箱', 'Chests per player per hour'), summary ? formatCardNumber(summary.chestsPerHour, language, 1) : '—')}
   ${stat(text('每人每小时遗物', 'Relics per player per hour'), relicsPer === null || !(cycleHours > 0) ? '—' : formatCardNumber((relicsPer * tally.runs) / cycleHours, language, 1))}
   ${stat(text('每人每次宝箱', 'Chests per player per run'), summary ? formatCardNumber(summary.chestsPer, language, 2) : '—')}
   ${stat(text('每人每次遗物', 'Relics per player per run'), relicsPer === null ? '—' : formatCardNumber(relicsPer, language, 2))}
  </div>
  ${dungeonObservationMarkup(session?.observation, members, language)}`;
    renderCosts();
  }

  function renderCosts() {
    const host = document.getElementById('dungeon-costs');
    if (!host) return;
    const { tally, observation, members = [], stale, zone = getZone() } = outcome ?? {};
    const valuation = pageValuation('dungeon', getSnapshot());
    let chest,
      estimate,
      daily,
      overflow = false;
    try {
      chest = dungeonChestValuation(zone, state.keyTier, valuation);
      estimate = dungeonCostEstimate(tally, observation, members, (id) => valuation(id, 'consumables'));
      daily = dungeonDailyEstimate(tally, observation, estimate, zone, chest, valuation);
    } catch (error) {
      if (error.message !== 'priceOverflow') throw error;
      overflow = true;
    }
    const formatMoney = (value) => (value == null ? '—' : formatUnitPrice(value, language));
    const formatDailyCost = (value) => formatMoney(daily && value !== null ? value * daily.perDay : null);
    const rarities = characterRarities(language);
    const itemLabel = (id) =>
      esc(
        translatedItemName(id, language) +
          (game.itemSupportsRarity(game.baseItemId(id)) ? ' · ' + rarities[game.itemTier(id)] : ''),
      );
    const costItem = ({ id, quantity, estimated, price, amount }) =>
      dungeonItemLine(
        itemLabel(id),
        formatMoney(price),
        (estimated ? text('估算 ', 'Est. ') : '') + formatCardNumber(quantity * daily.perDay, language, 2),
        formatDailyCost(amount),
      );
    const openDetails = new Set([...host.querySelectorAll('details[open]')].map((detail) => detail.id));
    const focusedDetail = document.activeElement?.closest('#dungeon-costs details')?.id;
    const detail = (
      id,
      summary,
      body,
    ) => `<details id="${id}" class="reward-detail"${openDetails.has(id) ? ' open' : ''}>
   <summary>${summary}</summary><div>${body}</div>
  </details>`;
    const costCell = (items, category, index) => {
      if (!daily) return '—';
      const campFood = category === 'food' && members[index].role === 'camp';
      if (!items.length) {
        return campFood && observation.members[index + 1].foodGiven === 0 ? '0' : '—';
      }
      const priced = items.filter((item) => item.amount !== null);
      const total = priced.length || campFood ? priced.reduce((sum, item) => sum + item.amount, 0) : null;
      const warning = text(
        '部分物资缺价，金额仅含已定价项目。',
        'Some supplies are unpriced. Amounts include priced entries only.',
      );
      const note =
        priced.length < items.length ? `<span title="${warning}" aria-label="${warning}">⚠</span> ` : '';
      return detail(
        `dungeon-cost-${index}-${category}`,
        note + formatDailyCost(total),
        items.map(costItem).join(''),
      );
    };
    const headers = [
      text('角色', 'Character'),
      text('利润/天', 'Profit/day'),
      text('地牢成本/天', 'Dungeon cost/day'),
      text('入场费/天', 'Entry fees/day'),
      text('食物/天', 'Food/day'),
      text('地牢补给/天', 'Dungeon supplies/day'),
      text('药剂/天', 'Potions/day'),
    ];
    const dailyCell = (amount, missing, profit = false) => {
      const note = profit
        ? text('利润估值不完整', 'Incomplete profit estimate')
        : text('仅含已定价项目', 'Priced entries only');
      return `<td class="dungeon-daily-amount">${missing ? `<span title="${note}" aria-label="${note}">⚠</span> ` : ''}${formatMoney(amount)}</td>`;
    };
    const scrollPositions = Array.from(host.querySelectorAll('.table-scroll'), (table) => [
      table.id,
      table.scrollLeft,
    ]);
    host.innerHTML = `
  ${stale ? `<p class="table-note">${text('结果来自修改前的配置。', 'These results use the previous configuration.')}</p>` : ''}
  ${
    overflow
      ? `<p class="issue-box" role="alert">${text('收益或成本超出可估算范围。', 'Income or cost exceeds the supported range.')}</p>`
      : dungeonProfitMarkup(chest, daily, title(zone), language, itemLabel, detail)
  }
  ${estimate?.missing ? `<p class="micro">${text('部分物资缺价，金额仅含已定价项目。', 'Some supplies are unpriced. Amounts include priced entries only.')}</p>` : ''}
  <h3 id="dungeon-cost-table-title">${text('各角色收益', 'Earnings by character')}</h3>
  <div class="table-scroll" id="dungeon-character-cost-scroll" tabindex="0" role="region" aria-labelledby="dungeon-cost-table-title">
   <table class="dungeon-cost-table" aria-labelledby="dungeon-cost-table-title"><thead><tr>${headers.map((label, index) => `<th scope="col"${index === 1 || index === 2 ? ' class="dungeon-daily-amount"' : ''}>${label}</th>`).join('')}</tr></thead>
   <tbody>${
     estimate
       ? estimate.rows
           .map(({ entryFee: fee, items }, index) => {
             const cells = { food: [], supply: [], potion: [] };
             for (const item of items) cells[dungeonCostCategory(item.id)].push(item);
             const share = daily?.rows[index];
             return `<tr><th scope="row">${esc(memberLabel(members[index], index))}</th>
     ${dailyCell(share?.profit, share?.dungeonCostMissing || daily?.keys.amount === null || daily?.incomeMissing, true)}
     ${dailyCell(share?.dungeonCost, share?.dungeonCostMissing)}<td>${formatDailyCost(fee)}</td>
     ${Object.entries(cells)
       .map(
         ([category, items]) =>
           `<td data-cost-category="${category}">${costCell(items, category, index)}</td>`,
       )
       .join('')}</tr>`;
           })
           .join('')
       : `<tr><td class="empty-results" colspan="${headers.length}">${text('暂无可估算的模拟样本。', 'No simulation samples to estimate yet.')}</td></tr>`
   }</tbody></table></div>
  ${daily ? `<p class="table-note">${text('地牢成本按各角色的模拟消耗折算。每日收入和钥匙成本按五人均分。', 'Dungeon costs use each character’s simulated consumption. Daily income and key costs are shared equally among the five characters.')}</p>` : ''}`;
    for (const [id, left] of scrollPositions) {
      const table = document.getElementById(id);
      if (table) table.scrollLeft = left;
    }
    if (focusedDetail)
      document.getElementById(focusedDetail)?.querySelector('summary').focus({ preventScroll: true });
  }

  return { renderOutcome, renderCosts };
}
