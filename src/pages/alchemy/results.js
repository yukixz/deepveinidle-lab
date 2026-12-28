import { gameIcon } from '../../components/game-icon.js';
import { characterRarities } from '../../components/character-build.js';
import { translatedItemName } from '../../core/i18n.js';
import { escapeHtml as esc } from '../../utils/html.js';
import { priceCategories } from '../../shared/prices/item-prices.js';
import { alchemyRules, tickMs } from '../../upstream.js';
import { products } from './model.js';

export const tiers = [0, 1, 2, 3, 4];
export const defaults = () => ({
  products: [...products],
  tiers: [...tiers],
  category: '',
  query: '',
  available: true,
  profitable: false,
  size: 50,
});
const labels = {
  name: ['物品', 'Item'],
  target: ['精华类型', 'Essence'],
  level: ['等级', 'Level'],
  count: ['消耗/h', 'Used/h'],
  essence: ['精华/h', 'Essence/h'],
  clean: ['纯净精华/h', 'Clean/h'],
  xp: ['经验/h', 'XP/h'],
  cost: ['成本/h', 'Cost/h'],
  income: ['收入/h', 'Income/h'],
  profit: ['利润/h', 'Profit/h'],
  margin: ['利润率', 'Return on cost'],
};
const columns = Object.keys(labels);
export function filters(f, lang) {
  const t = (zh, en) => (lang === 'zh' ? zh : en);
  const check = (key, value, label, checked) =>
    `<label class="check"><input type="checkbox" data-filter="${key}" value="${value}" ${checked ? 'checked' : ''}>${label}</label>`;
  const group = (key, title, values, label) =>
    `<div class="alchemy-options" role="group" aria-label="${title}"><strong>${title}</strong>${values.map((v) => check(key, v, label(v), f[key].includes(v))).join('')}<button class="text-button" data-all="${key}">${t('全选', 'All')}</button><button class="text-button" data-clear="${key}">${t('清空', 'Clear')}</button></div>`;
  return (
    group('products', t('精华类型', 'Essence'), products, (p) => {
      const id = alchemyRules.output(p);
      return gameIcon('item-' + id) + esc(translatedItemName(id, lang));
    }) +
    group(
      'tiers',
      t('物品品质', 'Rarity'),
      tiers,
      (i) => `<span class="item-rarity" data-rarity="${i}">${characterRarities(lang)[i]}</span>`,
    ) +
    `<div class="alchemy-options">
 <input type="search" data-filter="query" value="${esc(f.query)}" placeholder="${t('搜索物品', 'Search items')}" aria-label="${t('搜索物品', 'Search items')}">
 <select data-filter="category" aria-label="${t('物品分类', 'Category')}"><option value="">${t('全部分类', 'All categories')}</option>${priceCategories.map((c) => `<option value="${c.key}" ${c.key === f.category ? 'selected' : ''}>${esc(c[lang])}</option>`).join('')}</select>
 ${check('available', '', t('仅可溶解', 'Eligible only'), f.available)}${check('profitable', '', t('仅盈利', 'Profitable only'), f.profitable)}</div>`
  );
}

export function selectRows(rows, f, sort, direction, lang) {
  const q = f.query.trim().toLowerCase();
  const selected = rows.filter(
    (r) =>
      f.products.includes(r.product) &&
      f.tiers.includes(r.tier) &&
      (!f.category || f.category === r.category) &&
      (!f.available || !r.reason) &&
      (!f.profitable || (!r.reason && r.profit > 0)) &&
      (!q || r.name.toLowerCase().includes(q)),
  );
  const key = sort ?? (selected.some((r) => !r.reason && r.profit != null) ? 'profit' : 'xp');
  const collator = new Intl.Collator(lang);
  selected.sort((a, b) => {
    const left = a.reason && columns.indexOf(key) > 2 ? null : a[key],
      right = b.reason && columns.indexOf(key) > 2 ? null : b[key];
    if (left == null || right == null) return Number(left == null) - Number(right == null);
    return direction * (typeof left === 'string' ? collator.compare(left, right) : left - right);
  });
  return { selected, key };
}

export function resultView(lang) {
  const t = (zh, en) => (lang === 'zh' ? zh : en);
  const number = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const fmt = (v) =>
    v == null ? '—' : v !== 0 && Math.abs(v) < 0.01 ? Number(v.toPrecision(3)).toString() : number.format(v);
  const precise = new Intl.NumberFormat(lang, { maximumSignificantDigits: 7 });
  const pct = (v) => precise.format(v * 100) + '%';
  const rarities = characterRarities(lang);
  function details(r, progress) {
    const entries = [
      [t('单件主精华', 'Essence/item'), r.unit],
      [t('单件经验', 'XP/item'), r.unitXp],
      [t('单件纯净期望', 'Clean/item'), r.chance * r.amount],
      [t('每刻进度', 'Progress/tick'), progress],
      [t('单件进度需求', 'Threshold'), r.threshold],
      [t('纯工作消耗/h', 'Working rate/h'), 3600000 / tickMs / r.work],
      [t('每批数量', 'Batch size'), r.stackable ? t('可堆叠', 'Stackable') : r.batch],
      [t('往返及存取', 'Travel & banking'), fmt((r.trip * tickMs) / 1000) + ' s'],
      [t('非工作占比', 'Overhead'), pct(r.overhead / (r.work + r.overhead))],
      [t('纯净概率', 'Clean chance'), pct(r.chance)],
      [t('每次纯净数量', 'Clean per drop'), r.amount],
      [t('宠物概率', 'Pet chance'), pct(r.pet)],
      [t('宠物期望/h', 'Pets/h'), r.count * r.pet],
      [t('材料单价', 'Input price'), r.inputPrice],
      [t('主精华单价', 'Essence price'), r.outputPrice],
      [t('纯净单价', 'Clean price'), r.cleanPrice],
      [t('主精华收入/h', 'Essence revenue/h'), r.outputPrice == null ? null : r.outputPrice * r.essence],
      [t('纯净收入/h', 'Clean revenue/h'), r.cleanPrice == null ? null : r.cleanPrice * r.clean],
    ];
    return `<tr><td colspan="${columns.length}"><div class="alchemy-breakdown">${entries.map(([label, value]) => `<span>${label} <b>${typeof value === 'string' ? value : value == null ? '—' : precise.format(value)}</b></span>`).join('')}</div></td></tr>`;
  }
  function row(r, expanded, progress) {
    const id = r.product + '-' + r.id,
      open = expanded.has(id);
    const item = `${gameIcon('item-' + r.id)}${esc(r.name)} <span class="item-rarity" data-rarity="${r.tier}">${rarities[r.tier]}</span>`;
    const lead = `<tr><td>${r.reason ? item : `<button class="text-button" data-expand="${id}" aria-expanded="${open}">${open ? '▾' : '▸'} ${item}</button>`}</td><td>${gameIcon('item-' + r.output)}${esc(r.target)}</td><td>${r.level}</td>`;
    if (r.reason)
      return (
        lead +
        `<td colspan="8">${r.reason === 'locked' ? t('仓库已锁定', 'Locked in bank') : t('等级不足', 'Level too low')}</td></tr>`
      );
    return (
      lead +
      columns
        .slice(3)
        .map((k) => `<td>${fmt(r[k])}${k === 'margin' && r.margin != null ? '%' : ''}</td>`)
        .join('') +
      '</tr>' +
      (open ? details(r, progress) : '')
    );
  }
  function headers(key, direction) {
    return columns
      .map(
        (k) =>
          `<th aria-sort="${k === key ? (direction === 1 ? 'ascending' : 'descending') : 'none'}"><button class="sort-header" data-sort="${k}">${labels[k][lang === 'zh' ? 0 : 1]} <span class="sort-arrow">${k === key ? (direction === 1 ? '↑' : '↓') : '↕'}</span></button></th>`,
      )
      .join('');
  }
  return { headers, row, fmt };
}
