import { percentageField } from '../../components/percentage-field.js';
import { mountPartyCheck } from './dungeon-check-panel.js';
import { outcomeView } from './outcome.js';
import { memberPanel } from './member-panel.js';
import { createDetailsState } from '../../components/details-state.js';
import { pageHeading } from '../../components/page-heading.js';

import { randomSimulationSeed } from '../../utils/simulation-seed.js';
import * as game from '../../upstream.js';
import {
  bindCharacterItem,
  characterGroup,
  characterOptions,
  characterRarities,
  escapeCharacterText as esc,
} from '../../components/character-build.js';
import {
  characterBuildPanel,
  characterStorageFailureText,
  isCharacterImportConnectionError,
  probeCharacter,
  renderCharacterImportStatus,
  requestCharacter,
} from '../../shared/character/import-controls.js';
import { importDungeonParty } from './dungeon-import.js';

import { bindResultSettings, resultSettings } from '../../shared/prices/page-prices.js';
import { subscribe } from '../../shared/prices/price-service.js';
import { dungeonFoodNote } from './dungeon-config-effects.js';

import { updateCharacterBonusNote } from '../../components/character-bonus-fields.js';

import { translatedName } from '../../core/i18n.js';

import { gearRelicLimit, manualGearRelics, selectStyle } from '../../shared/combat/model.js';
import {
  campBrews,
  campRooms,
  campSkillTypes,
  campSlots,
  createDungeonJob,
  dungeonEquipmentIssues,
  dungeonFoodKeepFreeLimit,
  dungeonMaxRuns,
  dungeonStorageKey,
  dungeonWorkerUrl,
  normalizeDungeon,
  resetDungeonMember,
  validDungeonLineup,
} from './dungeon-model.js';
import { MAX_WORLD_RARITY } from '../../shared/combat/manual-settings.js';

const pathNames = {
  quartermaster: ['厨师', 'Chef'],
  smith: ['铁匠', 'Smith'],
  carpenter: ['制箭师', 'Fletcher'],
  herbalist: ['酿药师', 'Brewer'],
  thief: ['盗贼', 'Thief'],
  alchemist: ['炼金师', 'Alchemist'],
};
const labels = {
  melee: 'Melee',
  ranged: 'Ranged',
  magic: 'Magic',
  defence: 'Defence',
  hitpoints: 'Hitpoints',
  mining: 'Mining',
  fishing: 'Fishing',
  woodcutting: 'Woodcutting',
  farming: 'Farming',
  thieving: 'Thieving',
  cooking: 'Cooking',
  smithing: 'Smithing',
  fletching: 'Fletching',
  herblore: 'Herblore',
  crafting: 'Crafting',
  alchemy: 'Alchemy',
  pickaxe: 'Pickaxe',
  rod: 'Fishing rod',
  axe: 'Axe',
  gloves: 'Gloves',
  hoe: 'Hoe',
  flask: 'Flask',
  pan: 'Pan',
  hammer: 'Hammer',
  knife: 'Knife',
  mortar: 'Mortar',
  needle: 'Needle',
  weapon: 'Weapon',
  shield: 'Off-hand',
  helmet: 'Head',
  body: 'Body',
  legs: 'Legs',
  ring: 'Ring',
  amulet: 'Amulet',
  earring: 'Earring',
  mount: 'Mount',
};
const zoneIcons = {
  1: '<path d="M8 16l8-8a2 2 0 1 0 2-3 2 2 0 1 0-3 2l-8 8a2 2 0 1 0-2 3 2 2 0 1 0 3-2Z"/>',
  2: '<path d="M5 21h14M7 21V8a5 5 0 0 1 10 0v13M12 7v7m-2-4h4"/>',
  3: '<path d="M12 3v18M4.2 7.5l15.6 9m0-9-15.6 9M9 5l3 3 3-3m-6 14 3-3 3 3"/>',
};

let refreshCheck;
let state,
  language = 'zh',
  activeMember = 0,
  storageStatus = '',
  worker = null,
  job = 0,
  outcome = null;
let importBusy = false,
  importResult = null,
  importGeneration = 0;
let seedDraft = '',
  runsDraft = null;
const text = (zh, en) => (language === 'zh' ? zh : en);
const name = (value) => translatedName(value, language);
const named = (key) => name(labels[key]);
const itemName = (id) => name(game.item(id).name);
const empty = () => text('无', 'None');
const title = (zone) => text(`地下城 ${zone.id}`, `Dungeon ${zone.id}`);
const getZone = () => game.dungeonZones.find((zone) => zone.id === state.zone);
const rarityOptions = () => characterRarities(language).map((label, id) => [id, label]);

function load() {
  if (state) return;
  try {
    state = normalizeDungeon(JSON.parse(localStorage.getItem(dungeonStorageKey)));
  } catch {
    state = normalizeDungeon();
    storageStatus = 'read';
  }
}

function save() {
  try {
    localStorage.setItem(dungeonStorageKey, JSON.stringify(state));
    storageStatus = '';
  } catch {
    storageStatus = 'write';
  }
}

const select = (path, label, choices, value, disabled = false) =>
  `<label class="potion"><span>${esc(label)}</span><select ${path === 'foodMaxTier' || path.startsWith('build.brews.') || path.startsWith('supply.') ? 'class="character-rarity"' : ''} data-dungeon-field="${path}" ${disabled ? 'disabled' : ''}>${characterOptions(choices, value)}</select></label>`;
const levelField = (skill, value) =>
  `<label class="number-field"><span>${esc(named(skill))}</span><input type="number" min="1" max="${game.maxLevel}" step="1" value="${value}" data-dungeon-field="build.levels.${skill}"></label>`;
const grid = (content, extra = '') =>
  `<div class="character-field-grid${extra ? ' ' + extra : ''}">${content}</div>`;
const group = (id, label, content) => characterGroup(`dungeon-member-${activeMember}-${id}`, label, content);
const storageText = () =>
  storageStatus === 'read'
    ? text(
        '已保存的地牢配置无法读取，当前使用默认配置。',
        'Saved dungeon settings could not be read. Default settings are shown.',
      )
    : storageStatus === 'write'
      ? characterStorageFailureText(language)
      : text('● 队伍配置独立保存在此浏览器', '● Party settings saved separately in this browser');

const { rememberDetails, restoreDetails } = createDetailsState();
function partyBuffs() {
  return characterGroup(
    'dungeon-party-buffs',
    text('全队增益', 'Party buffs'),
    `
  ${grid(percentageField(text('世界增益稀有发现', 'World buff rare finds'), `id="dungeon-world-rarity" min="0" max="${MAX_WORLD_RARITY}" step="any" value="${state.worldRarity}" aria-describedby="dungeon-world-rarity-note"`))}
  <p id="dungeon-world-rarity-note" class="micro">${text('影响两名后勤的产出品质。', 'Affects the output quality of both camp members.')}</p>
  <p class="micro">${text('暂不计入地牢经验及升级加成，包括公会经验、世界增益经验、经验获取精通、矿脉灵药、战斗成员的矿脉祝福、训练场和盔甲架。', 'Dungeon XP and level-up bonuses are excluded for now, including guild XP, world buff XP, XP mastery, Elixir of the Vein, Vein Blessing for fighters, Training Yard, and Armour Stand.')}</p>`,
    false,
  );
}

const partyImportMessages = {
  dungeonScriptOutdated: [
    '请更新实验室助手并刷新游戏和实验室。',
    'Update the Lab Assistant and refresh the game and the Lab.',
  ],
  noDungeonParty: [
    '请先在游戏里打开当前队伍的模拟窗口。',
    'Open the current party’s simulator in the game first.',
  ],
  incompleteDungeonParty: [
    '队伍资料未齐或已变化，请在游戏里重新打开当前队伍的模拟窗口。',
    'Party data is incomplete or has changed. Reopen the current party’s simulator in the game.',
  ],
  wrongDungeonLineup: [
    '需要三名战斗成员及两名不同路线的后勤成员。',
    'The party needs three fighters and two skillers on different paths.',
  ],
  hiddenDungeonMember: [
    '有队友未向队伍共享装备。',
    'A party member has hidden their equipment from the party.',
  ],
  dungeonCaptureFailed: [
    '脚本保存队伍资料失败，请在游戏里重新打开模拟窗口。',
    'The script could not save the party data. Reopen the simulator in the game.',
  ],
  dungeonEditConflict: [
    '读取期间配置已修改，请重新导入。',
    'The configuration changed during the import. Try again.',
  ],
};
const partyImportText = (code) =>
  Object.hasOwn(partyImportMessages, code) ? text(...partyImportMessages[code]) : undefined;

function renderPartyImport() {
  const button = document.getElementById('dungeon-import'),
    status = document.getElementById('dungeon-import-status');
  if (!button || !status) return;
  button.disabled = importBusy;
  const { error, partial, warnings = [] } = importResult ?? {};
  const message = importBusy
    ? text('正在读取队伍资料…', 'Reading party data…')
    : partial
      ? text('已导入可读取的队伍配置。', 'Imported the available party settings.')
      : !importResult
        ? text('在游戏里打开队伍的模拟窗口，再导入。', 'Open the party simulator in the game, then import.')
        : warnings.length
          ? ''
          : undefined;
  const errorText =
    error === 'dungeonSaveFailed'
      ? characterStorageFailureText(language, { preserved: true })
      : partyImportText(error);
  renderCharacterImportStatus(status, language, importResult, importBusy, {
    message,
    errorText,
    warnings: warnings.map(partyImportText).join(' '),
    warningSeparator: ' ',
  });
}

async function readParty() {
  if (importBusy) return;
  const generation = ++importGeneration,
    initial = state;
  importBusy = true;
  importResult = null;
  renderPartyImport();
  try {
    if ((await probeCharacter()).dungeonPartyVersion !== 1) throw Error('dungeonScriptOutdated');
    if (generation !== importGeneration) return;
    const { party } = await requestCharacter('readDungeonParty');
    if (generation !== importGeneration) return;
    if (state !== initial) throw Error('dungeonEditConflict');
    const { state: next, warnings } = importDungeonParty(state, party);
    if (next !== state) {
      try {
        localStorage.setItem(dungeonStorageKey, JSON.stringify(next));
      } catch {
        throw Error('dungeonSaveFailed');
      }
      storageStatus = '';
      commit(
        document.getElementById('dungeon-content'),
        () => {
          state = next;
        },
        { persist: false },
      );
      importResult = warnings.length
        ? { partial: true, warnings }
        : {
            capturedAt: [party.cards?.receivedAt, party.group?.receivedAt].find(
              (time) => Number.isFinite(time) && time > 0,
            ),
          };
    } else importResult = { warnings };
  } catch (error) {
    if (generation === importGeneration) {
      const code = error.message;
      const known =
        Object.hasOwn(partyImportMessages, code) ||
        isCharacterImportConnectionError(code) ||
        code === 'dungeonSaveFailed';
      importResult = { error: known ? code : 'invalidSnapshot' };
      if (!known && code !== 'invalidDungeonParty') console.error('[Dungeon party import]', error);
    }
  } finally {
    if (generation === importGeneration) {
      importBusy = false;
      renderPartyImport();
    }
  }
}

function memberLabel({ name }, index) {
  return (
    name ??
    (index < 3
      ? text(`战斗 ${index + 1}`, `Fighter ${index + 1}`)
      : text(`后勤 ${index - 2}`, `Skiller ${index - 2}`))
  );
}

const reviewNoteId = 'dungeon-import-review';
const reviewField = (input) => input.dataset.dungeonField ?? `build.${input.dataset.dungeonGear}`;

function pendingReview(member, zone) {
  const missing = member.missing ?? [];
  if (member.role === 'camp') {
    const { path } = member;
    return missing.some((field) => {
      const [, group, key] = field.split('.');
      if (group === 'levels') return campSkillTypes(path).includes(key);
      if (group === 'gear') return campSlots(path).includes(key);
      if (group === 'house') return campRooms(path).some(({ id }) => id === key);
      return true;
    });
  }
  return missing.some((field) => {
    if (field.startsWith('supply.'))
      return (
        field === `supply.${zone.id}` &&
        game.dungeonSupplyItem(memberView().dungeonSupplyPlayer(member), zone.id)
      );
    return !['build.eatAt', 'foodMaxTier'].includes(field) || member.food !== null;
  });
}

function updateReviewIndicators(host) {
  const zone = getZone(),
    pending = state.members.map((member) => pendingReview(member, zone));
  host.querySelector(`#${reviewNoteId}`).hidden = !pending.some(Boolean);
  for (const tab of host.querySelectorAll('[data-dungeon-member]')) {
    const marked = pending[tab.dataset.dungeonMember];
    tab.toggleAttribute('data-dungeon-review-pending', marked);
    if (marked) tab.setAttribute('aria-describedby', reviewNoteId);
    else tab.removeAttribute('aria-describedby');
  }
}

function showReviewFields(host, member) {
  const missing = new Set(member.missing);
  for (const input of host.querySelectorAll('[data-dungeon-field], [data-dungeon-gear]')) {
    const path = reviewField(input);
    if (input.disabled || !missing.has(path)) continue;
    const label = input.closest('label');
    const fieldName = input.getAttribute('aria-label') ?? label.querySelector('span')?.textContent;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'text-button dungeon-confirm-default';
    button.dataset.dungeonConfirm = path;
    button.textContent = text('接受当前值', 'Accept current value');
    button.setAttribute('aria-label', `${button.textContent} · ${fieldName}`);
    input.dataset.dungeonUnread = path;
    input.setAttribute(
      'aria-describedby',
      [input.getAttribute('aria-describedby'), reviewNoteId].filter(Boolean).join(' '),
    );
    if (input.dataset.dungeonGear || path === 'food.id') {
      input.closest('.gear-row, .character-food-selection').append(button);
    } else {
      const wrapper = document.createElement('div');
      wrapper.className = 'dungeon-import-field';
      label.before(wrapper);
      wrapper.append(label, button);
    }
  }
  updateReviewIndicators(host);
}

function confirmField(path) {
  const member = state.members[activeMember];
  if (!member.missing?.includes(path)) return false;
  member.missing = member.missing.filter((field) => field !== path);
  return true;
}

function clearReviewField(input) {
  const path = input.dataset.dungeonUnread;
  if (path === undefined) return;
  delete input.dataset.dungeonUnread;
  const descriptions = input
    .getAttribute('aria-describedby')
    .split(/\s+/)
    .filter((id) => id !== reviewNoteId);
  if (descriptions.length) input.setAttribute('aria-describedby', descriptions.join(' '));
  else input.removeAttribute('aria-describedby');
  const host = document.getElementById('dungeon-member');
  host.querySelector(`[data-dungeon-confirm="${path}"]`).remove();
  updateReviewIndicators(host);
}

function renderMember() {
  const host = document.getElementById('dungeon-member');
  rememberDetails(host);
  const member = state.members[activeMember];
  const buttons = state.members
    .map((member, i) => {
      const label = memberLabel(member, i);
      return `<button type="button" data-dungeon-member="${i}" aria-pressed="${i === activeMember}" class="${i === activeMember ? 'selected' : ''}">${esc(label)}<span class="dungeon-review-marker" aria-hidden="true"></span></button>`;
    })
    .join('');
  host.innerHTML = characterBuildPanel(language, {
    page: 'dungeon',
    importId: 'dungeon-import',
    statusId: 'dungeon-import-status',
    importLabel: text('导入游戏队伍', 'Import game party'),
    automatic: false,
    resetLabel: text('清空当前角色', 'Clear current character'),
    resetAllLabel: text('清空所有角色', 'Clear all characters'),
    content: `
  <div class="presets dungeon-roles" role="group" aria-label="${text('队伍成员', 'Party members')}">${buttons}</div>
  <p id="${reviewNoteId}" class="micro dungeon-import-review" hidden>${text('红色标记表示游戏数据未提供可用配置。可手动修改，或接受当前值。', 'Red marks indicate settings unavailable from the game. Edit them or accept the current values.')}</p>
  ${memberView().memberFields(member)}
  ${partyBuffs()}
  <p id="dungeon-save" class="save-note" role="status">${storageText()}</p>`,
  });
  restoreDetails(host);
  for (const input of host.querySelectorAll('[data-items]'))
    bindCharacterItem(input, language, (item) => commit(host, () => setMemberField(input, item)));
  showReviewFields(host, member);
  renderPartyImport();
}

subscribe((change) => {
  if (change.prices || change.market) renderCosts();
});

function finish(status) {
  worker?.terminate();
  worker = null;
  if (outcome) outcome.status = status;
  renderOutcome();
}

function invalidateOutcome() {
  if (outcome) outcome.stale = true;
  if (worker) finish('stopped');
}

export function leaveDungeon() {
  importGeneration++;
  importBusy = false;
  renderPartyImport();
  if (worker) finish('stopped');
}

function start() {
  const requestedSeed = enteredSeed();
  if (
    worker ||
    runsDraft !== null ||
    requestedSeed === null ||
    !validDungeonLineup(state) ||
    dungeonEquipmentIssues(state).length
  )
    return;
  const current = ++job;
  outcome = {
    runs: state.runs,
    zone: getZone(),
    status: 'running',
    tally: null,
    stale: false,
    members: state.members.map(({ name, role, path, build }) => {
      const brew = campBrews[0],
        tier = role === 'camp' ? build.brews[brew.kind] : -1;
      return { name, role, path, campDrink: tier >= 0 ? game.withRarity(brew.itemId, tier) : null };
    }),
  };
  try {
    const seed = requestedSeed ?? randomSimulationSeed();
    if (requestedSeed === undefined) {
      seedDraft = String(seed);
      document.getElementById('dungeon-seed').value = seedDraft;
    }
    outcome.seed = seed;
    const input = createDungeonJob(state, { job: current, seed });
    const task = new Worker(dungeonWorkerUrl);
    worker = task;
    task.onmessage = ({ data }) => {
      if (task !== worker || data.job !== current) return;
      outcome.tally = data.tally;
      outcome.observation = data.observation;
      if (data.done)
        finish(data.tally.runs === input.runs && data.tally.seats === input.runs * 5 ? 'done' : 'rejected');
      else renderOutcome();
    };
    task.onerror = task.onmessageerror = () => {
      if (task === worker) finish('error');
    };
    task.postMessage(input);
  } catch (error) {
    console.error(error);
    finish('error');
  }
  renderOutcome();
}

function commit(host, edit, { refresh = true, persist = true } = {}) {
  edit();
  state = normalizeDungeon(state);
  if (persist) save();
  refreshCheck();
  invalidateOutcome();
  if (refresh) {
    const focused = document.activeElement;
    const selector = focused?.dataset.dungeonField
      ? `[data-dungeon-field="${focused.dataset.dungeonField}"]`
      : focused?.dataset.dungeonGear
        ? `[data-dungeon-gear="${focused.dataset.dungeonGear}"]`
        : focused?.dataset.dungeonStyle
          ? `[data-dungeon-style="${focused.dataset.dungeonStyle}"]`
          : ['dungeon-reset', 'dungeon-reset-all', 'dungeon-import'].includes(focused?.id)
            ? '#' + focused.id
            : null;
    renderMember();
    if (selector) host.querySelector(selector)?.focus({ preventScroll: true });
  } else document.getElementById('dungeon-save').textContent = storageText();
  renderOutcome();
}

function setMemberField(input, value = input.value) {
  const member = state.members[activeMember],
    path = reviewField(input);
  confirmField(path);
  if (path === 'food.id') {
    member.food = value.id ? value : null;
    return;
  }
  const keys = path.split('.'),
    key = keys.pop(),
    owner = keys.reduce((target, part) => target[part], member);
  if (['role', 'path', 'dust'].includes(key)) {
    owner[key] = value || null;
    return;
  }
  if (input.type === 'checkbox') {
    owner[key] = input.checked;
    return;
  }
  if (input.dataset.dungeonGear && key === 'id') {
    if (member.role !== 'camp' && owner.id !== value.id) {
      if (gearRelicLimit(value.id)) owner.relics = 1;
      else delete owner.relics;
    }
    Object.assign(owner, value);
  } else
    owner[key] = path.startsWith('zonePotion.') || path === 'build.blessing' ? value === '1' : Number(value);
}

function numberEdit(host, input, normalizeInput) {
  const key = input.dataset.dungeonField,
    gear = input.dataset.dungeonGear;
  if (!key && !gear) return;
  const path = key ?? `build.${gear}`;
  const relicSlot = gear?.endsWith('.relics') ? gear.split('.')[1] : null;
  const valid = Number.isFinite(input.valueAsNumber) && (relicSlot || input.checkValidity());
  const next =
    valid && relicSlot
      ? manualGearRelics(state.members[activeMember].build.gear[relicSlot].id, input.valueAsNumber)
      : input.valueAsNumber;
  const value = () => path.split('.').reduce((current, part) => current?.[part], state.members[activeMember]);
  if (valid && next !== value()) {
    commit(host, () => setMemberField(input, relicSlot ? next : input.value), { refresh: false });
    clearReviewField(input);
    if (gear) {
      const slot = gear.split('.')[1];
      const member = state.members[activeMember];
      input.closest('.gear-row').querySelector('.gear-stats').textContent = memberView().gearNote(
        member,
        slot,
      );
      host.querySelector('#dungeon-member .character-outfit-effect').textContent =
        memberView().memberOutfitNote(member);
    } else if (input.closest('.character-bonus-field')) {
      const bonusPath = path === 'build.meals' ? 'perks.meals' : path.replace(/^build\.(?:manual\.)?/, '');
      updateCharacterBonusNote(input, 'dungeon', bonusPath, value(), language);
      if (bonusPath === 'perks.meals') {
        host.querySelector('#dungeon-food-healing-note').textContent = dungeonFoodNote(
          state.members[activeMember],
          language,
        );
      }
      if (bonusPath === 'perks.pockets') {
        const member = state.members[activeMember];
        const keepFree = host.querySelector('[data-dungeon-field="foodKeepFree"]');
        keepFree.max = dungeonFoodKeepFreeLimit(member);
        keepFree.value = member.foodKeepFree;
      }
    }
  }
  if (normalizeInput) input.value = value() ?? '';
}

function editRuns(host, input) {
  const valid = input.checkValidity();
  runsDraft = valid ? null : input.value;
  input.setAttribute('aria-invalid', String(!valid));
  document.getElementById('dungeon-runs-error').hidden = valid;
  if (valid && input.valueAsNumber !== state.runs)
    commit(
      host,
      () => {
        state.runs = input.valueAsNumber;
      },
      { refresh: false },
    );
  else renderOutcome();
}

function editWorldRarity(host, input, normalizeInput) {
  const value = input.valueAsNumber;
  if (Number.isFinite(value) && input.checkValidity() && value !== state.worldRarity) {
    commit(
      host,
      () => {
        state.worldRarity = value;
      },
      { refresh: false },
    );
  }
  if (normalizeInput) input.value = state.worldRarity;
}

function enteredSeed() {
  const value = seedDraft.trim();
  if (!value) return undefined;
  const seed = Number(value);
  return /^\d+$/.test(value) && seed <= 0xffffffff ? seed : null;
}

function editSeed(input) {
  seedDraft = input.value;
  const seed = enteredSeed();
  input.setAttribute('aria-invalid', String(seed === null));
  document.getElementById('dungeon-seed-error').hidden = seed !== null;
  if (seed != null && outcome && seed !== outcome.seed) invalidateOutcome();
  renderOutcome();
}

function renderSettings() {
  const host = document.getElementById('dungeon-settings');
  host.innerHTML = `
 <div class="panel-heading configuration-heading"><h2 id="dungeon-title">${text('地牢模拟', 'Dungeon simulation')}</h2></div>
 <div class="dungeon-simulation-fields">
  <div>
   <label class="potion"><span>${text('模拟次数', 'Runs')}</span>
    <input id="dungeon-runs" data-dungeon-field="runs" type="number" required min="1" max="${dungeonMaxRuns}" step="1"
     value="${esc(runsDraft ?? state.runs)}" aria-invalid="${runsDraft !== null}" aria-describedby="dungeon-runs-error">
   </label>
   <p id="dungeon-runs-error" class="micro" role="status" ${runsDraft === null ? 'hidden' : ''}>${text(`请输入 1 至 ${dungeonMaxRuns} 的整数。`, `Enter an integer from 1 to ${dungeonMaxRuns}.`)}</p>
  </div>
  <div>
   <label class="potion"><span>${text('随机种子', 'Random seed')}</span>
    <input id="dungeon-seed" type="text" inputmode="numeric" autocomplete="off" value="${esc(seedDraft)}"
     placeholder="${text('自动生成', 'Auto')}" aria-invalid="${enteredSeed() === null}" aria-describedby="dungeon-seed-error">
   </label>
   <p id="dungeon-seed-error" class="micro" role="status" ${enteredSeed() === null ? '' : 'hidden'}>${text('请输入 0 至 4294967295 的整数。', 'Enter an integer from 0 to 4294967295.')}</p>
  </div>
 </div>
 <div class="import-actions">
  <button type="button" id="dungeon-start" class="secondary">${text('开始模拟', 'Simulate')}</button>
  <button type="button" id="dungeon-stop" class="secondary">${text('停止', 'Stop')}</button>
 </div>
 <progress id="dungeon-progress" aria-label="${text('地牢模拟进度', 'Dungeon simulation progress')}" hidden></progress>
 <p id="dungeon-progress-text" class="micro" role="status"></p>
 <div role="status"><ul id="dungeon-equipment-error" class="micro" hidden></ul></div>`;
}

export function renderDungeon(nextLanguage) {
  language = nextLanguage;
  load();
  const host = document.getElementById('dungeon-content');
  if (!host) return;
  host.innerHTML = `<div class="results">
  ${pageHeading('dungeon', language)}
  <div class="presets gather-skills boss-picker" id="dungeon-zone-picker" role="group" aria-label="${text('地下城', 'Dungeon')}">
   ${game.dungeonZones
     .map((zone) => {
       const selected = zone.id === state.zone;
       return `<button type="button" data-dungeon-zone="${zone.id}" class="${selected ? 'selected' : ''}" aria-pressed="${selected}">
     <span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${zoneIcons[zone.id] ?? ''}</svg></span>${title(zone)}
    </button>`;
     })
     .join('')}
  </div>
  <div id="dungeon-member"></div>
  <details id="dungeon-check" class="panel config simulation-disclosure character-build"></details>
  <section id="dungeon-settings" class="panel config simulation-config" aria-labelledby="dungeon-title"></section>
  <section class="panel enemies" aria-labelledby="dungeon-result-title">
   <div class="enemies-heading"><h2 id="dungeon-result-title">${text('模拟结果', 'Simulation results')}</h2></div>
   <div id="dungeon-outcome"></div>
  </section>
  <section id="dungeon-profit" class="panel enemies" aria-labelledby="dungeon-cost-title">
   <div class="enemies-heading simulation-heading result-panel-heading"><h2 id="dungeon-cost-title">${text('收益估算', 'Profit estimate')}</h2>${resultSettings('dungeon', language)}</div>
   <div class="dungeon-profit-options">
    ${select('keyTier', text('开箱钥匙品质', 'Chest key rarity'), rarityOptions(), state.keyTier)}
   </div>
   <div id="dungeon-costs"></div>
  </section>
 </div>`;
  const panel = host.querySelector('#dungeon-check');
  refreshCheck = mountPartyCheck(panel, () => state, { text, name, itemName, rarityOptions, memberLabel });

  bindResultSettings('dungeon', null, renderCosts);
  renderSettings();
  renderMember();
  renderOutcome();
  host.onclick = (event) => {
    const el = event.target.closest('button');
    if (!el) return;
    if (el.dataset.dungeonZone) {
      const zone = Number(el.dataset.dungeonZone);
      if (zone === state.zone) return;
      commit(host, () => {
        state.zone = zone;
      });
      for (const button of host.querySelectorAll('[data-dungeon-zone]')) {
        const selected = button === el;
        button.classList.toggle('selected', selected);
        button.setAttribute('aria-pressed', String(selected));
      }
      return;
    }
    if (el.id === 'dungeon-import') void readParty();
    if (el.id === 'dungeon-start') start();
    if (el.id === 'dungeon-stop') finish('stopped');
    if (el.dataset.dungeonMember !== undefined) {
      activeMember = Number(el.dataset.dungeonMember);
      renderMember();
      host.querySelector(`[data-dungeon-member="${activeMember}"]`).focus({ preventScroll: true });
    }
    if (el.dataset.dungeonConfirm) {
      const path = el.dataset.dungeonConfirm;
      if (confirmField(path)) {
        state = normalizeDungeon(state);
        save();
        refreshCheck();
        renderMember();
        const fields = host.querySelectorAll(
          '#dungeon-member [data-dungeon-field], #dungeon-member [data-dungeon-gear]',
        );
        Array.from(fields)
          .find((input) => reviewField(input) === path)
          ?.focus({ preventScroll: true });
      }
    }
    if (el.dataset.dungeonStyle)
      commit(host, () => {
        const member = state.members[activeMember];
        member.build = selectStyle(member.build, el.dataset.dungeonStyle);
      });
    if (el.id === 'dungeon-reset' || el.id === 'dungeon-reset-all')
      commit(host, () => {
        state.members = state.members.map((member, index) =>
          el.id === 'dungeon-reset-all' || index === activeMember
            ? resetDungeonMember(member.role, member.path)
            : member,
        );
      });
  };
  host.oninput = ({ target }) => {
    if (target.id === 'dungeon-seed') editSeed(target);
    else if (target.id === 'dungeon-runs') editRuns(host, target);
    else if (target.id === 'dungeon-world-rarity') editWorldRarity(host, target, false);
    else if (target.type === 'number') numberEdit(host, target, false);
  };
  host.onchange = ({ target }) => {
    if (target.dataset.itemId !== undefined) return;
    if (target.id === 'dungeon-world-rarity') return editWorldRarity(host, target, true);
    const key = target.dataset.dungeonField;
    if (key === 'runs') {
      if (runsDraft === null) target.value = state.runs;
      return;
    }
    if (key === 'keyTier') {
      state.keyTier = Number(target.value);
      save();
      document.getElementById('dungeon-save').textContent = storageText();
      renderCosts();
      return;
    }
    if (!key && !target.dataset.dungeonGear) return;
    if (target.type === 'number') numberEdit(host, target, true);
    else commit(host, () => setMemberField(target));
  };
}

function memberView() {
  return memberPanel({
    select,
    text,
    state,
    activeMember,
    pathNames,
    named,
    language,
    itemName,
    empty,
    group,
    grid,
    getZone,
    name,
    levelField,
  });
}
function resultsView() {
  return outcomeView({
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
  });
}
function renderOutcome() {
  resultsView().renderOutcome();
}
function renderCosts() {
  resultsView().renderCosts();
}
