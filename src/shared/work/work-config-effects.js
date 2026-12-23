import * as game from '../../upstream.js';
import { bonusPercent } from '../../utils/number-format.js';

const outfitSlots = ['helmet', 'body', 'legs'];

export function configuredWorkEquipment(gear) {
  return Object.fromEntries(
    ['shield', 'earring', ...outfitSlots].map((slot) => {
      const { id, tier, plus } = gear[slot] ?? {};
      return [slot, id ? game.encode(game.withRarity(id, tier), plus) : null];
    }),
  );
}

export function outfitPiece(equipment, slot) {
  return { helmet: null, body: null, legs: null, [slot]: equipment[slot] };
}

export function workOutfitNote(equipment, skill, language, slot) {
  const label = language === 'zh' ? '本件经验' : 'Piece XP';
  return label + ' ' + bonusPercent(game.outfitXpBonus(outfitPiece(equipment, slot), skill), language);
}

export function outfitEffectsNote(effects, language) {
  const active = effects.filter(([, value]) => value !== 0);
  if (!active.length) return '';
  const heading = language === 'zh' ? '套装效果' : 'Outfit effects';
  return [heading, ...active.map(([label, value]) => `${label} ${bonusPercent(value, language)}`)].join(
    ' · ',
  );
}

export function workOutfitXpEffect(equipment, skill, skillName, language) {
  const label = language === 'zh' ? `${skillName}经验` : `${skillName} XP`;
  return [label, game.outfitXpBonus(equipment, skill)];
}

export function combatOutfitEffectsNote(equipment, language) {
  return outfitEffectsNote(
    [
      [
        language === 'zh' ? '最大伤害' : 'Max hit',
        game.dungeonOutfitDamageMultiplier(equipment, game.baseItemId) - 1,
      ],
      [
        language === 'zh' ? '攻击速度' : 'Attack speed',
        game.dungeonOutfitAttackSpeedMultiplier(equipment, game.baseItemId) - 1,
      ],
    ],
    language,
  );
}

export function veinBlessingNote(language, { xp = true, rarity = false } = {}) {
  const zh = language === 'zh';
  const bonus = (multiplier) => bonusPercent(multiplier - 1, language);
  const effects = [
    xp && `${zh ? '经验' : 'XP'} ${bonus(game.veinBlessingXpMultiplier)}`,
    rarity && `${zh ? '品质判定' : 'Rarity rolls'} ${bonus(game.veinBlessingRarityMultiplier)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (zh ? '启用时 ' : 'When enabled: ') + effects;
}

export function workEarringNote(equipment, language) {
  const id = game.baseItemId(equipment.earring);
  const { steadfast, scholar } = game.earringIds;
  const [kind, zh, en] =
    id === steadfast
      ? ['steadfast', '全程速度加成', 'Constant speed bonus']
      : id === scholar
        ? ['scholar', '额外热门加成', 'Extra hot bonus']
        : ['keyfinder', '钥匙碎片掉率', 'Key fragment chance'];
  return (
    (language === 'zh' ? zh : en) + ' ' + bonusPercent(game.worldEarringBonus(equipment, kind), language)
  );
}

// Start the synthetic task at the native timer cap so every tick, including overflow, uses full speed.
export function applySteadfast(player, job) {
  if (job && !job.upgrade && game.worldEarringBonus(player.equipment, 'steadfast') > 0)
    player.taskRun = { jobId: job.id, ticks: game.steadfastMaxTicks };
}

// Unlike workChance, the base skill modifiers do not read the task timer.
export function workSpeedModifiers(player, skill) {
  const speed = game.workModifiers(player, skill);
  if (skill === 'alchemy') return { ...speed, combined: speed.combined * game.keySpeedMultiplier(player) };
  const bonus = game.worldEarringBonus(player.equipment, 'steadfast');
  return { ...speed, combined: speed.combined * (1 + bonus) };
}

export function workStrideSpeed(player) {
  const base = game.mountSpeed(player) + Math.round(game.packmasterMoveBonus(player.equipment) * 1000);
  return Math.round(
    base *
      (1 + game.bossFeedRules.swiftSpeedBonus * game.brewScale(player, 'swift')) *
      game.masteryMultiplier(player.masteries, 'move'),
  );
}

export function workXpBonus(player, skill, worldXp, gathering = false) {
  return (
    game.combine(
      game.workXpMultiplier(player, gathering, skill),
      game.masteryMultiplier(player.masteries, 'xp'),
      1 + worldXp / 100,
    ) - 1
  );
}

export function packmasterEffectsNote(equipment, language) {
  const movement = bonusPercent(game.packmasterMoveBonus(equipment), language);
  const slots = game.packmasterSlotBonus(equipment);
  return language === 'zh'
    ? `移动速度 ${movement} · 背包格子 +${slots}`
    : `Movement speed ${movement} · Backpack slots +${slots}`;
}
