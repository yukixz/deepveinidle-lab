import {
  characterEquipmentOptions,
  characterLimits,
  createCharacterContext,
  decodeEquipment,
  encodeEquipment,
  equipmentCanEnhance,
  equipmentEnhancementLimit,
  isGatheringSkill,
  masteryKeys,
  normalizeCharacter,
  potionKinds,
  roomsFor,
  sharedEquipmentSlots,
  toolSlots,
  validEquipmentTiers,
} from './boss-feed-character.js';
import * as game from '../../upstream.js';
import { bossText, escape } from './boss-feed-copy.js';
import { translatedName } from '../../core/i18n.js';
import { bonusPercent, formatCardNumber, formatPercent } from '../../utils/number-format.js';
import {
  outfitEffectsNote,
  outfitPiece,
  packmasterEffectsNote,
  veinBlessingNote,
  workOutfitNote,
} from '../../shared/work/work-config-effects.js';
import { potionEffectNote } from '../../shared/character/potion-effects.js';
import {
  characterGearRow,
  workGearLabel,
  workSkillIcon,
  characterRarityOptions,
} from '../../components/character-build.js';
import { characterBonusNote, compactRarityLabel } from '../../components/character-bonus-fields.js';

const { bossFeedRules, item, potions } = game;
const potionOptions = potionKinds
  .filter((kind) => kind !== 'bosskeeper')
  .map((kind) => [kind, item(potions.find((potion) => potion.kind === kind).itemId).name]);

export function renderBossAttributes(host, config, boss, language) {
  const { text: t, skill } = bossText(language);
  const ctx = createCharacterContext(config);
  const bonus = (value) => formatPercent(value - 1, language, { signed: true });
  const gatherSpeedLabel = t('采集速度加成', 'Gather speed bonus');
  const craftSpeedLabel = t('制造速度加成', 'Craft speed bonus');
  const stat = (label, value, primary = false) =>
    `<div class="stat${primary ? ' primary' : ''}"><span>${escape(label)}</span><strong>${escape(value)}</strong></div>`;
  host.innerHTML = boss.skills
    .map((key) => {
      const values = ctx.summarize(key);
      const skillLabel = skill(key);
      const items = boss.classes
        .filter((category) => category.skill === key)
        .flatMap((category) => category.items);
      const raw = items.some((id) => bossFeedRules.feedRecipe(id)?.inputs?.length === 0);
      const processed = items.some((id) => bossFeedRules.feedRecipe(id)?.inputs?.length > 0);
      const mixed = raw && processed && values.rawXpMultiplier !== values.processedXpMultiplier;
      const xpLabel = t('经验加成', 'XP bonus');
      const xp = mixed
        ? `<div class="stat"><span>${xpLabel}</span>
          <strong>${escape(bonus(values.rawXpMultiplier))} <small>${t('采集品', 'Raw items')}</small></strong>
          <strong>${escape(bonus(values.processedXpMultiplier))} <small>${t('加工品', 'Processed items')}</small></strong>
        </div>`
        : stat(xpLabel, bonus(raw ? values.rawXpMultiplier : values.processedXpMultiplier));
      return `<div class="stats" role="group" aria-label="${escape(skillLabel)}">
      ${stat(t(`${skillLabel}等级`, `${skillLabel} level`), formatCardNumber(values.level, language, 0), true)}
      ${stat(isGatheringSkill(key) ? gatherSpeedLabel : craftSpeedLabel, bonus(values.speedMultiplier))}
      ${values.productionSpeed !== values.speedMultiplier ? stat(craftSpeedLabel, bonus(values.productionSpeed)) : ''}
      ${xp}
      ${stat(t('移动速度', 'Movement speed'), formatPercent(values.strideSpeed / 1000, language))}
    </div>`;
    })
    .join('');
}

export function renderCharacterPanel(host, { config, boss, language, onChange }) {
  const { text: t, skill } = bossText(language);
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  let state = config;
  const open = new Map([...host.querySelectorAll('details')].map((node) => [node.id, node.open]));
  const fields = document.createDocumentFragment();
  const loadout = element('div', '', 'character-loadout');
  const groups = element('div', '', 'character-groups');
  const notes = [];
  const percent = (value) => bonusPercent(value, language);

  function refreshNotes() {
    const context = createCharacterContext(state);
    for (const [note, describe] of notes) note.textContent = describe(context);
  }

  function edit(mutate) {
    const next = structuredClone(state);
    mutate(next);
    next.source = 'manual';
    next.capturedAt = null;
    next.measuredSkills = [];
    state = normalizeCharacter(next);
    refreshNotes();
    onChange(state);
  }

  function effectNote(describe, className = 'micro', tag = 'p') {
    const note = element(tag, '', className);
    note.id = 'boss-feed-config-note-' + notes.length;
    notes.push([note, describe]);
    return note;
  }

  function withNote(control, describe) {
    const wrapper = element('div');
    const note = effectNote(describe);
    control.querySelector('input,select').setAttribute('aria-describedby', note.id);
    wrapper.append(control, note);
    return wrapper;
  }

  function labeled(name, input, className = 'number-field') {
    const wrapper = element('label', '', className);
    wrapper.append(element('span', name), input);
    return wrapper;
  }

  function numberInput(current, max, update, { min = 0, step = 1, live = false } = {}) {
    const input = element('input');
    input.type = 'number';
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = current;
    bindNumber(input, update, live);
    return input;
  }

  function bindNumber(input, update, live = false) {
    let current = input.valueAsNumber;
    const commit = () => {
      if (!input.validity.valid || input.value === '') return false;
      if (input.valueAsNumber !== current) {
        current = input.valueAsNumber;
        update(current);
      }
      return true;
    };
    if (live) input.addEventListener('input', commit);
    input.addEventListener('change', () => {
      if (!commit()) input.value = current;
    });
  }

  function numeric(name, current, max, update, options) {
    const input = numberInput(current, max, update, options);
    if (!options?.percentage) return labeled(name, input);
    input.setAttribute('aria-label', `${name} (%)`);
    const wrapper = element('span', '', 'percentage-input');
    wrapper.append(input);
    return labeled(name, wrapper);
  }

  function checkbox(name, value, update) {
    const input = element('input');
    input.type = 'checkbox';
    input.checked = value;
    input.addEventListener('change', () => update(input.checked));
    const label = element('label', '', 'check');
    label.append(element('span', name), input);
    return label;
  }

  function selectInput(values, current, update) {
    const input = element('select');
    input.className = 'character-rarity';
    for (const [value, label] of values) {
      const option = element('option', label);
      option.value = value;
      input.append(option);
    }
    input.value = current;
    input.addEventListener('change', () => update(Number(input.value)));
    return input;
  }

  function select(name, values, current, update, className) {
    return labeled(name, selectInput(values, current, update), className);
  }

  function gearField(slot, toolSkill) {
    const label = workGearLabel(slot, language);
    const empty = t('无', 'None');
    const choices = [
      [0, empty],
      ...characterEquipmentOptions(slot).map((item) => [item.id, translatedName(item.name, language)]),
    ];
    const note = effectNote(
      (context) => {
        if (!state.equipment[slot]) return '—';
        const actor = context.actorFor(toolSkill ?? boss.skills[0]);
        if (toolSkill)
          return (
            t('工具速度', 'Tool speed') + ' ' + percent(bossFeedRules.workSpeed(actor, toolSkill).tool - 1)
          );
        if (slot === 'mount')
          return t('移动速度', 'Movement speed') + ' ' + percent(bossFeedRules.mountStride(actor) / 1000 - 1);
        if (slot === 'earring')
          return (
            t('投喂点数', 'Feeding points') +
            ' ' +
            percent(game.worldEarringBonus(actor.equipment, 'bosskeeper'))
          );
        if (slot === 'body' && game.baseItemId(actor.equipment.body ?? 0) === game.packmasterCoatId)
          return packmasterEffectsNote(actor.equipment, language);
        if (slot === 'shield') {
          return (
            t('技能速度', 'Skill speed') +
            ' · ' +
            boss.skills
              .map((key) => skill(key) + ' ' + percent(bossFeedRules.sideSkillBonus(actor.equipment, key)))
              .join(' · ')
          );
        }
        const contribution = bossFeedRules.outfitContribution(outfitPiece(actor.equipment, slot), boss.key);
        return (
          workOutfitNote(actor.equipment, boss.skills[0], language, slot) +
          ' · ' +
          t('本件投喂贡献', 'Piece feeding contribution') +
          ' ' +
          percent(contribution)
        );
      },
      'gear-stats',
      'small',
    );
    const template = element('template');
    function draw() {
      const { base, tier, plus } = decodeEquipment(state.equipment[slot]);
      const update = (id, quality, plus) =>
        edit((next) => (next.equipment[slot] = encodeEquipment(id, quality, plus)));
      const availableTiers = validEquipmentTiers(base);
      template.innerHTML = characterGearRow({
        language,
        attribute: 'data-boss-gear',
        slot,
        label,
        value: { id: base, tier, plus },
        choices,
        selectionTitle: base ? translatedName(item(base).name, language) : empty,
        maxPlus: equipmentEnhancementLimit(base),
        canEnhance: equipmentCanEnhance(base),
        hasRarity: availableTiers.length > 1,
        availableTiers,
        note: '',
      });
      const row = template.content.firstElementChild;
      const [equipment, quality, enhance] = row.querySelectorAll('[data-boss-gear]');
      const compact = row.querySelector('.compact-select-label');
      equipment.addEventListener('change', () => {
        update(Number(equipment.value), 0, 0);
        const next = draw();
        row.replaceWith(next);
        next.querySelector('select').focus();
      });
      quality.addEventListener('change', () => {
        const tier = Number(quality.value);
        update(base, tier, decodeEquipment(state.equipment[slot]).plus);
        if (compact) compact.textContent = compactRarityLabel(tier);
      });
      bindNumber(enhance, (value) => update(base, Number(quality.value), value));
      for (const field of [equipment, quality, enhance]) field.setAttribute('aria-describedby', note.id);
      row.querySelector('.gear-stats').replaceWith(note);
      return row;
    }
    return draw();
  }

  function section(id, title, controls, className = 'character-field-grid') {
    const detail = element('details', '', 'config-detail');
    detail.id = `boss-feed-character-${id}`;
    detail.open = open.get(detail.id) ?? (id !== 'perks' && id !== 'other');
    const group = element('div', '', className);
    group.append(...controls);
    detail.append(element('summary', title), group);
    (id === 'equipment' ? loadout : groups).append(detail);
    return detail;
  }

  const levels = element('div', '', 'character-levels');
  levels.id = 'boss-feed-character-skills';
  const skillGroup = element('div', '', 'presets character-skills gather-skills');
  skillGroup.setAttribute('role', 'group');
  skillGroup.setAttribute('aria-label', t('技能与等级', 'Skills and levels'));
  for (const key of boss.skills) {
    const pair = element('div', '', 'character-skill');
    const label = element('div', skill(key), 'character-skill-label selected');
    label.insertAdjacentHTML('afterbegin', workSkillIcon(key));
    pair.append(
      label,
      numeric(
        skill(key),
        state.levels[key],
        characterLimits.level,
        (value) => edit((next) => (next.levels[key] = value)),
        { min: 1 },
      ),
    );
    skillGroup.append(pair);
  }
  levels.append(skillGroup);
  const equipment = section(
    'equipment',
    t('工具与装备', 'Tools & equipment'),
    [
      ...boss.skills.map((key) => gearField(toolSlots[key], key)),
      ...sharedEquipmentSlots.map((slot) => gearField(slot)),
    ],
    'character-equipment',
  );
  equipment.append(
    effectNote(
      () =>
        outfitEffectsNote(
          [
            [t('经验', 'XP'), game.outfitXpBonus(state.equipment, boss.skills[0])],
            [
              t('投喂贡献', 'Feeding contribution'),
              bossFeedRules.outfitContribution(state.equipment, boss.key),
            ],
          ],
          language,
        ),
      'character-outfit-effect',
    ),
  );
  loadout.append(groups);
  fields.append(levels, loadout);
  section(
    'potions',
    t('药水', 'Potions'),
    [
      ...potionOptions.map(([kind, name]) =>
        withNote(
          select(
            translatedName(name, language),
            characterRarityOptions(language, t('未启用', 'Inactive')),
            state.brews[kind],
            (value) => edit((next) => (next.brews[kind] = value)),
            'potion',
          ),
          () =>
            potionEffectNote(kind, state.brews[kind], language) +
            (kind === 'gatherer' ? t(' · 适用于采集品投喂', ' · Applies to feeding gathered items') : ''),
        ),
      ),
      withNote(
        checkbox(
          translatedName(item(game.bosskeeperTonicId).name, language),
          state.brews.bosskeeper === 0,
          (enabled) => edit((next) => (next.brews.bosskeeper = enabled ? 0 : -1)),
        ),
        () =>
          t('启用时投喂贡献', 'Feeding contribution when enabled') +
          ' ' +
          percent(game.bosskeeperTonicContribution),
      ),
      element(
        'p',
        t(
          '普通药水按路线总耗时摊销。饲首者补剂按实际投喂工时每小时一瓶，向上取整。',
          'Ordinary potions are prorated over the full route. Bosskeeper Tonic is charged per hour of active feeding, rounded up to whole bottles.',
        ),
        'micro boss-group-note',
      ),
    ],
    'character-field-grid character-potions',
  );
  section(
    'masteries',
    t('精通', 'Masteries'),
    game.masteries
      .filter((entry) => masteryKeys.includes(entry.id))
      .map(({ id, name }) =>
        withNote(
          numeric(
            translatedName(name, language),
            state.masteries[id],
            characterLimits.mastery,
            (value) => edit((next) => (next.masteries[id] = value)),
            { live: true },
          ),
          () => characterBonusNote('boss-feed', `masteries.${id}`, state.masteries[id], language),
        ),
      ),
  );
  section(
    'home',
    t('家园', 'Home'),
    roomsFor(boss.skills).map((room) =>
      withNote(
        numeric(
          translatedName(room.name, language),
          state.house[room.id],
          room.maxLevel ?? characterLimits.house,
          (value) => edit((next) => (next.house[room.id] = value)),
          { live: true },
        ),
        () => characterBonusNote('boss-feed', `house.${room.id}`, state.house[room.id], language),
      ),
    ),
  );
  section(
    'perks',
    t('特权', 'Perks'),
    game.perks
      .filter(({ id }) => id === 'pockets' || id === 'quick')
      .map(({ id, name }) =>
        withNote(
          numeric(
            translatedName(name, language),
            state.perks[id],
            characterLimits[id],
            (value) => edit((next) => (next.perks[id] = value)),
            { live: true },
          ),
          () => characterBonusNote('boss-feed', `perks.${id}`, state.perks[id], language),
        ),
      ),
  );
  section('other', t('其它', 'Other'), [
    numeric(
      t('公会经验', 'Guild XP'),
      state.guildXp * 100,
      1e7,
      (value) => edit((next) => (next.guildXp = value / 100)),
      { step: 'any', percentage: true },
    ),
    numeric(
      t('世界增益经验', 'World buff XP'),
      state.worldXp * 100,
      1e7,
      (value) => edit((next) => (next.worldXp = value / 100)),
      { step: 'any', percentage: true },
    ),
    withNote(
      checkbox(t('矿脉祝福', 'Vein Blessing'), state.blessing, (value) =>
        edit((next) => (next.blessing = value)),
      ),
      () => veinBlessingNote(language),
    ),
    withNote(
      checkbox(t('当前首领印记', 'Current boss mark'), state.bossMarks.includes(boss.id), (value) =>
        edit((next) => {
          next.bossMarks = next.bossMarks.filter((id) => id !== boss.id);
          if (value) next.bossMarks.push(boss.id);
        }),
      ),
      () =>
        t('启用时投喂点数', 'Feeding points when enabled') +
        ' ×' +
        formatCardNumber(bossFeedRules.markMultiplier, language),
    ),
  ]);
  refreshNotes();
  host.replaceChildren(fields);
}
