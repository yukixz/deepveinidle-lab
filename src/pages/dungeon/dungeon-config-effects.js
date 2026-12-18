import * as game from '../../upstream.js';
import { bonusPercent, formatCardNumber, formatPercent } from '../../utils/number-format.js';

const rules = game.dungeonConfigRules;
const label = (language, zh, en) => (language === 'zh' ? zh : en);
const multiplier = (value, language) => '×' + Number(value.toFixed(3)).toLocaleString(language);

export function dungeonEarringNote(encoded, camp, language) {
  const equipment = { earring: encoded };
  const id = game.baseItemId(encoded);
  const earring = game.earringIds;
  if (id === earring.warden) {
    const revive = formatPercent(game.wardenReviveFraction(equipment) ?? 0, language);
    return label(
      language,
      `致死保护：恢复 ${revive} 最大生命值（至少 1 点）`,
      `Death protection: heal ${revive} max HP (at least 1 HP)`,
    );
  }
  const effects = [
    ['sovereign', !camp, '必命中阈值（敌方生命）', 'Guaranteed hit below enemy HP', false],
    ['rimehide', !camp, '地牢闪避', 'Dungeon evasion', true],
    ['grimfrost', !camp, '免伤概率', 'Hit negation chance', false],
    ['quartermaster', camp, '后勤增益强度', 'Camp buff strength', true],
    ['thrifty', true, '食物／招牌技补给免耗（全队取最高）', 'Food/supply saving chance (party max)', false],
    ['steady', camp, '后勤产出速度', 'Camp production speed', true],
  ];
  const effect = effects.find(([kind, applies]) => applies && id === earring[kind]);
  if (!effect) return '';
  const [kind, , zh, en, signed] = effect;
  const value = game.worldEarringBonus(equipment, kind);
  return `${label(language, zh, en)} ${(signed ? bonusPercent : formatPercent)(value, language)}`;
}

export function dungeonFoodNote(member, language) {
  if (!member.food) return label(language, '未携带食物', 'No food packed');
  const { id, tier } = member.food;
  const encoded = game.withRarity(id, tier);
  const base = game.item(encoded).heals;
  if (member.role === 'camp')
    return label(
      language,
      `每份基础恢复 ${base} HP · 实际值随接收者变化`,
      `Base healing ${base} HP per serving · varies by recipient`,
    );
  const nourish = member.build.brews.nourish;
  const player = {
    lastTick: 0,
    perks: { meals: member.build.meals },
    brews: { nourish: nourish >= 0 ? 1 : 0 },
    brewTier: { nourish },
  };
  const healing = game.foodHealing(player, encoded);
  if (healing === base) return label(language, `每份恢复 ${base} 点`, `Healing per serving ${base} HP`);
  return label(
    language,
    `每份基础恢复 ${base} 点 · 按当前配置恢复 ${healing} 点`,
    `Base healing ${base} HP · Configured healing ${healing} HP`,
  );
}

export function dungeonFedNote(member, language) {
  const tier = Math.max(1, member.food?.tier ?? 0);
  const value = bonusPercent(rules.wellFed[tier], language);
  return label(language, `启用时入场伤害 ${value}`, `Entry damage when enabled ${value}`);
}

export function dungeonSignatureNote(kind, tier, language) {
  if (tier < 0) return label(language, '未装入招牌技补给', 'No signature supply equipped');
  const { signature } = rules;
  const scale = (values) =>
    values[0] + (values[1] - values[0]) * (0.5 + 0.5 * signature.tier3Share) * (tier / 4);
  const mult = (values) => multiplier(scale(values), language);
  const duration = formatCardNumber((signature.break.ticks * game.tickMs) / 1000, language, 1);
  switch (kind) {
    case 'bash': {
      const misses = formatCardNumber(scale(signature.bash), language);
      return label(language, `猛击 · 敌人落空计数 +${misses}`, `Bash · enemy miss counter +${misses}`);
    }
    case 'break':
      return label(
        language,
        `破防 · 目标受伤 ${mult(signature.break.value)} · ${duration} 秒`,
        `Break · damage taken ${mult(signature.break.value)} · ${duration} s`,
      );
    case 'volley':
      return label(
        language,
        `齐射 · 附加 ${signature.volley.arrows} 支箭 · 每支命中伤害 ${mult(signature.volley.share)}`,
        `Volley · ${signature.volley.arrows} extra arrows · ${mult(signature.volley.share)} trigger damage each`,
      );
    case 'headshot':
      return label(
        language,
        `爆头 · 伤害补至护甲减免前的 ${mult(signature.headshot)}`,
        `Headshot · damage raised to ${mult(signature.headshot)} pre-armour hit`,
      );
    case 'execute': {
      const threshold = formatPercent(scale(signature.execute.below), language);
      return label(
        language,
        `处决 · 小怪受击后低于 ${threshold} HP 时斩杀 · 其他敌人伤害 ${mult(signature.execute.boss)}`,
        `Execute · execute packs below ${threshold} HP after hit · other foes ${mult(signature.execute.boss)} damage`,
      );
    }
    default:
      throw new Error('Unknown dungeon signature: ' + kind);
  }
}

export function dungeonDustNote(dust, language) {
  switch (dust) {
    case 'sunder': {
      const value = bonusPercent(rules.dust.sunder, language);
      return label(language, `整场敌人受伤 ${value}`, `Enemy damage taken ${value} throughout the run`);
    }
    case 'blinding': {
      const value = bonusPercent(-rules.dust.blinding, language);
      return label(
        language,
        `整场敌人命中 ${value} · 与盗贼叠加`,
        `Enemy accuracy ${value} throughout the run · stacks with Thief`,
      );
    }
    case 'drowse': {
      const value = bonusPercent(rules.dust.drowse, language);
      return label(
        language,
        `整场敌人攻击间隔 ${value}`,
        `Enemy attack interval ${value} throughout the run`,
      );
    }
    case 'culling': {
      const value = formatPercent(rules.dust.culling, language);
      return label(
        language,
        `整场敌人受击及招牌技结算后剩余生命 ≤ ${value} 时斩杀`,
        `Execute enemies left at ≤ ${value} HP after the hit and its signature throughout the run`,
      );
    }
    default:
      return label(language, '未选择粉尘', 'No dust selected');
  }
}

export function dungeonZonePotionNote(zone, language) {
  const percent = (value) => formatPercent(value, language);
  switch (zone) {
    case 1:
      return label(
        language,
        `过层基础恢复 ${percent(rules.wardRecovery)} 最大生命值`,
        `Base floor-clear healing: ${percent(rules.wardRecovery)} max HP`,
      );
    case 2:
      return label(
        language,
        `基础命中倍率 ${multiplier(rules.balmAccuracy, language)}`,
        `Base accuracy multiplier ${multiplier(rules.balmAccuracy, language)}`,
      );
    case 3:
      return label(
        language,
        `基础减伤 ${percent(1 - rules.tonicDamageTaken)}`,
        `Base damage reduction ${percent(1 - rules.tonicDamageTaken)}`,
      );
    default:
      throw new Error('Unknown dungeon zone: ' + zone);
  }
}
