import { bindDialogBackdrop } from '../../components/dialog-backdrop.js';
import { createCharacterUpdater } from './character-auto-import.js';
import { focusSidebarTool, sidebarIcon } from '../../components/sidebar.js';
const pending = new Map();
let counter = 0,
  lastConnectionRequest = 0,
  connectionStatus = null;
let scriptDialog, scriptLanguage, scriptOpenerId;
function receiveCharacter(event) {
  if (typeof event.detail !== 'string') return;
  let data;
  try {
    data = JSON.parse(event.detail);
  } catch {
    return;
  }
  if (data?.source !== 'dvi-character-script') return;
  const entry = pending.get(data.id);
  if (!entry) return;
  if (data.version !== '2.4') {
    entry.outdated = true;
    return;
  }
  pending.delete(data.id);
  clearTimeout(entry.timeout);
  clearInterval(entry.retry);
  if (data.error) entry.reject(new Error('scriptReadFailed'));
  else entry.resolve(data);
}
document.addEventListener('dvi-character-response', receiveCharacter);
export function requestCharacter(action) {
  const request = ++counter;
  return new Promise((resolve, reject) => {
    const id = `${Date.now()}-${request}`,
      detail = JSON.stringify({ source: 'dvi-simulator', action, id });
    const send = () => document.dispatchEvent(new CustomEvent('dvi-character-request', { detail }));
    const retry = setInterval(send, 250);
    const entry = { resolve, reject };
    const timeout = setTimeout(() => {
      pending.delete(id);
      clearInterval(retry);
      reject(new Error(entry.outdated ? 'scriptOutdated' : 'scriptMissing'));
    }, 4000);
    Object.assign(entry, { timeout, retry });
    pending.set(id, entry);
    send();
  }).then(
    (response) => {
      updateConnection(request, { ready: true });
      return response;
    },
    (error) => {
      updateConnection(request, { error: error.message });
      throw error;
    },
  );
}
function connectionText(language) {
  if (connectionStatus?.ready)
    return language === 'zh'
      ? '脚本已响应，可尝试读取最近一次捕获的游戏数据。'
      : 'The script responded. You can try importing the latest captured game data.';
  return connectionStatus
    ? importStatusText(language, connectionStatus)
    : language === 'zh'
      ? '正在检测脚本连接…'
      : 'Checking script connection…';
}
function connectionIndicator(language) {
  const zh = language === 'zh';
  if (!connectionStatus) return { state: 'checking', label: zh ? '检测中' : 'Checking' };
  if (connectionStatus.ready) return { state: 'ready', label: zh ? '已连接' : 'Connected' };
  if (connectionStatus.error === 'scriptOutdated')
    return { state: 'warning', label: zh ? '脚本需更新' : 'Update required' };
  if (connectionStatus.error === 'scriptReadFailed')
    return { state: 'warning', label: zh ? '读取失败' : 'Read failed' };
  return { state: 'error', label: zh ? '未连接' : 'Not connected' };
}
function paintConnection(language) {
  const { state, label } = connectionIndicator(language);
  for (const indicator of document.querySelectorAll('[data-script-indicator]')) {
    indicator.dataset.connectionState = state;
    indicator.querySelector('[data-script-label]').textContent = label;
  }
  if (scriptDialog) {
    const detail = scriptDialog.querySelector('#script-connection-detail');
    detail.textContent = connectionText(language);
    setImportProblem(detail, Boolean(connectionStatus?.error));
  }
}
function updateConnection(request, status) {
  if (request < lastConnectionRequest) return;
  lastConnectionRequest = request;
  connectionStatus = status;
  if (scriptLanguage) paintConnection(scriptLanguage);
}
const scriptTitle = (language) => (language === 'zh' ? '游戏数据导入脚本' : 'Game data import script');
function scriptIndicator(language) {
  const { state, label } = connectionIndicator(language);
  return `<span class="script-indicator" data-script-indicator data-connection-state="${state}"><span class="connection-light" aria-hidden="true"></span><span data-script-label>${label}</span></span>`;
}
export function scriptConnectionButton(language, compact = false) {
  const label = language === 'zh' ? '导入脚本' : compact ? scriptTitle(language) : 'Import script';
  const id = compact ? 'mobile-script' : 'sidebar-script';
  return `<button id="${id}" class="${compact ? 'mobile-nav-button' : 'sidebar-action'}" type="button" data-open-script aria-haspopup="dialog" aria-controls="script-connection-dialog" title="${label}">${sidebarIcon('script')}<span class="sidebar-label">${label}</span>${scriptIndicator(language)}</button>`;
}
export function mountScriptDialog(language) {
  const text = (zh, en) => (language === 'zh' ? zh : en);
  if (!scriptDialog) {
    scriptDialog = document.createElement('dialog');
    scriptDialog.id = 'script-connection-dialog';
    scriptDialog.className = 'item-prices-dialog script-dialog';
    scriptDialog.setAttribute('aria-labelledby', 'script-connection-title');
    document.body.append(scriptDialog);
    scriptDialog.addEventListener('close', () => focusSidebarTool(scriptOpenerId, 'sidebar-script'));
    bindDialogBackdrop(scriptDialog);
  }
  if (scriptLanguage !== language) {
    scriptLanguage = language;
    scriptDialog.innerHTML = `
   <div class="price-heading"><h2 id="script-connection-title">${scriptTitle(language)}</h2><button type="button" class="secondary" autofocus>${text('关闭', 'Close')}</button></div>
   <div class="script-dialog-status" role="status">${scriptIndicator(language)}<p id="script-connection-detail"></p></div>
   <div class="price-actions"><a class="secondary" href="/src/character-import.user.js" target="_blank" rel="noopener">${text('安装 / 更新 userscript', 'Install / update userscript')} ↗</a></div>
   <h3>${text('安装与更新指引', 'Installation and update guide')}</h3>
   <ol>
    <li>${text('在浏览器安装并启用脚本管理器，例如 Tampermonkey。', 'Install and enable a userscript manager, such as Tampermonkey.')}</li>
    <li>${text('点击「安装 / 更新 userscript」，在脚本管理器中确认安装或覆盖更新。', 'Select “Install / update userscript” and confirm the installation or update in your userscript manager.')}</li>
    <li>${text('刷新游戏和实验室，进入游戏角色，再回到实验室对应的配置区导入数据。', 'Refresh the game and the lab, open your character in the game, then return to the relevant configuration panel in the lab to import data.')}</li>
   </ol>`;
    scriptDialog.querySelector('button').onclick = () => scriptDialog.close();
  }
  paintConnection(language);
  for (const button of document.querySelectorAll('[data-open-script]'))
    button.onclick = () => {
      scriptOpenerId = button.id;
      scriptDialog.showModal();
    };
}
export function characterBuildPanel(
  language,
  { page, importId, statusId, content, importLabel, automatic = true, resetLabel, resetAllLabel },
) {
  const zh = language === 'zh';
  const resetId = page === 'combat' ? 'reset' : `${page}-reset`;
  const notesKey = `dvi-character-notes-${page}-v1`;
  const hasNotes = page !== 'mastery';
  let showNotes = false,
    error = '';
  if (hasNotes) {
    try {
      const saved = localStorage.getItem(notesKey);
      if (saved !== null && saved !== 'true' && saved !== 'false')
        throw new Error('Invalid character notes preference');
      showNotes = saved === 'true';
    } catch {
      error = zh ? '配置说明设置无法读取。' : 'Could not read the field notes setting.';
    }
  }
  return `<aside id="${page}-character-panel" class="panel config character-build" aria-labelledby="${page}-character-title">
 <div class="character-build-heading">
  <h2 id="${page}-character-title">${zh ? '角色配置' : 'Character build'}</h2>
  <div class="character-import-tools">
   <button type="button" id="${importId}" class="character-import-action">${sidebarIcon('import')}${importLabel ?? (zh ? '导入' : 'Import')}</button>
   <details class="character-settings">
    <summary>${sidebarIcon('settings')}${zh ? '设置' : 'Settings'}</summary>
    <div class="panel character-settings-panel">
     ${automatic ? characterUpdateOptions(page, language) : ''}
     ${hasNotes ? `<label class="check"><input type="checkbox" data-character-notes="${notesKey}" ${showNotes ? 'checked' : ''}>${zh ? '配置说明' : 'Field notes'}</label>` : ''}
     <div class="character-reset-actions">
      <button type="button" id="${resetId}" class="text-button">${resetLabel ?? (zh ? '清空配置' : 'Reset settings')}</button>
      ${resetAllLabel ? `<button type="button" id="${resetId}-all" class="text-button">${resetAllLabel}</button>` : ''}
     </div>
    </div>
   </details>
  </div>
 </div>
 ${hasNotes ? `<p class="micro import-status" data-notes-error data-language="${language}" data-import-problem role="status">${error}</p>` : ''}
 ${importId && automatic ? characterUpdateStatus(page, language) : ''}
 ${statusId ? `<p class="micro import-status" id="${statusId}" role="status"${automatic ? ' aria-atomic="false" aria-relevant="additions"' : ''}></p>` : ''}
 <div class="character-build-fields">${content}</div>
 </aside>`;
}

const importErrors = {
  savedInvalid: [
    '已保存的配置无法读取，当前使用默认配置。',
    'Saved settings could not be read. Showing defaults.',
  ],
  scriptOutdated: [
    '检测到旧版脚本桥接，请更新脚本并刷新游戏和实验室。',
    'An older script bridge responded. Update the script, then refresh the game and the lab.',
  ],
  incompleteSnapshot: [
    '角色数据不完整或缺少必要字段，请更新脚本、刷新游戏并重新读取。',
    'Character data is incomplete or missing required fields. Update the script, refresh the game and recapture.',
  ],
  scriptMissing: [
    '未连接到脚本，请安装或更新至最新版本，确认此网址已启用脚本后刷新实验室。',
    'Script not connected. Install or update it, enable it on this URL, then refresh the lab.',
  ],
  scriptReadFailed: [
    '脚本存储读取失败，请检查脚本管理器。',
    'Script storage could not be read. Check your userscript manager.',
  ],
  noSnapshot: [
    '没有角色数据，请安装脚本后刷新游戏并等待“角色配置已读取”。',
    'No character data. Refresh the game after installing the script and wait for “Character captured”.',
  ],
  invalidSnapshot: [
    '游戏数据格式不兼容，已有配置保留。',
    'Incompatible game data. Existing settings were kept.',
  ],
};
let connectionProbe;
export function probeCharacter() {
  return (connectionProbe ??= requestCharacter('probe'));
}
function characterSnapshotText(language, { capturedAt, masteryPage }, now = Date.now()) {
  const seconds = Math.max(0, Math.floor((now - capturedAt) / 1000));
  const values = [
    Math.floor(seconds / 86400),
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ];
  const first = values.findIndex(Boolean);
  const zh = language === 'zh',
    units = zh ? ['天', '时', '分', '秒'] : ['d', 'h', 'm', 's'];
  const age = values
    .map((value, index) => value + units[index])
    .slice(first < 0 ? 3 : first)
    .join(zh ? '' : ' ');
  const page =
    Number.isInteger(masteryPage) && masteryPage >= 1 && masteryPage <= 3
      ? zh
        ? ` · 精通第 ${masteryPage} 页`
        : ` · Mastery page ${masteryPage}`
      : '';
  return zh ? `已导入${page} · 快照时间：${age}前` : `Imported${page} · Snapshot: ${age} ago`;
}
export function importStatusText(language, status, busy = false) {
  const zh = language === 'zh';
  if (busy) return zh ? '正在读取角色配置…' : 'Reading character configuration…';
  if (!status) return '';
  if (status.error) return (importErrors[status.error] ?? [status.error, status.error])[zh ? 0 : 1];
  if (status.ready)
    return zh
      ? '脚本已连接；可读取最近游戏角色数据。'
      : 'Script connected; ready to read the latest game character.';
  return Number.isFinite(status.capturedAt)
    ? characterSnapshotText(language, status)
    : zh
      ? '已导入。'
      : 'Imported.';
}

export function isCharacterImportConnectionError(code) {
  return ['scriptMissing', 'scriptOutdated', 'scriptReadFailed'].includes(code);
}

export function characterImportFeedbackText(language, status, busy) {
  if (!busy && isCharacterImportConnectionError(status?.error)) {
    return language === 'zh'
      ? '导入失败，请查看菜单中的「导入脚本」。'
      : 'Import failed. Open “Import script” in the menu.';
  }
  return importStatusText(language, status, busy);
}

export function characterStorageFailureText(language, { preserved = false } = {}) {
  if (language === 'zh') return `浏览器存储不可用，${preserved ? '当前配置已保留。' : '配置无法保存。'}`;
  return `Browser storage is unavailable. ${preserved ? 'Your current configuration was kept.' : 'Settings cannot be saved.'}`;
}

export function setImportProblem(element, problem) {
  if (problem) element.setAttribute('data-import-problem', '');
  else element.removeAttribute('data-import-problem');
}

export function renderCharacterImportStatus(
  element,
  language,
  status,
  busy,
  { message, errorText, warnings = '', warningSeparator = '\n' } = {},
) {
  const failed = !busy && Boolean(status?.error);
  element.textContent =
    (failed && errorText) || (message ?? characterImportFeedbackText(language, status, busy));
  setImportProblem(element, failed);
  element.removeAttribute('data-import-captured-at');
  element.removeAttribute('data-import-mastery-page');
  if (busy || failed) return;
  if (Number.isFinite(status?.capturedAt)) {
    element.setAttribute('data-import-captured-at', status.capturedAt);
    element.setAttribute('data-import-language', language);
    if (Number.isInteger(status.masteryPage))
      element.setAttribute('data-import-mastery-page', status.masteryPage);
  }
  const masteryWarning = status?.masteryFallback
    ? language === 'zh'
      ? '精通绑定不可用，已使用游戏当前激活页。'
      : 'Mastery binding unavailable. Used the active in-game page.'
    : '';
  const details = [masteryWarning, warnings].filter(Boolean).join(warningSeparator);
  if (details) {
    const warning = document.createElement('span');
    warning.className = 'import-warning';
    warning.textContent = (element.textContent ? warningSeparator : '') + details;
    setImportProblem(warning, true);
    element.append(warning);
  }
}

export function refreshCharacterSnapshotTime() {
  if (!activeImportPage) return;
  const status = document.querySelector(`#${activeImportPage}-section [data-import-captured-at]`);
  if (!status) return;
  const message = characterSnapshotText(status.dataset.importLanguage, {
    capturedAt: Number(status.dataset.importCapturedAt),
    masteryPage: Number(status.dataset.importMasteryPage),
  });
  if (status.firstChild.nodeValue !== message) status.firstChild.nodeValue = message;
}

const updaters = new Map(),
  drafts = new Set();
let activeImportPage = null;
function settingsText(language, error) {
  return error
    ? language === 'zh'
      ? error === 'load'
        ? '自动更新设置无法读取，已停止自动更新。'
        : '自动更新设置保存失败。'
      : error === 'load'
        ? 'Auto-update settings could not be read; automatic updates are disabled.'
        : 'Auto-update settings could not be saved.'
    : '';
}
export function registerCharacterUpdates(page, adapter) {
  const { hasDraft = () => false, ...callbacks } = adapter;
  const updater = createCharacterUpdater({
    storage: {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
    },
    page,
    read: () => requestCharacter('read'),
    ...callbacks,
    apply: async (snapshot, context) => {
      const saved = await callbacks.apply(snapshot, context);
      drafts.delete(page);
      return saved;
    },
    hasDraft: () =>
      drafts.has(page) ||
      hasDraft() ||
      Boolean(
        document
          .getElementById(`${page}-section`)
          ?.querySelector('input:invalid,select:invalid,[aria-invalid=true]'),
      ),
    onSettings: () => updateCharacterOptions(page),
  });
  updaters.set(page, updater);
  return updater;
}
export function setCharacterImportPage(page) {
  activeImportPage = page;
  for (const [id, updater] of updaters) updater.setActive(id === page);
}
function characterUpdateOptions(page, language) {
  const updater = updaters.get(page);
  if (!updater) return '';
  const fullLabel = language === 'zh' ? '自动更新角色配置' : 'Automatically update character configuration';
  const label = language === 'zh' ? '自动更新' : 'Auto-update';
  return `<div class="character-update-options"><label class="check"><input type="checkbox" aria-label="${fullLabel}" data-character-update="config" data-character-page="${page}" ${updater.options.config ? 'checked' : ''}><span>${label}</span></label></div>`;
}
function characterUpdateStatus(page, language) {
  const updater = updaters.get(page);
  if (!updater) return '';
  return `<p class="micro import-status" data-character-settings-status="${page}" data-language="${language}" role="status"${updater.settingsError ? ' data-import-problem' : ''}>${settingsText(language, updater.settingsError)}</p>`;
}
function updateCharacterOptions(page) {
  const updater = updaters.get(page);
  for (const element of document.querySelectorAll(`[data-character-settings-status="${page}"]`)) {
    element.textContent = settingsText(element.dataset.language, updater.settingsError);
    setImportProblem(element, updater.settingsError);
  }
}
function belongsToImportPage(event) {
  return event.composedPath().some((el) => el.id === `${activeImportPage}-section`);
}
document.addEventListener('change', (event) => {
  const el = event.target;
  if (el.dataset?.characterNotes) {
    const status = el.closest('.character-build').querySelector('[data-notes-error]');
    try {
      localStorage.setItem(el.dataset.characterNotes, String(el.checked));
      status.textContent = '';
    } catch {
      status.textContent =
        status.dataset.language === 'zh'
          ? '配置说明设置保存失败。'
          : 'Could not save the field notes setting.';
    }
    return;
  }
  if (el.dataset?.characterUpdate) {
    const updater = updaters.get(el.dataset.characterPage);
    updater?.configure({ [el.dataset.characterUpdate]: el.checked });
    return;
  }
  if (activeImportPage && belongsToImportPage(event)) {
    if (event.target.validity?.valid !== false) drafts.delete(activeImportPage);
    updaters.get(activeImportPage)?.invalidate();
  }
});
document.addEventListener('input', (event) => {
  if (!activeImportPage || event.target.dataset?.characterUpdate || event.target.dataset?.characterNotes)
    return;
  const section = document.getElementById(`${activeImportPage}-section`);
  if (section?.contains(event.target)) {
    drafts.add(activeImportPage);
    updaters.get(activeImportPage)?.invalidate();
  }
});
globalThis.addEventListener?.('focus', () => updaters.get(activeImportPage)?.trigger());

document.addEventListener('click', (event) => {
  const id = event.target.closest?.('button')?.id ?? '';
  if (belongsToImportPage(event) && /reset|zero-ranks|revert/.test(id)) {
    drafts.delete(activeImportPage);
    updaters.get(activeImportPage)?.invalidate();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const settings = document.querySelector('.character-settings[open]');
  if (!settings) return;
  settings.open = false;
  settings.querySelector('summary').focus();
});
document.addEventListener(
  'click',
  (event) => {
    const settings = document.querySelector('.character-settings[open]');
    if (
      settings &&
      (!settings.contains(event.target) || event.target.closest('.character-reset-actions button'))
    )
      settings.open = false;
  },
  true,
);
