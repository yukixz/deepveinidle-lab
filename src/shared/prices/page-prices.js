import { isPet } from '../../upstream.js';
import { isMonsterValuable, missingPriceValuation, validPrice } from './item-prices.js';

const groups = {
  combat: {
    drops: ['掉落', 'Drops'],
    consumables: ['消耗品', 'Consumables'],
    monsterRare: ['怪物的稀有掉落', 'Monster rare drops'],
  },
  gather: { products: ['产物', 'Products'], consumables: ['消耗品', 'Consumables'] },
  alchemy: { products: ['产物', 'Products'], materials: ['材料', 'Materials'] },
  craft: {
    products: ['产物', 'Products'],
    materials: ['材料', 'Materials'],
    consumables: ['消耗品', 'Consumables'],
  },
  dungeon: {
    drops: ['掉落', 'Drops'],
    consumables: ['消耗品', 'Consumables'],
    keys: ['开箱钥匙', 'Chest keys'],
  },
  enhance: { materials: ['材料与底装', 'Materials and base item'] },
  'boss-feed': { materials: ['材料', 'Materials'], consumables: ['消耗品', 'Consumables'] },
};
const sourceLabels = {
  avg7d: ['成交价（7天）', '7-day average'],
  sellPrice: ['卖单', 'Ask'],
  buyPrice: ['买单', 'Bid'],
  vendorPrice: ['商人价', 'Vendor price'],
  none: ['无价值', 'No value'],
};
const missingPricePages = new Set(['combat', 'gather', 'craft', 'dungeon', 'boss-feed']);
const missingLabels = {
  warn: ['提示', 'Warn'],
  vendorPrice: sourceLabels.vendorPrice,
  none: sourceLabels.none,
};
const defaultOverrides = { monsterRare: 'vendorPrice', missing: 'warn' };
const settings = new Map();
const storageKey = (page) => 'dvi-page-prices-' + page;
const optionLabels = (key) => (key === 'missing' ? missingLabels : sourceLabels);
const defaultPriceSource = (page, key) =>
  page === 'enhance' && key === 'materials' ? 'sellPrice' : (defaultOverrides[key] ?? 'avg7d');

export function pagePriceSettings(page) {
  if (settings.has(page)) return settings.get(page);
  let saved,
    error = false;
  try {
    saved = JSON.parse(localStorage.getItem(storageKey(page)));
  } catch {
    error = true;
  }
  const keys = Object.keys(groups[page]);
  if (missingPricePages.has(page)) keys.push('missing');
  const values = Object.fromEntries(
    keys.map((key) => [
      key,
      Object.hasOwn(optionLabels(key), saved?.[key]) ? saved[key] : defaultPriceSource(page, key),
    ]),
  );
  const result = { values, error };
  settings.set(page, result);
  return result;
}

export function selectedUnitPrice(snapshot, id, source) {
  if (source === 'none' || isPet(id)) return 0;
  const item = snapshot.getItem(id);
  if (item.configured.locked && validPrice(item.price)) return item.price;
  return item[source] ?? null;
}

function sourceFor(page, values, id, group) {
  if (page !== 'combat' || group !== 'drops') return values[group];
  return values[isMonsterValuable(id) ? 'monsterRare' : 'drops'];
}

export function pageIncomeUnitPrice(page, snapshot, id) {
  const { values } = pagePriceSettings(page);
  return selectedUnitPrice(
    snapshot,
    id,
    sourceFor(page, values, id, page === 'combat' ? 'drops' : 'products'),
  );
}

export function pageValuation(page, snapshot, values = pagePriceSettings(page).values) {
  return (id, group) => {
    id = Number(id);
    const price = selectedUnitPrice(snapshot, id, sourceFor(page, values, id, group));
    if (price !== null) return { price, fallback: false };
    return missingPriceValuation(values.missing, () => snapshot.getItem(id).vendorPrice);
  };
}

const storageWarning = (language) =>
  language === 'zh' ? '无法读取或保存物品价格设置。' : 'Could not read or save item price settings.';

let activeSetting = null;
let headingObserver;
const labels = { simulation: ['模拟配置', 'Simulation settings'], prices: ['物品价格', 'Item prices'] };
const localize = (language, strings) => strings[language === 'zh' ? 0 : 1];
const settingId = (page, kind) => `${page}-${kind}-panel`;
const settingToggleId = (page, kind) => `${page}-${kind}-title`;
const resetButton = (page, kind, language) =>
  `<button id="${page}-${kind}-defaults" type="button" class="text-button">${localize(language, ['重置设置', 'Reset settings'])}</button>`;
const quotesButton = (language) =>
  `<button type="button" class="secondary" data-open-global-prices aria-haspopup="dialog" aria-controls="item-prices-dialog">${localize(language, ['全局行情与锁定', 'Global quotes & locks'])}</button>`;

function priceFields(page, language) {
  const { values, error } = pagePriceSettings(page);
  const fields = missingPricePages.has(page)
    ? { ...groups[page], missing: ['缺价时', 'When price is missing'] }
    : groups[page];
  return `${Object.entries(fields)
    .map(
      ([key, label]) =>
        `<label class="potion"><span>${localize(language, label)}</span><select data-page-price="${key}" aria-label="${localize(language, label)}">${Object.entries(
          optionLabels(key),
        )
          .map(
            ([value, name]) =>
              `<option value="${value}" ${values[key] === value ? 'selected' : ''}>${localize(language, name)}</option>`,
          )
          .join('')}</select></label>`,
    )
    .join('')}
 <p class="save-note" role="status" data-page-price-status ${error ? '' : 'hidden'}>${storageWarning(language)}</p>`;
}

export function resultSettings(page, language, content, rerunId) {
  const kinds = content === undefined ? ['prices'] : Object.keys(labels);
  const rerun = rerunId
    ? `<button type="button" id="${rerunId}" class="secondary">${localize(language, ['重新模拟', 'Rerun simulation'])}</button>`
    : '';
  return `<div class="result-settings-buttons">${rerun}${kinds
    .map((kind) => {
      const id = settingId(page, kind),
        button = settingToggleId(page, kind),
        open = activeSetting?.id === id;
      const prices = kind === 'prices';
      return `<button type="button" id="${button}" class="secondary" aria-controls="${id}" aria-expanded="${open}">${localize(language, labels[kind])}</button>
  <section id="${id}" class="panel result-settings-panel${prices ? ' simulation-prices' : ''}" aria-labelledby="${button}" ${prices ? `data-page-prices="${page}"` : ''} ${open ? '' : 'hidden'}>
   <div class="settings-actions">${prices ? quotesButton(language) : ''}${resetButton(page, kind, language)}
    <button type="button" class="text-button result-settings-close" aria-label="${localize(language, ['关闭设置', 'Close settings'])}">×</button>
   </div>${prices ? priceFields(page, language) : content}
  </section>`;
    })
    .join('')}</div>`;
}

function positionResultSettings() {
  if (!activeSetting) return;
  const { id, button } = activeSetting;
  const panel = document.getElementById(id),
    trigger = document.getElementById(button);
  const heading = trigger.closest('.result-panel-heading');
  const bounds = heading.getBoundingClientRect(),
    anchor = trigger.getBoundingClientRect();
  if (!bounds.width) return;
  const scroller = heading.closest('[data-scroll-column]');
  const viewportBottom = Math.min(
    window.innerHeight,
    scroller?.getBoundingClientRect().bottom ?? window.innerHeight,
  );
  const edge = 8;
  const anchorInset = bounds.right - anchor.right;
  panel.style.insetInlineEnd =
    Math.max(0, Math.min(anchorInset, bounds.width - panel.offsetWidth - edge)) + 'px';
  panel.style.setProperty('--settings-height', Math.max(84, viewportBottom - anchor.bottom - 14) + 'px');
  panel.style.insetBlockStart = anchor.bottom - bounds.top + 6 + 'px';
}

export function closeResultSettings(restoreFocus = false) {
  if (!activeSetting) return;
  const { id, button } = activeSetting;
  activeSetting = null;
  headingObserver.disconnect();
  const trigger = document.getElementById(button);
  document.getElementById(id).hidden = true;
  trigger.setAttribute('aria-expanded', 'false');
  if (restoreFocus) trigger.focus({ preventScroll: true });
}

export function bindResultSettings(page, onSimulationReset, onPriceChange) {
  if (!headingObserver) {
    headingObserver = new ResizeObserver(positionResultSettings);
    document.addEventListener('scroll', positionResultSettings, { capture: true, passive: true });
    window.addEventListener('resize', positionResultSettings);
    document.addEventListener('pointerdown', (event) => {
      if (
        !activeSetting ||
        event.target.closest('.result-settings-panel,.result-settings-buttons > [aria-controls],dialog[open]')
      )
        return;
      closeResultSettings();
    });
    document.addEventListener('keydown', (event) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        !activeSetting ||
        document.querySelector('dialog[open]')
      )
        return;
      event.preventDefault();
      closeResultSettings(true);
    });
  }
  const kinds = onSimulationReset ? Object.keys(labels) : ['prices'];
  for (const kind of kinds) {
    const id = settingId(page, kind),
      button = settingToggleId(page, kind);
    const panel = document.getElementById(id),
      trigger = document.getElementById(button);
    const observeHeading = () => headingObserver.observe(trigger.closest('.result-panel-heading'));
    if (activeSetting?.id === id) {
      headingObserver.disconnect();
      positionResultSettings();
      observeHeading();
    }
    panel.querySelector('.result-settings-close').onclick = () => closeResultSettings(true);
    trigger.onclick = () => {
      const alreadyOpen = activeSetting?.id === id;
      closeResultSettings();
      if (alreadyOpen) return;
      activeSetting = { id, button };
      panel.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      if (
        window.innerHeight - trigger.getBoundingClientRect().bottom <
        Math.min(290, window.innerHeight / 2)
      ) {
        trigger.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
      positionResultSettings();
      observeHeading();
    };
  }
  const resetPrices = bindPagePrices(page, onPriceChange);
  if (onSimulationReset) {
    const resetId = page + '-simulation-defaults';
    document.getElementById(resetId).onclick = () => {
      onSimulationReset();
      document.getElementById(resetId).focus({ preventScroll: true });
    };
  }
  return resetPrices;
}

export function bindPagePrices(page, onChange) {
  const root = document.querySelector(`[data-page-prices="${page}"]`);
  const record = pagePriceSettings(page);
  const save = () => {
    try {
      localStorage.setItem(storageKey(page), JSON.stringify(record.values));
      record.error = false;
    } catch {
      record.error = true;
    }
    root.querySelector('[data-page-price-status]').hidden = !record.error;
  };
  root.onchange = (event) => {
    const key = event.target.dataset.pagePrice;
    if (!Object.hasOwn(record.values, key) || !Object.hasOwn(optionLabels(key), event.target.value)) return;
    record.values[key] = event.target.value;
    save();
    onChange();
  };
  const reset = () => {
    for (const input of root.querySelectorAll('[data-page-price]')) {
      const key = input.dataset.pagePrice;
      input.value = record.values[key] = defaultPriceSource(page, key);
    }
    save();
  };
  document.getElementById(page + '-prices-defaults').onclick = () => {
    reset();
    onChange();
  };
  return reset;
}
