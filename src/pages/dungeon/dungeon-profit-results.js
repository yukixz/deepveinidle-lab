import {
  detailLine as line,
  detailBreakdown,
  itemLine as renderItem,
} from '../../components/result-details.js';
import { compareItems } from '../../shared/prices/detail-order.js';
import { escapeCharacterText as esc } from '../../components/character-build.js';
import { formatDropQuantity, formatUnitPrice } from '../../utils/number-format.js';
import { baseItemId, packmasterCoatId } from '../../upstream.js';
import { isDungeonChestEarring } from './dungeon-economics.js';

export function dungeonProfitMarkup(chest, estimate, zoneLabel, language, itemLabel, detail) {
  const text = (zh, en) => (language === 'zh' ? zh : en);
  const money = (value) => (value === null ? '—' : formatUnitPrice(value, language));
  const quantity = (value) => formatDropQuantity(value, language);
  const warning = (label) => `<span title="${label}" aria-label="${label}">⚠</span> `;
  const missing = text('缺价，金额仅含已定价项目', 'Missing prices. Amounts include priced items only.');
  const incomplete = text('利润估值不完整', 'Incomplete profit estimate');
  const priced = (value, hasMissing) => (hasMissing ? warning(missing) : '') + money(value);
  const itemLine = ({ id, quantity: count, price, amount }) =>
    renderItem(
      id,
      itemLabel(id),
      money(price),
      quantity(count),
      money(amount),
      amount === null ? warning(missing) : '',
    );
  const heading = text('全队收益', 'Team earnings');
  const columns = [
    text('角色', 'Character'),
    text('收入/天', 'Income/day'),
    text('利润/天', 'Profit/day'),
    text('利润/宝箱', 'Profit/chest'),
    text('宝箱/天', 'Chests/day'),
    text('通层遗物/天', 'Clear relics/day'),
    text('入场费/天', 'Entry fees/day'),
    text('物资成本/天', 'Supply cost/day'),
  ];
  const chestRewards = text('开箱产出', 'Chest rewards'),
    pityReward = text('心脏保底', 'Guaranteed quarter heart');
  const other = [],
    earrings = [],
    coats = [];
  for (const item of chest.items.toSorted((a, b) => compareItems(a.id, b.id))) {
    const group = isDungeonChestEarring(item.id)
      ? earrings
      : baseItemId(item.id) === packmasterCoatId
        ? coats
        : other;
    group.push(item);
  }
  const equipmentGroup = (key, label, drops) => {
    if (!drops.length) return '';
    const subtotal = drops.reduce((sum, item) => sum + (item.amount ?? 0), 0);
    return detail(
      `dungeon-income-${key}`,
      line(
        label,
        priced(
          subtotal,
          drops.some((item) => item.amount === null),
        ),
      ),
      detailBreakdown(drops.map(itemLine).join('')),
    );
  };
  const missingPity = chest.heartPity.amount === null;
  const keyMissing = chest.key.amount === null;
  const chestWarning = chest.dropsMissing || missingPity || keyMissing ? warning(incomplete) : '';
  const profitPerChest = detail(
    'dungeon-chest-profit',
    chestWarning + money(chest.profit),
    `<div class="dungeon-income-details">
  ${line(chestRewards, priced(chest.dropIncome, chest.dropsMissing))}
  <div class="detail-breakdown">
   ${line(text('开箱金币', 'Chest coins'), money(chest.coins))}
   ${other.map(itemLine).join('')}
   ${equipmentGroup('earrings', text('耳环', 'Earrings'), earrings)}
   ${equipmentGroup('coats', text('外套', 'Coats'), coats)}
  </div>
  ${line(pityReward, priced(chest.heartPity.amount, missingPity))}
  <div class="detail-breakdown">${itemLine(chest.heartPity)}</div>
  ${line(text('开箱成本', 'Opening cost'), priced(chest.key.amount, keyMissing))}
  <div class="detail-breakdown">${itemLine(chest.key)}</div>
 </div>`,
  );
  let dailyTotals = '<td class="dungeon-daily-amount">—</td><td class="dungeon-daily-amount">—</td>';
  let dailyDetails = '<td>—</td>'.repeat(columns.length - 4);
  if (estimate) {
    const { entryFee, supplies, relics, chests, income, profit, costMissing, incomeMissing, supplyMissing } =
      estimate;
    dailyTotals = `<td class="dungeon-daily-amount">${priced(income, incomeMissing)}</td>
   <td class="dungeon-daily-amount">${costMissing || incomeMissing ? warning(incomplete) : ''}${money(profit)}</td>`;
    dailyDetails = `<td>${quantity(chests)}</td><td>${quantity(relics.quantity)}</td>
   <td>${money(entryFee)}</td><td>${priced(supplies, supplyMissing)}</td>`;
  }
  return `<h3 id="dungeon-profit-table-title">${heading} · ${esc(zoneLabel)}</h3>
  <div class="table-scroll" id="dungeon-daily-scroll" tabindex="0" role="region" aria-labelledby="dungeon-profit-table-title">
  <table class="dungeon-profit-table" aria-labelledby="dungeon-profit-table-title">
   <thead><tr>${columns.map((label, index) => `<th scope="col"${index === 1 || index === 2 ? ' class="dungeon-daily-amount"' : ''}>${label}</th>`).join('')}</tr></thead>
   <tbody>
   <tr><th scope="row">${text('全队', 'Team')}</th>${dailyTotals}<td>${profitPerChest}</td>${dailyDetails}</tr>
   ${estimate ? '' : `<tr><td class="empty-results" colspan="${columns.length}">${text('暂无可估算的模拟样本。', 'No simulation samples to estimate yet.')}</td></tr>`}
  </tbody>
  </table></div>
  <p class="table-note">${text(
    '利润/宝箱为单箱产出与保底价值减去一把钥匙的成本。每日开箱产出和心脏保底分别按单箱期望乘以预期宝箱数，假设打开全部宝箱。心脏保底按每 600 箱一份折算。',
    'Profit per chest is the value of chest rewards and the guarantee minus the cost of one key. Daily chest rewards and the quarter-heart guarantee scale with the expected chest count. All chests are assumed opened, with one guaranteed quarter heart per 600 chests.',
  )}</p>`;
}
