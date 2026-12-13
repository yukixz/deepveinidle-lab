import { compactRarityLabel, compactSelectLabel } from '../../components/character-bonus-fields.js';
import {
  characterGroup,
  characterOptions,
  escapeCharacterText as esc,
} from '../../components/character-build.js';
import { checkFields, checkParty } from './dungeon-check.js';

const storageKey = 'dvi-dungeon-check-v1';

export function mountPartyCheck(panel, getState, labels) {
  const { text, memberLabel } = labels;
  const roles = [
    ['front', text('前排', 'Front')],
    ['back', text('后排', 'Back')],
    ['camp', text('后勤', 'Camp')],
  ];
  const fields = Object.fromEntries(roles.map(([role]) => [role, checkFields(role, labels)]));
  panel.innerHTML = `<summary>${text('一键检查', 'Party check')} <span role="status" class="micro"></span></summary>
 <p role="alert" hidden></p>
 <p class="micro" id="check-migration" hidden></p>
 <div id="check-results"></div>
 <p class="micro">${text('「不限」跳过该项。稀有度和等级为最低要求，选择药剂或补给即要求携带。修改自动保存。', '“Any” skips the check. Rarities and levels are minimums. Selected potions and supplies are required. Changes save automatically.')}</p>
 <div id="check-fields" class="character-build-fields"></div>`;
  const rules = {};
  const warning = panel.querySelector('[role=alert]');
  const review = new Map();
  const legacy = {};
  const migration = panel.querySelector('#check-migration');
  function showReview() {
    migration.hidden = !review.size;
    migration.textContent =
      text('原建筑等级要求不一致，请重新设置：', 'Different building requirements. Set a new minimum for: ') +
      [...review.values()].join(' / ');
  }
  let readError = false;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Invalid rules');
    for (const [role, roleLabel] of roles)
      for (const field of fields[role]) {
        let value = saved[field.key];
        if (field.legacyKeys && value === undefined) {
          const previous = new Set(field.legacyKeys.map((key) => saved[key]));
          if (previous.size > 1) {
            review.set(field.key, roleLabel);
            for (const old of field.legacyKeys) legacy[old] = saved[old];
            continue;
          }
          value = previous.values().next().value;
        }
        if (value === undefined) continue;
        const valid = field.max
          ? Number.isInteger(value) && value > 0 && value <= field.max
          : field.choices.some(([id]) => id === value);
        if (!valid || (field.path === 'food.tier' && !rules[role + '.food.id'])) {
          readError = true;
          continue;
        }
        rules[field.key] = value;
      }
  } catch {
    readError = true;
  }
  if (readError) {
    warning.hidden = false;
    warning.textContent = text(
      '部分规则无法读取，请核对后重新设置。',
      'Could not read all rules. Review your settings.',
    );
  }
  showReview();
  const form = panel.querySelector('#check-fields');
  const result = panel.querySelector('#check-results');
  const status = panel.querySelector('[role=status]');
  const any = text('不限', 'Any');
  function ruleSelect(field, disabled = false) {
    const options = characterOptions([['', any], ...field.choices], rules[field.key] ?? '');
    return `<select id="check-${esc(field.key)}" data-rule="${esc(field.key)}" aria-label="${esc(field.label)}" ${disabled ? 'disabled' : ''}>${options}</select>`;
  }
  function renderFields(role) {
    const groups = new Map();
    const food = fields[role].find((f) => f.path === 'food.id');
    const tier = fields[role].find((f) => f.path === 'food.tier');
    const compact = text('', compactSelectLabel(compactRarityLabel(rules[tier.key]) ?? any));
    const foodRow = `<div class="character-field-grid character-food-fields"><div class="character-food-choice"><label for="check-${esc(food.key)}">${esc(food.label)}</label>${ruleSelect(food)}<span class="compact-food-select">${ruleSelect(tier, !rules[food.key])}${compact}</span></div></div>`;
    for (const field of fields[role]) {
      if (field === food || field === tier) continue;
      const label = `<span>${esc(field.label)}</span>`;
      const control = field.max
        ? `<label class="number-field">${label}<input type="number" data-rule="${esc(field.key)}" min="0" max="${field.max}" step="1" placeholder="${any}" value="${rules[field.key] ?? ''}"></label>`
        : `<label class="potion">${label}${ruleSelect(field)}</label>`;
      groups.set(field.group, (groups.get(field.group) ?? '') + `<div>${control}</div>`);
    }
    const prefix = 'check-' + role + '-';
    return `<div class="character-groups">${characterGroup(prefix + 'food', food.group, foodRow)}${Array.from(
      groups,
      ([title, controls], i) =>
        characterGroup(
          prefix + i,
          title,
          `<div class="character-field-grid${title === text('药剂', 'Potions') ? ' character-potions' : ''}">${controls}</div>`,
        ),
    ).join('')}</div>`;
  }
  function report() {
    const state = getState();
    result.replaceChildren();
    const { checked, issues } = checkParty(state, fields, rules);
    if (!issues.length) {
      if (readError) status.textContent = text('规则待核对', 'Review rules');
      else if (review.size) status.textContent = text('家园规则待核对', 'Review home rules');
      else if (checked)
        status.textContent = text(`全部通过（${checked} 项）`, `All ${checked} checks passed.`);
      else
        status.textContent = Object.keys(rules).length
          ? text('当前队伍无适用规则。', 'No applicable rules.')
          : text('请先设置检查规则。', 'Choose rules to check.');
      return;
    }
    const headers = [
      text('角色名', 'Character'),
      text('检查项', 'Setting'),
      text('当前配置', 'Current'),
      text('要求', 'Required'),
    ];
    status.textContent = text(`需处理 ${issues.length} 项`, `${issues.length} to review`);
    result.innerHTML = `<table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${issues
      .map(({ index, label, current, pending, required }) => {
        const value = (current ?? text('无', 'None')) + (pending ? text('（待核对）', ' (Unverified)') : '');
        return (
          '<tr>' +
          [memberLabel(state.members[index], index), label, value, required]
            .map((v) => `<td>${esc(v)}</td>`)
            .join('') +
          '</tr>'
        );
      })
      .join('')}</tbody></table>`;
  }

  form.addEventListener('focusout', ({ target }) => {
    if (target.type === 'number') target.value = rules[target.dataset.rule] ?? '';
  });
  form.oninput = ({ target }) => {
    const key = target.dataset.rule;
    const role = key.split('.')[0];
    const field = fields[role].find((f) => f.key === key);
    if (target.type === 'number') {
      if (!target.validity.valid) return;
      if (target.valueAsNumber > 0) rules[key] = target.valueAsNumber;
      else delete rules[key];
    } else if (!target.value) delete rules[key];
    else rules[key] = field.choices.find(([id]) => String(id) === target.value)[0];
    if (field.path?.startsWith('food.')) {
      const tierKey = role + '.food.tier';
      const tier = form.querySelector('[data-rule="' + tierKey + '"]');
      tier.disabled = !rules[role + '.food.id'];
      if (tier.disabled) {
        delete rules[tierKey];
        tier.value = '';
      }
      const compact = tier.nextElementSibling;
      if (compact) compact.textContent = compactRarityLabel(rules[tierKey]) ?? any;
    }
    if (review.delete(key)) {
      for (const old of field.legacyKeys) delete legacy[old];
      showReview();
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...legacy, ...rules }));
      readError = false;
      warning.hidden = true;
    } catch {
      warning.hidden = false;
      warning.textContent = text(
        '保存失败，重新加载后修改会丢失。',
        'Save failed. Changes will be lost on reload.',
      );
    }
    report();
  };
  form.innerHTML = roles
    .map(([role, label]) => characterGroup('check-' + role, label, renderFields(role), false))
    .join('');
  report();
  return report;
}
