import * as game from '../../upstream.js';
import { gatheringSkills, toolSlots } from './gathering-model.js';
import { rarityProbabilities } from '../combat/combat-expectation.js';

const hourTicks = 3600000 / game.tickMs;

export function addExpected(items, id, quantity) {
  if (!Number.isFinite(quantity) || quantity < 0) throw Error('invalidResult');
  const total = (items[id] ?? 0) + quantity;
  if (!Number.isFinite(total) || total > Number.MAX_SAFE_INTEGER) throw Error('quantityOverflow');
  if (quantity > 0) items[id] = total;
}

// Only bonus-bearing recipes need a pack snapshot. Character equipment and
// rarity modifiers stay unchanged by a work action; burn probability does not.
export function beforeWork(player, job, tick) {
  if (player.activity !== 'working' || player.workJobId !== job.id || tick < player.stunUntil) return null;
  return {
    burn: game.burnChance(job, player),
    overflow: job.inputs.length === 0 ? game.workSpeedOverflow(job, player) : 0,
    taskRun: player.taskRun,
    pack: job.bonus ? player.pack.map((i) => ({ ...i })) : null,
  };
}

export function workQualities(
  player,
  context,
  job,
  tick,
  { bonus = false, overflow = job.inputs.length === 0 ? game.workSpeedOverflow(job, player) : 0 } = {},
) {
  if (job.plain && !bonus) return [1];
  const equipped = player.equipment[toolSlots[job.skill]];
  const luck = (equipped == null ? 0 : game.toolLuck(equipped)) + game.equipmentLuck(player.equipment);
  const multiplier = game.workRarityMultiplier(player, context, tick, job.skill);
  return rarityProbabilities(multiplier + (1 + luck) * game.workOverflowRarityBonus(overflow));
}

export function expectedDungeonKeyFragments(write, player, context, job, tick, successfulActions = 1) {
  if (!gatheringSkills.includes(job.skill) || job.inputs.length !== 0) return;
  const baseTicks = game.dungeonKeyBaseTicks(job, player.skills[job.skill]);
  const rarity = game.workRarityMultiplier(player, context, tick, job.skill);
  const bonus = 1 + game.worldEarringBonus(player.equipment, 'keyfinder');
  const quantity = successfulActions * Math.min(1, game.dungeonKeyFragmentChance(baseTicks, rarity) * bonus);
  rarityProbabilities(
    game.dungeonKeyFragmentRarityMultiplier(rarity),
    game.dungeonKeyFragmentRarityThresholds,
  ).forEach((p, tier) => write(game.withRarity(game.dungeonKeyFragmentId, tier), quantity * p));
}

export function expectedWorkExtras(write, player, job, actionTicks) {
  if (!player.ironman) {
    const chance = game.mountChance(actionTicks ?? 1 / game.workChance(job, player));
    rarityProbabilities(1 + game.equipmentLuck(player.equipment), game.mountRarityThresholds).forEach(
      (p, tier) => write(game.withRarity(game.mountItemId, tier), chance * p),
    );
  }
  const pet = game.skillPet(job.skill);
  if (pet) write(pet.itemId, game.skillPetChance(job.skill));
}

// Accept an existing ledger or a direct writer for goal-specific statistics.
export function expectedWorkRewards(target, player, context, job, tick, before, produced) {
  if (!produced) return; // Burns and catches return before every reward check.
  const write = typeof target === 'function' ? target : (id, qty) => addExpected(target, id, qty);
  // The native mount roll uses the new XP before advancing the task timer.
  const crossedHour =
    before &&
    player.equipment.earring != null &&
    game.baseItemId(player.equipment.earring) === game.earringIds.steadfast &&
    Math.floor((before.taskRun?.ticks ?? 0) / hourTicks) !==
      Math.floor((player.taskRun?.ticks ?? 0) / hourTicks);
  expectedWorkExtras(write, crossedHour ? { ...player, taskRun: before.taskRun } : player, job);
  expectedDungeonKeyFragments(write, player, context, job, tick);
  if (!job.bonus) return;
  if (!before?.pack) throw Error('missingWorkState');
  const atBonus = {
    equipment: player.equipment,
    perks: player.perks,
    pack: before.pack.map((i) => ({ ...i })),
  };
  // Reconstruct the exact pack after material consumption and the sampled main
  // product, before bonus/pet insertion. Mounts and boxes go directly to storage.
  for (const input of game.recipeInputs(job, player.workRarity)) {
    let remaining = input.qty;
    for (let i = atBonus.pack.length - 1; i >= 0 && remaining > 0; i--) {
      const item = atBonus.pack[i];
      if (item.itemId !== input.itemId) continue;
      const n = Math.min(item.qty, remaining);
      remaining -= n;
      item.qty -= n;
      if (item.qty === 0) atBonus.pack.splice(i, 1);
    }
    if (remaining) throw Error('missingWorkMaterials');
  }
  if (produced.itemId !== game.coinItemId) game.addPack(atBonus, produced.itemId, produced.qty ?? 1);
  const qualities = game.itemSupportsRarity(job.bonus.itemId)
    ? workQualities(player, context, job, tick, { bonus: true, overflow: before.overflow })
    : [1];
  qualities.forEach((p, tier) => {
    const quality = game.bonusMinimumUncommon(job.bonus.itemId) ? Math.max(1, tier) : tier;
    const id = game.itemSupportsRarity(job.bonus.itemId)
      ? game.withRarity(job.bonus.itemId, quality)
      : job.bonus.itemId;
    const candidate = { ...atBonus, pack: atBonus.pack.map((i) => ({ ...i })) };
    if (game.addPack(candidate, id, 1)) write(id, job.bonus.chance * p);
  });
}

export function expectedCraftProduct(items, job, tier, burn) {
  addExpected(items, game.recipeOutput(job, tier), (1 - burn) * job.output.qty);
  if (job.burn) addExpected(items, job.burn.itemId, burn);
}
