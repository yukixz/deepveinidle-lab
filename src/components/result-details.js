import { escapeHtml } from '../utils/html.js';
import { itemTier, isPet } from '../upstream.js';
import { formatUnitPrice } from '../utils/number-format.js';

/** Summary, body and line contents are rendered HTML. IDs are plain text. */
export function detail(id, summary, body, open = false) {
  return `<details class="reward-detail" id="${escapeHtml(id)}"${open ? ' open' : ''}><summary>${summary}</summary><div>${body}</div></details>`;
}

export function detailLine(label, value) {
  return `<div class="loot-line"><span>${label}</span><span>${value}</span></div>`;
}

export function detailBreakdown(body) {
  return body ? `<div class="detail-breakdown">${body}</div>` : '';
}

export function detailGroup(label, value, body) {
  return detailLine(label, value) + detailBreakdown(body);
}

/** Label and warning are HTML, numbers have already been formatted for the column period. */
export function itemLine(id, label, price, quantity, amount, warning = '') {
  const name = `<span class="item-rarity" data-rarity="${itemTier(id)}">${label}</span>`;
  const count = `<span class="item-quantity">${quantity}</span>`;
  const formula = price ? `× ${count} = <span class="item-amount">${amount}</span>` : count;
  return `<div class="result-item loot-line"><span>${warning}${name}${price ? ` <span class="item-price">${price}</span>` : ''}</span><span>${formula}</span></div>`;
}

export function dailyItemLine(id, label, valuation, count, quantity, language, warn) {
  if (isPet(id)) return itemLine(id, escapeHtml(label), '', quantity);
  const { price, fallback } = valuation;
  return itemLine(
    id,
    escapeHtml(label),
    formatUnitPrice(price, language),
    quantity,
    formatUnitPrice(count * price, language),
    fallback ? warn([id]) : '',
  );
}
