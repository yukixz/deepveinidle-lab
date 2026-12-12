import { worldBuffWarningText } from './world-buffs.js';

export function partialCharacterImportText(language, fields) {
  const labels = [...new Set(fields)];
  if (!labels.length) return '';
  return language === 'zh'
    ? `以下配置未导入，请检查：${labels.join('、')}`
    : `Some settings were not imported. Check: ${labels.join(', ')}`;
}

const workFields = {
  skills: ['技能', 'Skills'],
  equipment: ['工具与装备', 'Tools & equipment'],
  brews: ['药水', 'Potions'],
  brewBuckets: ['药水', 'Potions'],
  brewTier: ['药水', 'Potions'],
  house: ['家园', 'Home'],
  masteries: ['精通', 'Masteries'],
  perks: ['特权', 'Perks'],
  guildBonus: ['公会经验', 'Guild XP'],
  guild: ['公会', 'Guild'],
  blessing: ['祝福', 'Blessing'],
  ironman: ['铁人模式', 'Ironman'],
};

export function workCharacterImportWarnings(language, warnings = [], { rarity = true } = {}) {
  const fields = [],
    details = [],
    locale = language === 'zh' ? 0 : 1;
  for (const warning of warnings) {
    const world = worldBuffWarningText(language, warning, { rarity });
    if (world) details.push(world);
    else fields.push((workFields[warning.split('.')[0]] ?? ['角色配置', 'Character build'])[locale]);
  }
  return [partialCharacterImportText(language, fields), ...details].filter(Boolean).join('\n');
}
