import { levelXp, maxLevel, tickMs } from '../upstream.js';
import { validWorkXp } from '../shared/work/work-import.js';
import { bindDialogBackdrop } from './dialog-backdrop.js';

let dialog, opener;

const safeAmount = (value) =>
  Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : null;

export function defaultUpgradeLevel(level) {
  return Math.min(maxLevel, (Math.floor(level / 5) + 1) * 5);
}

export function estimateWorkUpgrade(result, currentXp, targetXp) {
  const { completed, xp, elapsedTicks, cost, profit } = result;
  const perAction =
    completed > 0
      ? [(elapsedTicks * tickMs) / 1000, cost, profit].map((value) => value / completed)
      : [null, null, null];
  if (currentXp === null || targetXp === null) return { perAction, count: null, totals: [null, null, null] };
  const remaining = Math.max(0, targetXp - currentXp);
  if (remaining === 0) return { perAction, count: 0, totals: [0, 0, 0] };
  if (!(xp > 0 && completed > 0)) return { perAction, count: null, totals: [null, null, null] };

  let count = Math.ceil(remaining / (xp / completed));
  if ([remaining, xp, completed].every(Number.isSafeInteger)) {
    const divisor = BigInt(xp);
    count = Number((BigInt(remaining) * BigInt(completed) + divisor - 1n) / divisor);
  }
  if (!Number.isSafeInteger(count))
    return { perAction, count: null, totals: [null, null, null], overflow: true };
  const totals = perAction.map((value) => safeAmount(count * value));
  return { perAction, count, totals, overflow: totals.includes(null) };
}

export function workUpgradeCell(key, text, enabled) {
  return `<td><button type="button" class="secondary work-upgrade-button" data-work-upgrade="${key}" aria-haspopup="dialog" aria-controls="work-upgrade-dialog" ${enabled ? '' : 'disabled'}>${text('升级计算', 'Level-up calculator')}</button></td>`;
}

export function mountWorkUpgrade() {
  if (dialog) return;
  dialog = document.createElement('dialog');
  dialog.id = 'work-upgrade-dialog';
  dialog.className = 'item-prices-dialog work-upgrade-dialog';
  dialog.setAttribute('aria-labelledby', 'work-upgrade-title');
  bindDialogBackdrop(dialog);
  dialog.addEventListener('close', () => {
    if (dialog.open || !opener) return;
    const { page, key } = opener;
    opener = null;
    const section = document.getElementById(`${page}-section`);
    if (!section || section.hidden) return;
    const replacement = [...section.querySelectorAll('[data-work-upgrade]:enabled')].find(
      (button) => button.dataset.workUpgrade === key,
    );
    (replacement ?? document.getElementById(page === 'combat' ? 'search' : `${page}-search`))?.focus({
      preventScroll: true,
    });
  });
  document.body.append(dialog);
}

export function openWorkUpgrade(
  button,
  {
    page,
    language,
    name,
    level,
    xp,
    result,
    materials,
    itemLabel,
    missingPrices,
    skillOptions,
    selectedSkill,
  },
) {
  if (dialog.open) return;
  opener = { page, key: button.dataset.workUpgrade };
  const text = (zh, en) => (language === 'zh' ? zh : en);
  const locale = text('zh-CN', 'en');
  const combat = page === 'combat';
  const initialSkill = skillOptions?.[selectedSkill];
  if (initialSkill) {
    level = initialSkill.level;
    xp = initialSkill.xp;
    result = { ...result, xp: initialSkill.gain };
  }
  const number = (value, digits = 2) =>
    value === null ? '—' : value.toLocaleString(locale, { maximumFractionDigits: digits });
  const duration = (seconds) => {
    if (seconds === null) return '—';
    const [unit, divisor] =
      seconds >= 3600
        ? [text('小时', 'h'), 3600]
        : seconds >= 60
          ? [text('分钟', 'min'), 60]
          : [text('秒', 's'), 1];
    return `${seconds > 0 && seconds < 0.01 ? '<0.01' : number(seconds / divisor)} ${unit}`;
  };
  const metric = (label, key) => `<div><dt>${label}</dt><dd data-upgrade-value="${key}">—</dd></div>`;
  const cost = text('成本', 'Cost'),
    profit = text('利润', 'Profit'),
    time = text('时间', 'Time');
  dialog.innerHTML = `
  <div class="price-heading">
   <h2 id="work-upgrade-title">${text('升级计算', 'Level-up calculator')}</h2>
   <button class="secondary" type="button" data-upgrade-close autofocus>${text('关闭', 'Close')}</button>
  </div>
  <p class="work-upgrade-task"></p>
  ${skillOptions ? `<label class="number-field">${text('目标技能', 'Target skill')}<select data-upgrade-skill></select></label>` : ''}
  <div class="work-upgrade-fields">
   <label>${text('当前等级', 'Current level')}<input data-upgrade-current-level type="number" min="1" max="${maxLevel}" step="1" value="${level}"></label>
   <label>${text('当前经验', 'Current XP')}<input data-upgrade-current-xp type="number" step="any" value="${xp ?? levelXp(level)}"></label>
   <label>${text('目标等级', 'Target level')}<input data-upgrade-target-level type="number" inputmode="numeric" max="${maxLevel}" step="1" required></label>
   <label>${text('目标经验', 'Target XP')}<input data-upgrade-target-xp type="text" readonly></label>
  </div>
  <h3>${combat ? text('每次击杀平均', 'Average per kill') : text('单次平均', 'Average per action')}</h3>
  <dl class="work-upgrade-metrics">${metric(time, 'unit-time')}${metric(cost, 'unit-cost')}${metric(profit, 'unit-profit')}</dl>
  <h3>${text('达到目标预计需要', 'Estimated to reach target')}</h3>
  <dl class="work-upgrade-metrics" aria-live="polite">${metric(combat ? text('预计击杀', 'Estimated kills') : text('次数', 'Actions'), 'count')}${metric(time, 'time')}${metric(cost, 'cost')}${metric(profit, 'profit')}</dl>
  <h4>${combat ? text('所需消耗品', 'Required consumables') : text('所需材料', 'Required materials')}</h4>
  <div class="work-upgrade-materials" data-upgrade-materials aria-live="polite"></div>
  <p class="work-upgrade-status" role="status" hidden></p>
  ${missingPrices ? `<p class="micro">${combat ? text('部分物品缺价，金额沿用怪物表估值。', 'Some items are missing prices. Amounts use the monster table’s valuation.') : text('部分物品缺价，金额沿用任务表估值。', 'Some items are missing prices. Amounts use the task table’s valuation.')}</p>` : ''}`;
  dialog.querySelector('.work-upgrade-task').textContent = name;
  const currentLevel = dialog.querySelector('[data-upgrade-current-level]');
  const currentXp = dialog.querySelector('[data-upgrade-current-xp]');
  const targetLevel = dialog.querySelector('[data-upgrade-target-level]');
  const targetXp = dialog.querySelector('[data-upgrade-target-xp]');
  const status = dialog.querySelector('[role="status"]');
  const fields = Object.fromEntries(
    [...dialog.querySelectorAll('[data-upgrade-value]')].map((el) => [el.dataset.upgradeValue, el]),
  );
  const materialList = dialog.querySelector('[data-upgrade-materials]');
  const materialEntries = Object.entries(materials)
    .filter(([, quantity]) => quantity > 0)
    .map(([id, quantity]) => [itemLabel(Number(id)), quantity]);

  function resetTargetLevel(lv) {
    targetLevel.min = Math.min(maxLevel, lv + 1);
    targetLevel.value = defaultUpgradeLevel(lv);
  }
  function update() {
    const lv = currentLevel.valueAsNumber,
      experience = currentXp.valueAsNumber;
    const levelValid = currentLevel.value !== '' && currentLevel.checkValidity();
    const xpValid = levelValid && validWorkXp(experience, lv);
    const targetValid = targetLevel.checkValidity();
    const target = targetValid ? levelXp(targetLevel.valueAsNumber) : null;
    targetXp.value = targetValid ? number(target, 0) : '';
    currentLevel.setAttribute('aria-invalid', String(!levelValid));
    currentXp.setAttribute('aria-invalid', String(levelValid && !xpValid));
    targetLevel.setAttribute('aria-invalid', String(!targetValid));
    const { perAction, count, totals, overflow } = estimateWorkUpgrade(
      result,
      xpValid ? experience : null,
      target,
    );
    const [unitTime, unitCost, unitProfit] = perAction;
    const [totalTime, totalCost, totalProfit] = totals;
    fields['unit-time'].textContent = duration(unitTime);
    fields['unit-cost'].textContent = number(unitCost);
    fields['unit-profit'].textContent = number(unitProfit);
    fields.count.textContent = number(count, 0);
    fields.time.textContent = duration(totalTime);
    fields.cost.textContent = number(totalCost);
    fields.profit.textContent = number(totalProfit);
    let materialOverflow = false;
    if (count > 0 && materialEntries.length) {
      const list = document.createElement('dl');
      for (const [label, used] of materialEntries) {
        const quantity = safeAmount(Math.ceil((used * count) / result.completed));
        materialOverflow ||= quantity === null;
        const row = document.createElement('div'),
          name = document.createElement('dt'),
          amount = document.createElement('dd');
        name.textContent = label;
        amount.textContent = number(quantity, 0);
        row.append(name, amount);
        list.append(row);
      }
      materialList.replaceChildren(list);
    } else {
      materialList.textContent =
        count === null
          ? '—'
          : combat
            ? text('无需消耗品', 'No consumables needed')
            : text('无需材料', 'No materials needed');
    }

    status.textContent = !levelValid
      ? text('请输入有效的当前等级。', 'Enter a valid current level.')
      : !xpValid
        ? text('请输入当前等级范围内的累计经验。', 'Enter cumulative XP within the current level.')
        : !targetValid
          ? text(
              `目标等级须为 ${targetLevel.min}–${maxLevel} 之间的整数。`,
              `Enter a whole target level from ${targetLevel.min} to ${maxLevel}.`,
            )
          : overflow || materialOverflow
            ? text('部分估算结果超出安全计算范围。', 'Some estimates exceed the safe calculation range.')
            : count === null && combat && result.completed === 0
              ? text('本轮模拟没有击杀，无法估算。', 'No kills were recorded in this simulation.')
              : count === null && combat
                ? text(
                    '所选技能本轮未获得经验，无法估算。',
                    'The selected skill gained no XP in this simulation.',
                  )
                : count === null
                  ? text(
                      '本轮模拟未获得可用于估算的经验。',
                      'This simulation did not earn enough XP to estimate progress.',
                    )
                  : '';
    status.hidden = !status.textContent;
  }
  if (skillOptions) {
    const select = dialog.querySelector('[data-upgrade-skill]');
    select.replaceChildren(...skillOptions.map((skill, index) => new Option(skill.label, index)));
    select.value = selectedSkill;
    select.addEventListener('change', () => {
      const skill = skillOptions[select.value];
      level = skill.level;
      currentLevel.value = level;
      currentXp.value = skill.xp ?? levelXp(level);
      result = { ...result, xp: skill.gain };
      resetTargetLevel(level);
      update();
    });
  }
  currentLevel.addEventListener('input', () => {
    if (currentLevel.value !== '' && currentLevel.checkValidity() && currentLevel.valueAsNumber !== level) {
      level = currentLevel.valueAsNumber;
      currentXp.value = levelXp(level);
      resetTargetLevel(level);
    }
    update();
  });
  currentXp.addEventListener('input', update);
  targetLevel.addEventListener('input', update);
  dialog.querySelector('[data-upgrade-close]').onclick = () => dialog.close();
  resetTargetLevel(level);
  update();
  dialog.scrollTop = 0;
  dialog.showModal();
}
