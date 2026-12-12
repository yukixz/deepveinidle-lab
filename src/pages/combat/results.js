import { escapeHtml as esc } from '../../utils/html.js';

import { configuredCombatDropBonus } from '../../shared/combat/combat-expectation.js';

import { combatOutfitEffectsNote } from '../../shared/work/work-config-effects.js';

import * as game from '../../upstream.js';

import { pageValuation } from '../../shared/prices/page-prices.js';
import { timingDetails } from '../../components/activity-timing.js';

import { openWorkUpgrade, workUpgradeCell } from '../../components/work-upgrade.js';

import {
  compactNumber,
  formatCardNumber,
  formatDropQuantity,
  formatPercent,
  formatOneDecimal,
  formatUnitPrice,
} from '../../utils/number-format.js';

import { getSnapshot } from '../../shared/prices/price-service.js';
import { valueCombatRewards } from '../../shared/prices/item-prices.js';

import { rewardAmount } from '../../shared/combat/combat-hot.js';

import { skills, calculate, sortEnemies } from '../../shared/combat/model.js';
export function combatResults({
  sort,
  sortDirection,
  t,
  $,
  state,
  language,
  query,
  dict,
  hourly,
  name,
  simulationError,
}) {
  const enemyColumns = [
    ['enemy', 'level'],
    ['xpHour', 'xp'],
    ['totalIncomeHour', 'totalIncome'],
    ['profitHour', 'profit'],
    ['movingShare', 'movingRatio'],
    ['killsHour', 'kills'],
    ['coinsHour', 'coins'],
    ['normalHour', 'normalValue'],
    ['rareHour', 'rareValue'],
    ['extraHour', 'extraValue'],
    ['foodHour', 'consumableCost'],
    ['actions'],
  ];
  const simulationSortKeys = new Set([
    'homeBank',
    'kills',
    'xp',
    'coins',
    'normal',
    'rare',
    'normalValue',
    'rareValue',
    'extraValue',
    'totalIncome',
    'profit',
    'consumableCost',
  ]);
  function visibleEnemyColumns() {
    return enemyColumns;
  }
  function enemyHeaders() {
    return visibleEnemyColumns()
      .map(
        ([label, key]) =>
          `<th ${key ? `data-column="${key}" aria-sort="${key === sort ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}"` : ''}>${key ? `<button class="sort-header" data-sort="${key}">${t(label)} <span class="sort-arrow" aria-hidden="true">${key === sort ? (sortDirection === 'asc' ? '↑' : '↓') : '↕'}</span></button>` : t(label)}</th>`,
      )
      .join('');
  }
  function renderResults() {
    const openLevels = new Set(
      [...document.querySelectorAll('#rows details.level-detail[open]')].map(
        (el) => el.closest('tr').dataset.enemy,
      ),
    );
    $('thead tr').innerHTML = enemyHeaders();
    const r = calculate(state),
      stats = r.stats;
    $('#equipment-settings .character-outfit-effect').textContent = combatOutfitEffectsNote(
      r.player.equipment,
      language,
    );
    const { heals, healing } = r.food;
    $('#combat-food-healing').textContent =
      language === 'zh'
        ? `基础恢复 ${heals} 点生命值 · 实际恢复 ${healing} 点生命值`
        : `Base healing ${heals} HP · Actual healing ${healing} HP`;
    const card = (value, digits) => formatCardNumber(value, language, digits);
    const dropBonus = configuredCombatDropBonus(r.player, r.state.manual.worldRarity);
    const cards = [
      ['maxhit', card(stats.hit, 0)],
      ['minhit', card(stats.minHit, 0)],
      ['accuracy', card(stats.accuracy, 0)],
      ['evasion', card(stats.evasion, 0)],
      ['hp', card(stats.hp, 0)],
      ['str', card(stats.strength, 0)],
      ['speed', `${card(stats.seconds)} <small>${t('second')}</small>`],
      ['dropBonus', formatPercent(dropBonus, language, { signed: true })],
      ['moveSpeed', formatPercent(stats.moveSpeed, language)],
    ];
    $('#style-badge').textContent = t(stats.style);
    $('#stats').innerHTML = cards
      .map(
        ([k, v]) =>
          `<div class="stat ${k === 'maxhit' ? 'primary' : ''}"><span>${t(k)}</span><strong>${v}</strong></div>`,
      )
      .join('');
    $('#issues').innerHTML = r.issues.length
      ? `<div class="issue-box"><strong>${t('warnings')}</strong>${r.issues.map((i) => `<p>${t(i.slot)}: ${i.kind === 'level' ? `${t('levelIssue')} ${t(i.skill)} ${i.level}` : t(i.kind === 'style' ? 'styleIssue' : i.kind === 'twoHanded' ? 'twoHanded' : 'missing')}</p>`).join('')}</div>`
      : '';
    const q = query.trim().toLocaleLowerCase();
    let rows = r.rows.filter((m) => !q || `${m.name} ${dict[m.name] || ''}`.toLocaleLowerCase().includes(q));
    rows = sortEnemies(rows, sort, sortDirection, (m) =>
      sort === 'movingRatio'
        ? hourly.get(m.key)?.elapsedTicks
          ? hourly.get(m.key).extraTicks / hourly.get(m.key).elapsedTicks
          : null
        : simulationSortKeys.has(sort)
          ? valuedResult(hourly.get(m.key))?.[sort]
          : m[sort],
    );
    $('#rows').innerHTML = rows.length
      ? rows
          .map(
            (m) =>
              `<tr data-enemy="${esc(m.key)}"><td class="column-highlight">${levelCell(m, openLevels.has(m.key))}</td>${combatResultCells(m)}</tr>`,
          )
          .join('')
      : `<tr><td colspan="${visibleEnemyColumns().length}" class="empty-results">${t('emptyResults')}</td></tr>`;
  }

  const formatDailyDropQuantity = (n) =>
    formatDropQuantity(rewardAmount(n, 'day', state.manual.simulationHours), language);
  const formatRate = (n, metric = 'count') => {
    if (n === null) return language === 'zh' ? '未完整定价' : 'Incomplete pricing';
    const value = rewardAmount(n, 'day', state.manual.simulationHours);
    if (['xp', 'coins'].includes(metric)) {
      const compact = compactNumber(value);
      if (compact !== null) return compact;
    }
    const digits = ['xp', 'coins', 'attempts'].includes(metric) ? 0 : 1;
    return value.toLocaleString(language === 'zh' ? 'zh-CN' : 'en', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  };
  function lootDetails(items, drop = false) {
    return Object.entries(items)
      .sort((a, b) => b[1] - a[1])
      .map(([id, qty]) => {
        const tier = game.itemTier(Number(id)),
          base = game.item(game.baseItemId(Number(id)));
        const p = pageValuation('combat', getSnapshot())(id, drop ? 'drops' : 'consumables');
        const note = game.isPet(Number(id))
          ? ''
          : ' ' +
            (p.fallback
              ? '<span title="' +
                (language === 'zh'
                  ? '部分物品缺价，按 0 估值'
                  : 'Some items are missing prices and valued at zero') +
                '">⚠</span> '
              : '') +
            formatUnitPrice(p.price, language);
        return (
          '<div class="loot-line"><span>' +
          esc(name(base.name)) +
          (tier ? ' · ' + t('rarity')[tier] : '') +
          note +
          '</span><span>' +
          (drop ? formatDailyDropQuantity(qty) : formatRate(qty)) +
          '</span></div>'
        );
      })
      .join('');
  }

  function depotCell(monster) {
    const result = hourly.get(monster.key);
    if (!result) return simulationError ? '!' : '…';
    if (result.homeBank === null) return '—';
    if (game.world.siteById.get(result.homeBank)?.look === 'depths-chest')
      return language === 'zh' ? '地牢储物箱' : 'Dungeon storage chest';
    return (language === 'zh' ? '仓库 ' : 'Depot ') + result.homeBank;
  }
  function levelCell(monster, open = false) {
    const fields = [
      ['health', monster.hp],
      ['damage', monster.max],
      ['chance', (monster.chance * 100).toFixed(2) + '%'],
      ['enemyDamage', monster.enemyMax ?? '—'],
      ['enemyChance', monster.enemyChance === null ? '—' : (monster.enemyChance * 100).toFixed(2) + '%'],
    ];
    return `<details id="enemy-level-${esc(monster.key)}" class="reward-detail level-detail"${open ? ' open' : ''}><summary><span class="enemy-name"><span><strong>${esc(name(monster.name))}</strong><small>${esc(t('level'))} ${monster.level}</small></span></span></summary><div>${fields.map(([label, value]) => `<div class="loot-line"><span>${esc(t(label))}</span><span>${esc(value)}</span></div>`).join('')}</div></details>`;
  }
  function valuedResult(result) {
    try {
      const snapshot = getSnapshot(),
        price = pageValuation('combat', snapshot);
      return valueCombatRewards(result, snapshot, {
        rewards: (id) => price(id, 'drops'),
        consumables: (id) => price(id, 'consumables'),
      });
    } catch (error) {
      return result
        ? {
            ...result,
            normalValue: null,
            rareValue: null,
            extraValue: null,
            totalIncome: null,
            profit: null,
            foodCost: null,
            potionCost: null,
            consumableCost: null,
            valuationError: error.message,
          }
        : result;
    }
  }
  function priceWarning(missing) {
    return missing?.length
      ? '<span title="' +
          (language === 'zh'
            ? '部分物品缺价，按 0 估值'
            : 'Some items are missing prices and valued at zero') +
          '" aria-label="' +
          (language === 'zh' ? '缺价' : 'Unset price') +
          '">⚠</span> '
      : '';
  }
  function canCalculateCombatUpgrade(result) {
    return (
      !!result &&
      !result.deaths &&
      !result.endedEarly &&
      result.elapsedTicks === result.durationTicks &&
      !result.valuationError
    );
  }
  function combatResultCells(monster) {
    const result = valuedResult(hourly.get(monster.key));
    return (
      hourlyCells(monster, result) +
      workUpgradeCell(
        monster.key,
        (zh, en) => (language === 'zh' ? zh : en),
        canCalculateCombatUpgrade(result),
      )
    );
  }
  function openCombatUpgrade(event) {
    const button = event.target.closest('[data-work-upgrade]:enabled');
    if (!button) return;
    const key = button.dataset.workUpgrade;
    const result = valuedResult(hourly.get(key));
    if (!canCalculateCombatUpgrade(result)) return;
    const materials = { ...result.foodItems };
    for (const [id, quantity] of Object.entries(result.potionItems))
      materials[id] = (materials[id] ?? 0) + quantity;
    openWorkUpgrade(button, {
      page: 'combat',
      language,
      name: button.closest('tr').querySelector('.enemy-name strong').textContent,
      skillOptions: skills.map((skill) => ({
        label: t(skill),
        level: state.levels[skill],
        xp: state.upgradeXp[skill],
        gain: result.bySkill[skill] ?? 0,
      })),
      selectedSkill: skills.indexOf(state.style),
      result: {
        completed: result.kills,
        elapsedTicks: result.durationTicks,
        cost: result.consumableCost,
        profit: result.profit,
      },
      materials,
      missingPrices: result.profitMissingPrices.length > 0,
      itemLabel: (id) => `${name(game.item(game.baseItemId(id)).name)} · ${t('rarity')[game.itemTier(id)]}`,
    });
  }
  function hourlyCells(monster, r = valuedResult(hourly.get(monster.key))) {
    if (!r) {
      const placeholder = simulationError ? '!' : '…';
      return visibleEnemyColumns()
        .slice(1, -1)
        .map(([, key]) => {
          const highlighted = ['xp', 'totalIncome', 'profit'].includes(key) ? ' column-highlight' : '';
          const body =
            key === 'movingRatio'
              ? '<details class="reward-detail"><summary>' +
                placeholder +
                '</summary><div>' +
                esc(t('depot') + ': ' + depotCell(monster)) +
                '</div></details>'
              : placeholder;
          return '<td class="hourly-muted' + highlighted + '">' + body + '</td>';
        })
        .join('');
    }
    const detail = (value, body, metric = 'count', missing = []) =>
      '<details class="reward-detail"><summary>' +
      priceWarning(missing) +
      formatRate(value, metric) +
      '</summary><div>' +
      body +
      '</div></details>';
    const runNote =
      timingDetails(r, language, language === 'zh' ? '战斗耗时' : 'Combat time') +
      '<br>' +
      esc(t('depot') + ': ' + depotCell(monster)) +
      '<br>' +
      esc((language === 'zh' ? '补给次数：' : 'Restocks: ') + r.restocks);

    const xp = Object.entries(r.bySkill)
      .map(([skill, value]) => t(skill) + ': ' + formatRate(value, 'xp'))
      .join('<br>');
    const stopNote = r.valuationError
      ? language === 'zh'
        ? '价格估值溢出，无法可靠计算'
        : 'Price valuation overflow; cannot calculate reliably'
      : r.deaths
        ? language === 'zh'
          ? '阵亡，已停止'
          : 'Died; stopped'
        : r.endedEarly
          ? language === 'zh'
            ? '路线提前结束'
            : 'Route ended early'
          : '';
    return [
      '<td class="column-highlight">' + detail(r.xp, xp || '0', 'xp') + '</td>',
      '<td class="column-highlight">' +
        priceWarning(r.missingPrices) +
        formatRate(r.totalIncome, 'coins') +
        '</td>',
      '<td class="column-highlight">' +
        priceWarning(r.profitMissingPrices) +
        formatRate(r.profit, 'coins') +
        '</td>',
      '<td><details class="reward-detail"><summary>' +
        (r.elapsedTicks ? formatOneDecimal((r.extraTicks / r.elapsedTicks) * 100, language) + '%' : '—') +
        '</summary><div>' +
        runNote +
        '</div></details>' +
        (stopNote ? '<small class="death-note">' + stopNote + '</small>' : '') +
        '</td>',
      '<td>' +
        detail(
          r.kills,
          (language === 'zh' ? '攻击次数/天：' : 'Attack attempts/day: ') + formatRate(r.attacks, 'attempts'),
          'attempts',
        ) +
        '</td>',
      '<td>' + formatRate(r.coins, 'coins') + '</td>',
      '<td>' +
        detail(r.normalValue, lootDetails(r.normalItems, true) || '0', 'coins', r.normalMissingPrices) +
        '</td>',
      '<td>' +
        detail(r.rareValue, lootDetails(r.rareItems, true) || '0', 'coins', r.rareMissingPrices) +
        '</td>',
      '<td>' +
        detail(r.extraValue, lootDetails(r.extraItems ?? {}, true) || '0', 'coins', r.extraMissingPrices) +
        '</td>',
      '<td>' +
        detail(
          r.consumableCost,
          (language === 'zh' ? '食物成本：' : 'Food cost: ') +
            priceWarning(r.foodMissingPrices) +
            formatRate(r.foodCost, 'coins') +
            '<br>' +
            (lootDetails(r.foodItems ?? {}) || '0.0') +
            '<br>' +
            (language === 'zh' ? '药剂成本：' : 'Potion cost: ') +
            priceWarning(r.potionMissingPrices) +
            formatRate(r.potionCost, 'coins') +
            '<br>' +
            (lootDetails(r.potionItems ?? {}) || '0.0'),
          'coins',
          r.consumableMissingPrices,
        ) +
        '</td>',
    ].join('');
  }

  return { enemyHeaders, renderResults, openCombatUpgrade };
}
