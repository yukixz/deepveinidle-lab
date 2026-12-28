import { rememberTableView } from './components/details-state.js';
import { bindCharacterItem } from './components/character-build.js';
import { searchImage } from './core/images.js';
import { copy } from './core/copy.js';
import { createCombatSimulation } from './pages/combat/scheduler.js';
import { combatResults } from './pages/combat/results.js';
import { combatCharacter } from './pages/combat/character-panel.js';

import { escapeHtml as esc } from './utils/html.js';
import { startUsageReporting } from './core/usage-statistics.js';
import { pageHeading } from './components/page-heading.js';

import { mobileNavMarkup, mountSidebar, sidebarCollapseButton, sidebarMarkup } from './components/sidebar.js';
import { pages, sectionForPath } from './core/routes.js';
import { renderDungeon, leaveDungeon } from './pages/dungeon/dungeon-controls.js';

import { bindSimulationHours } from './components/simulation-hours-control.js';
import { bindResultSettings, closeResultSettings, resultSettings } from './shared/prices/page-prices.js';

import { updateCharacterBonusNote } from './components/character-bonus-fields.js';
import { mountSupport } from './pages/support/support.js';
import { mountWorkUpgrade } from './components/work-upgrade.js';
import { mountUsageDashboard } from './pages/usage/usage-dashboard.js';

import { mountScrollLayout, rememberScrollLayout } from './core/scroll-layout.js';
import { startAutomaticPriceImport } from './shared/prices/price-auto-import.js';
import { mountItemPrices } from './shared/prices/item-price-controls.js';
import { subscribe } from './shared/prices/price-service.js';

import { renderMastery } from './pages/mastery/mastery-controls.js';
import {
  setMasteryCombatSource,
  setMasteryGatheringSource,
  setMasteryCraftingSource,
  invalidateMasteryOptimizer,
  leaveMasteryOptimizer,
} from './pages/mastery/mastery-optimizer-controls.js';
import { renderGathering, getGatheringConfig } from './pages/gathering/gathering-controls.js';
import { renderCrafting, getCraftingConfig } from './pages/crafting/crafting-controls.js';
import { renderAlchemy } from './pages/alchemy/controls.js';
import { renderBossFeed } from './pages/boss-feed/boss-feed-controls.js';

import { renderDebug } from './pages/debug/debug-controls.js';
import { renderEnhancement } from './pages/enhancement/enhancement-controls.js';

import { renderForecast, updateForecast } from './pages/forecast/forecast-controls.js';
import { importCharacter, importWarningText } from './shared/character/character-import.js';
import {
  registerCharacterUpdates,
  setCharacterImportPage,
  probeCharacter,
  requestCharacter,
  renderCharacterImportStatus,
  refreshCharacterSnapshotTime,
  mountScriptDialog,
  scriptConnectionButton,
} from './shared/character/import-controls.js';

import { manualControls } from './pages/combat/manual-controls.js';
import { dictionary, translatedName } from './core/i18n.js';
import {
  gearRelicLimit,
  manualGearRelics,
  equippedItemId,
  gearDetails,
  defaults,
  normalize,
  preset,
  chooseLanguage,
  selectStyle,
} from './shared/combat/model.js';
const $ = (s) => document.querySelector(s),
  storageKey = 'dvi-simulator-v1';
const gameInviteUrl = 'https://deepveinidle.com/?ref=Alice';
let saved;
try {
  saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
} catch {}
let language = chooseLanguage(saved?.language, navigator.languages || [navigator.language]),
  state = normalize(saved?.state || preset('ranged')),
  query = '',
  sort = 'level',
  sortDirection = 'desc',
  activeSection = sectionForPath(location.pathname);
state = selectStyle(state, state.style);
setMasteryCombatSource(() => state);
setMasteryGatheringSource(getGatheringConfig);
setMasteryCraftingSource(getCraftingConfig);
let importBusy = false,
  importStatus = null;

copy.zh.sections = '主要板块';
copy.en.sections = 'Main sections';
const t = (k) => copy[language][k] ?? k;

const dict = dictionary;
const name = (s) => translatedName(s, language);

let saveOK = true;
function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ language, state }));
    saveOK = true;
  } catch {
    saveOK = false;
  }
  invalidateMasteryOptimizer();
}
function showSection(section) {
  if (section !== activeSection) {
    closeResultSettings();
    document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
  }
  rememberScrollLayout();
  const wasCombat = activeSection === 'combat';
  if (activeSection === 'dungeon' && section !== 'dungeon') leaveDungeon();
  activeSection = section;
  if (wasCombat && section !== 'combat') stopSimulation();
  if (section === 'mastery') renderMastery(language);
  else leaveMasteryOptimizer();
  renderGathering(language, { isActive: section === 'gather' });
  renderCrafting(language, { isActive: section === 'craft' });
  for (const id of pages) document.getElementById(`${id}-section`).hidden = id !== section;
  if (section === 'forecast') updateForecast(esc);
  if (section === 'combat') scheduleSimulation();
  if (section === 'dungeon' && !$('#dungeon-content').firstElementChild) renderDungeon(language);
  if (section === 'support') mountSupport($('#support-section'), language);
  if (section === 'admin') mountUsageDashboard($('#admin-section'), language);
  if (section === 'alchemy') renderAlchemy(language);
  if (section === 'boss-feed') renderBossFeed(language);
  setCharacterImportPage(section);
  document.querySelectorAll('[data-section]').forEach((link) => {
    const selected = link.dataset.section === activeSection;
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}
window.addEventListener('popstate', () => {
  const section = sectionForPath(location.pathname);
  if (section) showSection(section);
  else location.reload();
});
let unmountScrollLayout, unmountSidebar;
function render() {
  const restoreTables = [
    '#rows',
    '.gather-table:not(.craft-table)',
    '.craft-table',
    '.alchemy-table',
    '.boss-feed-table',
    '#dungeon-costs .dungeon-profit-table',
    '#dungeon-costs .dungeon-cost-table',
  ].map(rememberTableView);
  unmountScrollLayout?.();
  const sidebarOpen = $('#sidebar-drawer')?.open;
  unmountSidebar?.();
  const { options } = characterView();
  const controls = manualControls(state, { language, options, esc, name });
  const openDetails = new Map([...document.querySelectorAll('details[id]')].map((el) => [el.id, el.open]));
  document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
  document.title = t('browserTitle');
  $('#app').innerHTML = `
 ${sidebarCollapseButton(language)}
 ${sidebarMarkup({ language, activeSection, gameInviteUrl, translate: t, scriptButton: scriptConnectionButton(language) })}
 <div class="app-workspace">
  ${mobileNavMarkup({ language, brandName: t('title'), scriptButton: scriptConnectionButton(language, true) })}
 <main id="combat-section" class="page-stack" aria-labelledby="combat-page-title" ${activeSection !== 'combat' ? 'hidden' : ''}><div class="results">${pageHeading('combat', language, '<span id="style-badge" class="style-badge"></span>')}<div id="stats" class="stats"></div><div id="issues" aria-live="polite"></div>${characterView().combatCharacterPanel(controls)}<section class="panel enemies"><div class="enemies-heading simulation-heading result-panel-heading"><div><h2>${t('targets')}</h2></div><p id="simulation-status" class="simulation-progress" aria-live="polite"></p>${resultSettings('combat', language, controls.simulation, 'rerun-combat')}</div><div class="toolbar target-toolbar">${controls.enemies}<div class="search-wrap"><img class="search-icon" src="${searchImage}" alt="" width="14" height="14"><input id="search" type="search" placeholder="${t('search')}" aria-label="${t('search')}" value="${esc(query)}"></div></div><div class="table-scroll"><table class="task-table"><thead><tr>${resultsView().enemyHeaders()}</tr></thead><tbody id="rows"></tbody></table></div><p id="combat-method-note" class="table-note">${t('rounding')} <strong class="simulation-caveat">${language === 'zh' ? '结果可能与游戏内的预测值和实际情况不同。' : 'Results may differ from in-game predictions and actual gameplay.'}</strong><br>${t('combatMethodNote')}</p></section></div></main><section id="gather-section" aria-labelledby="gather-page-title" ${activeSection !== 'gather' ? 'hidden' : ''}><div id="gather-content" class="page-stack"></div></section><section id="craft-section" aria-labelledby="craft-page-title" ${activeSection !== 'craft' ? 'hidden' : ''}><div id="craft-content" class="page-stack"></div></section><section id="alchemy-section" aria-labelledby="alchemy-page-title" ${activeSection !== 'alchemy' ? 'hidden' : ''}><div id="alchemy-content" class="page-stack"></div></section><section id="boss-feed-section" aria-labelledby="boss-feed-page-title" ${activeSection !== 'boss-feed' ? 'hidden' : ''}><div id="boss-feed-content" class="page-stack"></div></section><section id="enhance-section" aria-labelledby="enhance-page-title" ${activeSection !== 'enhance' ? 'hidden' : ''}><div id="enhance-content" class="page-stack"></div></section><section id="mastery-section" aria-labelledby="mastery-page-title" ${activeSection !== 'mastery' ? 'hidden' : ''}><div id="mastery-content" class="page-stack"></div></section><section id="forecast-section" class="forecast-section" aria-labelledby="forecast-page-title" ${activeSection !== 'forecast' ? 'hidden' : ''}><div id="forecast-content"></div></section><section id="debug-section" class="forecast-section" aria-labelledby="debug-page-title" ${activeSection !== 'debug' ? 'hidden' : ''}><div id="debug-content"></div></section><section id="dungeon-section" aria-labelledby="dungeon-page-title" ${activeSection !== 'dungeon' ? 'hidden' : ''}><div id="dungeon-content" class="page-stack"></div></section><section id="support-section" class="forecast-section support-page" aria-labelledby="support-page-title" ${activeSection !== 'support' ? 'hidden' : ''}></section><section id="admin-section" class="forecast-section usage-dashboard" aria-labelledby="admin-page-title" ${activeSection !== 'admin' ? 'hidden' : ''}></section><footer class="project-footer"><div class="footer-contact"><span>${t('projectAuthor')}<strong>Alice</strong></span><a href="${gameInviteUrl}" target="_blank" rel="noopener noreferrer">Deep Vein Idle ↗</a></div><p>${t('copyright')}</p><p>${t('projectNotice')}</p></footer></div>`;
  unmountSidebar = mountSidebar({ open: sidebarOpen });
  document.querySelectorAll('.brand-home, [data-section]').forEach(
    (link) =>
      (link.onclick = (event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (location.pathname !== link.getAttribute('href'))
          history.pushState(null, '', link.getAttribute('href'));
        showSection(link.dataset.section ?? 'combat');
      }),
  );
  for (const [id, open] of openDetails) {
    const el = document.getElementById(id);
    if (el) el.open = open;
  }
  document.querySelectorAll('[data-path^="levels."]').forEach((el) => {
    const k = el.dataset.path.split('.')[1];
    el.closest('label').classList.toggle('active-skill', k === state.style);
  });
  $('#language').onchange = (e) => {
    const restoreFocus = e.target === document.activeElement;
    language = e.target.value;
    save();
    render();
    if (restoreFocus) $('#language').focus();
  };
  $('#reset').onclick = () => {
    if (!confirm(t('resetConfirm'))) return;
    combatUpdater.reset();
    const { enemySelection, simulationHours, hotSetting } = state.manual;
    state = selectStyle(defaults(), 'melee');
    Object.assign(state.manual, { enemySelection, simulationHours, hotSetting });
    save();
    render();
  };
  document.querySelectorAll('[data-preset]').forEach(
    (el) =>
      (el.onclick = () => {
        const style = el.dataset.preset;
        if (state.style !== style) combatUpdater.invalidate();
        state = selectStyle(state, style);
        save();
        render();
      }),
  );
  bindSimulationHours($('[data-path="manual.simulationHours"]'), (hours) => {
    if (state.manual.simulationHours === hours) return;
    state.manual.simulationHours = hours;
    save();
    renderResults();
  });
  document.querySelectorAll('[data-path]:not([data-simulation-hours])').forEach((el) => {
    const keys = el.dataset.path.split('.'),
      field = keys.at(-1),
      relicField = keys[0] === 'gear' && field === 'relics';
    const validThreshold = () => el.dataset.path !== 'eatAt' || el.checkValidity();
    const bonusField = el.closest('.character-bonus-field');
    const bonusPath = el.dataset.path === 'meals' ? 'perks.meals' : el.dataset.path.replace(/^manual\./, '');
    const update = (item) => {
      const owner = keys.slice(0, -1).reduce((value, key) => value[key], state);
      const changedGear = item && keys[0] === 'gear' && owner.id !== item.id;
      if (item) Object.assign(owner, item);
      else if (el.type === 'checkbox') owner[field] = el.checked;
      else if (['manual.hotSetting', 'manual.enemySelection'].includes(el.dataset.path))
        owner[field] = el.value;
      else owner[field] = relicField ? manualGearRelics(owner.id, el.valueAsNumber) : Number(el.value);
      if (changedGear) {
        if (gearRelicLimit(owner.id)) owner.relics = 1;
        else delete owner.relics;
      }
      state = normalize(state);
      if (bonusField)
        updateCharacterBonusNote(
          el,
          'combat',
          bonusPath,
          keys.reduce((value, key) => value[key], state),
          language,
        );
      save();
    };
    if (el.dataset.items)
      bindCharacterItem(el, language, (item) => {
        update(item);
        render();
      });
    else if (el.type === 'number') {
      el.oninput = () => {
        if (el.value === '' || !Number.isFinite(el.valueAsNumber) || !validThreshold()) return;
        update();
        renderResults();
        if (keys[0] === 'gear') {
          const slot = keys[1],
            gear = gearDetails(slot, equippedItemId(state.gear[slot]));
          el.closest('.gear-row').querySelector('small.gear-stats').textContent = characterView().gearSummary(
            slot,
            gear,
          );
        }
      };
      el.onblur = () => {
        if ((!relicField || el.value !== '') && validThreshold()) update();
        const value = keys.reduce((owner, key) => owner[key], state);
        el.value = value;
        renderResults();
      };
    } else
      el.onchange = () => {
        update();
        render();
        document.querySelector(`[data-path="${el.dataset.path}"]`)?.focus();
      };
  });
  renderDebug(language, { refresh: render });
  $('#import-character').onclick = () => runCharacterImport();
  updateImportStatus();
  $('#search').oninput = (e) => {
    query = e.target.value;
    renderResults();
  };
  $('#rows').onclick = (event) => resultsView().openCombatUpgrade(event);
  $('#rerun-combat').onclick = () => {
    scheduleSimulation(true);
    renderResults();
  };
  $('thead').onclick = (e) => {
    const button = e.target.closest('[data-sort]');
    if (!button) return;
    const key = button.dataset.sort;
    sortDirection = key === sort && sortDirection === 'asc' ? 'desc' : 'asc';
    sort = key;
    renderResults();
  };
  renderGathering(language, { isActive: activeSection === 'gather' });
  renderCrafting(language, { isActive: activeSection === 'craft' });
  renderEnhancement(language);
  bindResultSettings(
    'combat',
    () => {
      const { simulationHours, hotSetting } = defaults().manual;
      Object.assign(state.manual, { simulationHours, hotSetting });
      save();
      render();
    },
    renderResults,
  );
  mountItemPrices(language);
  mountScriptDialog(language);
  mountWorkUpgrade();
  renderMastery(language);
  renderForecast(language, esc);
  if (activeSection === 'dungeon') renderDungeon(language);
  if (activeSection === 'support') mountSupport($('#support-section'), language);
  if (activeSection === 'admin') mountUsageDashboard($('#admin-section'), language);
  renderResults();
  if (activeSection === 'alchemy') renderAlchemy(language);
  if (activeSection === 'boss-feed') renderBossFeed(language);
  setCharacterImportPage(activeSection);
  unmountScrollLayout = mountScrollLayout();
  for (const [id, open] of openDetails) {
    const el = document.getElementById(id);
    if (el) el.open = open;
  }
  for (const restore of restoreTables) restore();
}

const { scheduleSimulation, stopSimulation, results } = createCombatSimulation(
  () => ({ state, activeSection, language }),
  renderResults,
  t,
  $,
);
function updateImportStatus() {
  const button = $('#import-character'),
    status = $('#import-status');
  if (!button || !status) return;
  button.disabled = importBusy;
  renderCharacterImportStatus(status, language, importStatus, importBusy, {
    warnings: importWarningText(language, importStatus?.warnings),
  });
}
function applyCharacterImport(configuration) {
  const result = importCharacter(state, configuration);
  state = result.state;
  save();
  importStatus = { ...result, capturedAt: configuration.capturedAt };
  return { ...importStatus, saveOK };
}
function runCharacterImport() {
  return combatUpdater.read();
}
const combatUpdater = registerCharacterUpdates('combat', {
  busy: () => importBusy,
  revision: () => JSON.stringify(state),
  onBusy: (value) => {
    importBusy = value;
    updateImportStatus();
  },
  apply: (snapshot) => {
    const result = applyCharacterImport(snapshot);
    render();
    return result.saveOK;
  },
  onError: (error) => {
    importStatus = { error: error.message };
    updateImportStatus();
  },
});
render();
setInterval(() => {
  updateForecast(esc);
  refreshCharacterSnapshotTime();
}, 1000);
probeCharacter().catch(() => {});
startUsageReporting(() => requestCharacter('read'));

subscribe((change) => {
  if (change.prices || change.market) renderResults();
});

startAutomaticPriceImport(() => language);

function characterView() {
  return combatCharacter({ language, state, t, name, saveOK });
}
function resultsView() {
  return combatResults({ sort, sortDirection, t, $, state, language, query, dict, name, ...results() });
}
function renderResults() {
  scheduleSimulation();
  resultsView().renderResults();
}
