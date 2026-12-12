import { monsterKey } from '../../shared/combat/enemy-selection.js';
import { combatPerks } from '../../shared/combat/combat-options.js';
import { simulationHoursField } from '../../components/simulation-hours-control.js';
import {
  characterBonusField,
  characterFieldWithNote,
  compactSelectLabel,
} from '../../components/character-bonus-fields.js';
import { characterFoodThreshold, characterGroup } from '../../components/character-build.js';
import { game } from '../../shared/combat/model.js';
export function manualControls(state, { language, number, options, esc, name }) {
  const m = state.manual,
    zh = language === 'zh',
    label = (a, b) => (zh ? a : b);
  const n = (path, a, b, max = 1e7, min = 0, step = 1) =>
    number(
      'manual.' + path,
      label(a, b),
      path.split('.').reduce((v, k) => v[k], m),
      max,
      min,
      step,
    );
  const check = (path, a, b) =>
    `<label class="check"><span>${esc(label(a, b))}</span><input type="checkbox" data-path="manual.${path}" ${path.split('.').reduce((v, k) => v[k], m) ? 'checked' : ''}></label>`;
  const select = (path, a, b, choices, compactLabel) => {
    const field = `<select data-path="manual.${path}" aria-label="${label(a, b)}">${options(choices, m[path])}</select>`;
    return `<label class="potion"><span>${label(a, b)}</span>${compactLabel ? `<span class="compact-food-select">${field}${compactSelectLabel(compactLabel)}</span>` : field}</label>`;
  };
  const food =
    select(
      'foodPerTrip',
      '每趟携带',
      'Food per trip',
      [
        [5, '5'],
        [10, '10'],
        [20, '20'],
        [-2, label('留一格', 'Leave one slot')],
        [-1, label('满包', 'Full inventory')],
      ],
      zh ? '' : ({ '-2': 'Keep 1', '-1': 'Full' }[m.foodPerTrip] ?? String(m.foodPerTrip)),
    ) + characterFoodThreshold(language, 'data-path="eatAt"', state.eatAt);
  const perks = characterGroup(
    'perk-settings',
    label('特权', 'Perks'),
    `<div class="character-field-grid">${combatPerks
      .map((p) =>
        characterBonusField(
          'combat',
          `perks.${p.id}`,
          name(p.name),
          p.id === 'meals' ? state.meals : m.perks[p.id],
          language,
        ),
      )
      .join('')}</div>`,
    false,
  );
  const hot = `<label class="potion"><span>${label('热门加成', 'Hot bonuses')}</span><select data-path="manual.hotSetting" aria-label="${label('热门加成', 'Hot bonuses')}">${options(
    [
      ['game', label('沿用游戏设置', 'Use game settings')],
      ['current', label('按照当前时间', 'Use current time')],
      ['off', label('不计入', 'Exclude')],
    ],
    m.hotSetting,
  )}</select></label><div id="combat-hot-schedule"></div>`;
  const other =
    perks +
    characterGroup(
      'other-settings',
      label('其它', 'Other'),
      `<div class="character-field-grid">
  ${n('guildXp', '公会经验 (%)', 'Guild XP (%)', 1e7, 0, 0.1)}
  ${n('weeklyXp', '世界增益经验 (%)', 'World buff XP (%)', 1e7, 0, 0.1)}
  ${n('worldRarity', '世界增益稀有发现 (%)', 'World buff rare finds (%)', 1e7, 0, 0.1)}
  ${characterFieldWithNote(check('blessing', '矿脉祝福', 'Vein Blessing'), label('经验 +5% · 稀有度 +10% · 无限仓库', 'XP +5% · Rarity +10% · Unlimited storage'))}
  ${characterFieldWithNote(check('ironman', '铁人模式', 'Ironman'), label('不掉落坐骑', 'No mount drops'))}
 </div>`,
      false,
    );

  const duration = simulationHoursField(language, m.simulationHours, 'data-path', 'manual.simulationHours');
  const enemyOptions = [
    ['all', label('全部', 'All')],
    ...[...game.monsters].sort((a, b) => b.level - a.level).map((m) => [monsterKey(m), name(m.name)]),
  ];
  const enemies = `<select data-path="manual.enemySelection" aria-label="${label('敌人', 'Enemies')}">${options(enemyOptions, m.enemySelection)}</select>`;
  const simulation = `<div id="simulation-settings">${duration + hot}</div>`;
  return { food, other, enemies, simulation };
}
