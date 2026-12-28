import { normalizeAlchemy, importAlchemy, calculateAlchemy, valueAlchemy, products } from './model.js';
import { defaults, tiers, filters, resultView, selectRows } from './results.js';
import { character } from './character.js';
import { pageHeading } from '../../components/page-heading.js';
import { bindCharacterItem } from '../../components/character-build.js';
import { updateCharacterBonusNote } from '../../components/character-bonus-fields.js';
import { createDetailsState, rememberTableView } from '../../components/details-state.js';
import { getSnapshot, subscribe } from '../../shared/prices/price-service.js';
import { pageValuation, resultSettings, bindResultSettings } from '../../shared/prices/page-prices.js';
import {
  registerCharacterUpdates,
  renderCharacterImportStatus,
  characterStorageFailureText,
} from '../../shared/character/import-controls.js';
import { workCharacterImportWarnings } from '../../shared/character/character-import-copy.js';
import { translatedItemName } from '../../core/i18n.js';
import { priceCategories } from '../../shared/prices/item-prices.js';

const storageKey = 'dvi-alchemy-v1',
  details = createDetailsState('#alchemy-character-panel'),
  expanded = new Set();
const find = (id) => document.getElementById('alchemy-' + id);
let state = normalizeAlchemy(),
  filter = defaults(),
  blocked = false,
  saveOK = true,
  busy = false,
  status = null,
  lang = 'zh',
  page = 1,
  sort = null,
  direction = -1,
  stats,
  rows,
  view;
const t = (zh, en) => (lang === 'zh' ? zh : en);
try {
  const raw = localStorage.getItem(storageKey);
  if (raw !== null) {
    const saved = JSON.parse(raw),
      f = saved.filter;
    if (
      !saved.state.levels ||
      !saved.state.gear ||
      !Array.isArray(f.products) ||
      !Array.isArray(f.tiers) ||
      !f.products.every((v) => products.includes(v)) ||
      !f.tiers.every((v) => tiers.includes(v)) ||
      typeof f.query !== 'string' ||
      typeof f.available !== 'boolean' ||
      typeof f.profitable !== 'boolean' ||
      ![50, 100, 200].includes(f.size) ||
      !(f.category === '' || priceCategories.some((c) => c.key === f.category))
    )
      throw Error('savedInvalid');
    state = normalizeAlchemy(saved.state);
    filter = f;
  }
} catch {
  blocked = true;
}
function showStatus() {
  if (!find('import-status')) return;
  renderCharacterImportStatus(find('import-status'), lang, status, busy, {
    warnings: workCharacterImportWarnings(lang, status?.warnings, { rarity: false }),
  });
  find('import').disabled = busy || blocked;
  find('save').textContent = blocked
    ? t('存档异常，清空配置后可重新保存。', 'Invalid save. Reset settings to save again.')
    : saveOK
      ? ''
      : characterStorageFailureText(lang);
}
function save() {
  if (!blocked) {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ state, filter }));
      saveOK = true;
    } catch {
      saveOK = false;
    }
  }
  showStatus();
  return saveOK && !blocked;
}
function table() {
  const { selected, key } = selectRows(rows, filter, sort, direction, lang);
  const pages = Math.max(1, Math.ceil(selected.length / filter.size));
  page = Math.min(page, pages);
  const restore = rememberTableView('.alchemy-table');
  const focused = document.activeElement?.dataset.sort;
  find('head').innerHTML = view.headers(key, direction);
  find('rows').innerHTML =
    selected
      .slice((page - 1) * filter.size, page * filter.size)
      .map((r) => view.row(r, expanded, stats.progress))
      .join('') || `<tr><td colspan="11">${t('没有匹配的溶解方案', 'No matching items')}</td></tr>`;
  find('total').textContent = t('共 ' + selected.length + ' 项', selected.length + ' results');
  find('page').textContent = page + ' / ' + pages;
  find('prev').disabled = page === 1;
  find('next').disabled = page === pages;
  find('head').onclick = (e) => {
    const k = e.target.closest('[data-sort]')?.dataset.sort;
    if (!k) return;
    direction = k === key ? -direction : ['name', 'target', 'level'].includes(k) ? 1 : -1;
    sort = k;
    page = 1;
    table();
  };
  restore();
  if (focused) find('head').querySelector(`[data-sort="${focused}"]`)?.focus({ preventScroll: true });
}
function prices() {
  if (!find('rows')) return;
  rows = valueAlchemy(stats.rows, pageValuation('alchemy', getSnapshot()));
  table();
}
subscribe(() => {
  if (!find('section')?.hidden) prices();
});
function calculate() {
  stats = calculateAlchemy(state);
  for (const r of stats.rows) {
    r.name = translatedItemName(r.id, lang);
    r.target = translatedItemName(r.output, lang);
  }
  find('stats').innerHTML = [
    [t('每刻进度', 'Progress/tick'), stats.progress],
    [t('背包容量', 'Pack slots'), stats.capacity],
    [t('移动速度', 'Movement speed'), view.fmt(stats.stride / 10) + '%'],
    [t('经验加成', 'XP bonus'), view.fmt((stats.multiplier - 1) * 100) + '%'],
  ]
    .map(([k, v]) => `<div class="stat"><span>${k}</span><strong>${v}</strong></div>`)
    .join('');
  prices();
}
function build() {
  details.rememberDetails();
  find('build').innerHTML = character(state, lang);
  details.restoreDetails();
  showStatus();
  find('import').onclick = () => updater.read();
  find('reset').onclick = () => {
    updater.reset();
    status = null;
    state = normalizeAlchemy();
    blocked = false;
    save();
    build();
    calculate();
  };
  for (const el of find('build').querySelectorAll('[data-alchemy-field]')) {
    const key = el.dataset.alchemyField,
      parts = key.split('.'),
      last = parts.pop();
    const commit = (item) => {
      if (el.type === 'number' && (!el.value || !el.checkValidity())) {
        el.setAttribute('aria-invalid', 'true');
        el.reportValidity();
        return;
      }
      el.removeAttribute('aria-invalid');
      const target = parts.reduce((obj, k) => obj[k], state);
      if (item) Object.assign(target, item);
      else target[last] = el.type === 'checkbox' ? el.checked : Number(el.value);
      state = normalizeAlchemy(state);
      save();
      if (['gear', 'brews'].includes(parts[0])) {
        build();
        find('build').querySelector(`[data-alchemy-field="${key}"]`)?.focus({ preventScroll: true });
      } else updateCharacterBonusNote(el, 'alchemy', key, Number(el.value), lang);
      calculate();
    };
    if (el.dataset.items) bindCharacterItem(el, lang, commit);
    else el.onchange = () => commit();
  }
}
const updater = registerCharacterUpdates('alchemy', {
  busy: () => busy || blocked,
  revision: () => JSON.stringify(state),
  onBusy: (value) => {
    busy = value;
    showStatus();
  },
  apply: (snapshot) => {
    const { state: next, ...info } = importAlchemy(state, snapshot);
    state = next;
    status = info;
    const saved = save();
    if (find('build')) {
      build();
      calculate();
    }
    return saved;
  },
  onError: (error) => {
    status = { error: error.message };
    showStatus();
  },
});
function bindFilters() {
  const root = find('filters');
  root.innerHTML = filters(filter, lang);
  const update = () => {
    page = 1;
    save();
    table();
  };
  root.oninput = ({ target }) => {
    const key = target.dataset.filter;
    if (!key) return;
    if (key === 'products' || key === 'tiers')
      filter[key] = Array.from(root.querySelectorAll(`[data-filter="${key}"]:checked`), (el) =>
        key === 'tiers' ? Number(el.value) : el.value,
      );
    else filter[key] = target.type === 'checkbox' ? target.checked : target.value;
    update();
  };
  root.onclick = ({ target }) => {
    const key = target.dataset.all || target.dataset.clear;
    if (!key) return;
    filter[key] = target.dataset.all ? [...(key === 'tiers' ? tiers : products)] : [];
    for (const el of root.querySelectorAll(`[data-filter="${key}"]`))
      el.checked = Boolean(target.dataset.all);
    update();
  };
}
export function renderAlchemy(language) {
  lang = language;
  view = resultView(lang);
  const host = find('content');
  if (!host.firstElementChild) host.innerHTML = '<div class="results"><div id="alchemy-main"></div></div>';
  details.rememberDetails();
  find('main').innerHTML =
    `${pageHeading('alchemy', lang)}<div class="stats gather-stats" id="alchemy-stats"></div><div id="alchemy-build"></div>
 <section class="panel enemies"><div class="enemies-heading simulation-heading result-panel-heading"><h2>${t('溶解效率', 'Dissolving rates')}</h2><span id="alchemy-total" role="status"></span>${resultSettings('alchemy', lang)}</div>
 <div id="alchemy-filters"></div>
 <p class="table-note">${t('按当前等级与增益估算长期效率，含主城仓库往返。每行独立计算，纯净精华为期望值。缺价时相关收益显示为 —。', 'Long-run rates at fixed level and bonuses, including depot trips. Each row is independent. Clean essence is an expectation. Missing prices show as —.')}</p>
 <div class="alchemy-options alchemy-pages"><label>${t('每页', 'Rows')} <select id="alchemy-size">${[50, 100, 200].map((n) => `<option ${filter.size === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label><button id="alchemy-prev" class="secondary">${t('上一页', 'Previous')}</button><span id="alchemy-page"></span><button id="alchemy-next" class="secondary">${t('下一页', 'Next')}</button></div>
 <div class="table-scroll"><table class="alchemy-table"><thead><tr id="alchemy-head"></tr></thead><tbody id="alchemy-rows"></tbody></table></div>
</section>`;
  build();
  bindFilters();
  bindResultSettings('alchemy', null, prices);
  find('prev').onclick = () => {
    page--;
    table();
  };
  find('next').onclick = () => {
    page++;
    table();
  };
  find('size').onchange = (e) => {
    filter.size = Number(e.target.value);
    page = 1;
    save();
    table();
  };
  find('rows').onclick = (e) => {
    const key = e.target.closest('[data-expand]')?.dataset.expand;
    if (key) {
      if (expanded.has(key)) expanded.delete(key);
      else expanded.add(key);
      table();
    }
  };
  calculate();
}
