import fs from 'node:fs';
import crypto from 'node:crypto';
import { parse } from 'acorn';
import { analyze } from 'eslint-scope';
import { instrumentDungeonWorker } from './dungeon-observation.mjs';

// Reviewed symbol mappings for the exact public bundles identified by SHA-256.
const current = {
  sourceInfo: {
    sourceUrl: 'https://deepveinidle.com/assets/index-r1-pbHXEGqN.js',
    retrieved: '2026-12-13',
    changelogVersion: '1.0.1237',
    sha256: '5fe8e7619f4eeab5eca9f68aadf58f03068ec77399b7ded3820f77f45304059d',
  },
  exportsMap: {
    features: 'ee',
    skillOutfits: 'Dw',
    outfitXpBonus: 'oTo',
    skillOffhandBonus: 'k9',
    houseLevelLimit: 'zY',
    questDay: 'ty',
    questWeek: 'plo',
    monsters: 'Kl',
    equipment: 'kR',
    items: 'kh',
    marketCategories: 'wg',
    marketFamilies: 'Cio',
    marketFamily: 'lA',
    gear: 'ls',
    item: 'ie',
    canSell: 'sr',
    canTradeItem: 'an',
    vendorPrice: 'Fg',
    encode: 'Xn',
    withRarity: 'ne',
    levelXp: 'Hs',
    level: 'ge',
    maxLevel: 'Ig',
    accuracy: 'D1',
    maxHit: 'ru',
    dungeonOutfitDamageMultiplier: 'pDo',
    dungeonOutfitAttackSpeedMultiplier: 'mDo',
    minHit: 'r$',
    weaponHitFloorFactor: 'Jh',
    evasion: 'Pf',
    hitChance: 'iu',
    magic: 'ec',
    style: 'hc',
    attackTicks: 'Bv',
    maxHp: 'os',
    equipmentSlots: 'pu',
    masteries: 'ig',
    rooms: 'Gs',
    foodBuff: 'Zx',
    foodHealing: 'WZ',
    validEatAt: 'mCo',
    preferredBankFood: 'YA',
    cropDuration: 'Tbo',
    isCrop: 'Aro',
    damageReduction: 'I8',
    brewScale: 'ri',
    warriorAccuracyBonus: 't5o',
    warriorMaxHitBonus: 'vro',
    nourishHealingBonus: 'wro',
    hasteAttackSpeedBonus: 'yro',
    combine: 'Ii',
    tickMs: 'tR',
    strength: 'pce',
    armour: 'L4o',
    magicDefenceScale: 'mP',
    maxEnhancement: 'rl',
    potions: 'md',
    recipes: 'Ge',
    translations: 'sR',
    worldTranslations: 'vHe',
    uiTranslations: 'LSe',
    homeTranslations: 'ISe',
    houseBonus: 'Og',
    houseDamageCap: 'G4o',
    masteryRankLimit: 'Ih',
    masteryRankCost: 'zd',
    masteryTotalCost: 'dse',
    masteriesTotalCost: 'Mp',
    masteryEarnedPoints: 'Xb',
    collectionPoints: 'nj',
    collectionItems: '$v',
    combatTick: 'Mce',
    killMonster: 'xce',
    combatRarityMultiplier: 'vce',
    rarityThresholds: 'Ti',
    mountRarityThresholds: 'Rb',
    mountChance: 'Hhe',
    baseAttackTicks: 'Jh',
    combatPetChance: '$R',
    combatPetItem: 'zTo',
    isPet: 'Pi',
    voidShardChance: 'yce',
    voidShardQuantity: 'kce',
    voidShardItemId: 'yh',
    mountItemId: 'ow',
    abyssalGoldBonus: 'xro',
    baseItemId: 'so',
    itemTier: 'No',
    coinItemId: 'rs',
    hotSkill: 'L4',
    masteryOfflineBaseHours: 'hse',
    predict: 'WP',
    offline: 'A5',
    tick: 'gqo',
    world: 'J',
    startFight: 'rS',
    resetActivity: 'ps',
    depositPack: 'Hlo',
    homeBank: 'WA',
    combatTargetTile: 'Nye',
    nearbyTile: 'Ws',
    predictionStartTick: 'vG',
    predictionChunkTicks: 'G5',
    allSkills: 'fa',
    createContext: 'Zgo',
    fullFoodLoad: '_p',
    perks: 'Z8',
    hotXp: 'A0',
    hotRare: 'tRo',
    tools: 'xgo',
    tool: 'Rn',
    toolLuck: 'Jp',
    equipmentLuck: 'N2',
    brewRarityMultiplier: 'Qho',
    houseRarityMultiplier: 'eC',
    masteryMultiplier: 'un',
    mountSpeed: 'hP',
    randomFloat: 'Xs',
    canEnhance: 'sd',
    enhanceChance: 'f$',
    enhanceCost: 'cd',
    enhanceXp: 'Tue',
    enhanceTicks: 'Jd',
    protectionMin: 'ks',
    startWork: 'uh',
    workChance: 'FWo',
    workModifiers: 'RC',
    recipeInputs: 'Sn',
    burnChance: 'Xho',
    workXpMultiplier: 'hS',
    caughtChance: 'eN',
    packCapacity: 'vn',
    lootBoxItemId: 'A1',
    holidayLootBoxes: 'X5o',
    nearestWorkSite: 'Rg',
    depotGatheringSite: 'F5',
    armourMultiplier: 'cj',
    restock: 'Qyo',
    upgradeRecipes: 'zf',
    upgradeResult: 'ny',
    upgradeMaterials: 'sS',
    recipeLevel: 'ZZ',
    windowModifiers: 'Xf',
    hotRarityMultiplier: 'rse',
    skillPet: '_io',
    skillPetChance: 'v8',
    itemSupportsRarity: 'Jw',
    bonusMinimumUncommon: 'Gx',
    addPack: 'ur',
    enhancementTargetLimit: 'EY',
    enhanceMasteryMultiplier: 'aBo',
    enhanceMasteryBonusCap: 'Gj',
    recipeRarity: 'Xx',
    recipeOutput: 'I2',
    collectionExcluded: '_ro',
    startUpgrade: 'bWo',
    upgradeSiteJob: 'Ij',
    upgradeWorkTicks: 'mC',
    itemEnhancementLimit: 'fi',
    rollPlayerDamage: 'Xhe',
    createPlayer: 'ylo',
    dungeonZones: 'Jo',
    dungeonPaths: 'iy',
    enabledDungeonPaths: 'ci',
    dungeonDust: 'lc',
    dungeonSignature: 'B$',
    dungeonToolSlot: 'SJ',
    dungeonSupplyItem: 'aSo',
    dungeonSupplyDefinition: 'PY',
    dungeonActiveMasteries: 'F0',
    activeBrewTier: 'gie',
    applyDungeonPicks: 'z9o',
    summarizeDungeon: 'Qxe',
    dungeonBrewKinds: 'RA',
    brewDurationTicks: 'ox',
    unfinishedGear: 'Ir',
    encodeRelics: 'Mg',
    itemRelics: 'uc',
    itemEnhancement: 'Ko',
    enhanceRules: 'sn',
    enhanceProtectedFailTo: 'ib',
    enhancePityChance: 'Yue',
    enhancePityActive: 'aS',
    enhancePityBucket: 'Hj',
    enhancePityKey: 'QCo',
    enhancePityRead: 'VCo',
    enhanceShardId: 'yh',
    enhanceScrollId: 'Cr',
    enhanceEssenceId: 'Rr',
    enhanceCoreId: 'lf',
    dungeonKeyBaseTicks: 'xTo',
    isDungeonKey: 'C4',
    worldEarringBonus: 'Wl',
    wardenReviveFraction: 'XDo',
    earringIds: 'Dn',
    packmasterCoatId: 'zs',
    packmasterMoveBonus: 'QDo',
    packmasterSlotBonus: '$J',
    bosskeeperTonicId: 'qr',
    bosskeeperTonicContribution: 'j2',
    veinBlessingXpMultiplier: 'LR',
    veinBlessingRarityMultiplier: 'IR',
    materialSaveChance: 'vx',
    dungeonKeyFragmentId: 'fc',
    dungeonKeyFragmentChance: 'STo',
    dungeonKeyFragmentRarityMultiplier: '_Y',
    workRarityMultiplier: 'xx',
    workSpeedOverflow: 'Vho',
    workOverflowRarityBonus: 'T9',
    dungeonKeyFragmentRarityThresholds: 'Zno',
    steadfastMaxTicks: 'uqo',
    steadfastWorkBonus: 'mqo',
    workUncappedRate: 'MWo',
  },
  exportGroups: {
    dungeonChestRules: {
      keyId: 'bn',
      keyMultiplier: 'YDo',
      coins: 'Vno',
      relicMean: 'bJo',
      heartChance: 'Yw',
      heartPityChests: 'tR',
      scrollId: 'g1',
      scrollChance: 'UI',
      potionChance: 'RY',
      potionMin: 'CY',
      potionMax: 'BY',
      earringChance: 'mR',
      coatChance: 'gR',
      tonicChance: 'bR',
      gearTierChances: 'wR',
      earringKinds: 'pR',
      gearTier: 'MJ',
    },
    bossFeedRules: {
      rawBosses: 'Eo',
      rooms: 'DTo',
      makePlayer: 'ylo',
      pointsBase: '_2',
      markMultiplier: 'FY',
      outfitContribution: 'kee',
      contributionBonus: 'Cpe',
      chestThreshold: 'dd',
      feedXp: 'eEo',
      feedRecipe: 'Vx',
      fuelItemsPerBatch: 'ou',
      fuelBurnTicks: 'lho',
      feedUsesFarmingSpeed: 'rae',
      productionXp: 'oco',
      equippedSkillTool: 'KP',
      materialSavingSkill: 'w0e',
      swiftSpeedBonus: 'N9',
      essenceItemId: 'nd',
      essenceItemsPerTick: 'fC',
      essenceBatchSize: 'jBo',
      item: 'ie',
      itemList: 'kh',
      gear: 'ls',
      tool: 'Rn',
      decodeBase: 'so',
      tier: 'No',
      withRarity: 'ne',
      encode: 'Xn',
      level: 'ge',
      levelXp: 'Hs',
      workSpeed: 'RC',
      inventoryCapacity: 'vn',
      mountStride: 'hP',
      brewStrength: 'ri',
      masteryMultiplier: 'un',
      sideSkillBonus: 'k9',
      workXpMultiplier: 'hS',
      perkList: 'Z8',
      maxLevel: 'Ig',
      maxEnhancement: 'rl',
      masteryRankLimit: 'Ih',
      houseLevelLimit: 'zY',
      canEnhance: 'sd',
    },
    bossWorkTimeGame: {
      tickMs: 'tR',
      recipes: 'Ge',
      upgradeRecipes: 'zf',
      items: 'kh',
      item: 'ie',
      coinItemId: 'rs',
      recipeInputs: 'Sn',
      recipeOutput: 'I2',
      itemSupportsRarity: 'Jw',
      rarityThresholds: 'Ti',
      hotRarityMultiplier: 'rse',
      world: 'J',
      siteEntrance: 'Ws',
      walkPath: 'DR',
      withRarity: 'ne',
      baseItemId: 'so',
      itemTier: 'No',
      upgradeMaterials: 'sS',
      upgradeResult: 'ny',
      levelSpeedCoefficient: 'iZo',
      upgradeBaseTicks: 'hho',
      workRarityOverflow: 'T9',
      bonusMinimumUncommon: 'Gx',
      levelXp: 'Hs',
      skillPet: '_io',
      skillPetChance: 'v8',
      dungeonKeyFragmentId: 'fc',
      dungeonKeyBaseTicks: 'xTo',
      dungeonKeyFragmentChance: 'STo',
      dungeonKeyFragmentRarityMultiplier: '_Y',
      bosses: 'Eo',
      bossUnlockLevel: 'cr',
      bossFeedRecipe: 'Vx',
      bossFeedParts: 'KTo',
      bossUsesFarmingSpeed: 'rae',
      bossHeartLayout: 'La',
      bossKrakenLayout: 'ti',
      bossColonyLayout: 'Uu',
      bossBlightLayout: 'Ai',
      bossSiegeLayout: 'Vl',
      dungeonKeyFragmentRarityThresholds: 'Zno',
    },
  },
};

const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');

function extractSnapshot(snapshot, sourceInfo, exportsMap, exportGroups = {}) {
  const source = fs.readFileSync(snapshot, 'utf8');
  if (hash(source) !== sourceInfo.sha256)
    throw Error(
      'Unreviewed upstream snapshot: review source metadata, export mappings and signatures before extraction',
    );
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', ranges: true });
  const declarations = new Map();
  for (const node of ast.body) {
    if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration')
      declarations.set(node.id.name, {
        name: node.id.name,
        start: node.start,
        end: node.end,
        text: source.slice(node.start, node.end),
      });
    if (node.type === 'VariableDeclaration')
      for (const d of node.declarations) {
        // Keep destructuring together, so dependent constants retain original initialization.
        const ids = [];
        const walk = (n) => {
          if (!n) return;
          if (n.type === 'Identifier') ids.push(n.name);
          else if (n.type === 'ObjectPattern') n.properties.forEach((p) => walk(p.value));
          else if (n.type === 'ArrayPattern') n.elements.forEach(walk);
        };
        walk(d.id);
        const entry = {
          name: ids.join(','),
          start: d.start,
          end: d.end,
          text: node.kind + ' ' + source.slice(d.start, d.end) + ';',
        };
        ids.forEach((id) => declarations.set(id, entry));
      }
  }
  const selected = new Set();
  const allowed = new Set([
    'WeakSet',
    'WeakMap',
    'Uint8Array',
    'Uint16Array',
    'Uint32Array',
    'Int16Array',
    'Int32Array',
    'Float64Array',
    'Math',
    'Map',
    'Set',
    'Number',
    'Object',
    'Array',
    'String',
    'Error',
    'Date',
    'Boolean',
    'Infinity',
    'NaN',
    'undefined',
    'JSON',
    'RegExp',
    'parseInt',
    'parseFloat',
  ]);
  function collect(name) {
    const d = declarations.get(name);
    if (!d) throw Error('Missing declaration ' + name);
    if (selected.has(d)) return;
    selected.add(d);
    const a = parse(d.text, { ecmaVersion: 'latest', sourceType: 'module', ranges: true });
    const refs = analyze(a, { ecmaVersion: 2024, sourceType: 'module' }).globalScope.through.map(
      (r) => r.identifier.name,
    );
    for (const dep of new Set(refs))
      if (declarations.has(dep)) collect(dep);
      else if (!allowed.has(dep) && !(name === 'Dhe' && dep === 'globalThis'))
        throw Error(`Unexpected external dependency ${dep} in ${name}`);
  }
  Object.values(exportsMap).forEach(collect);
  for (const group of Object.values(exportGroups)) Object.values(group).forEach(collect);
  const ordered = [...selected].sort((a, b) => a.start - b.start);
  const workTimeSource = {
    sourceVersion: sourceInfo.changelogVersion,
    sourceUrl: sourceInfo.sourceUrl,
    sha256: sourceInfo.sha256,
  };
  const groupedCode = Object.entries(exportGroups)
    .map(([name, group]) => {
      const members = Object.entries(group).map(([key, symbol]) => `  ${key}: ${symbol}`);
      if (name === 'bossWorkTimeGame')
        members.push(`  source: Object.freeze(${JSON.stringify(workTimeSource)})`);
      return `export const ${name} = Object.freeze({\n${members.join(',\n')}\n});\n`;
    })
    .join('');
  const moduleCode =
    '// GENERATED from reviewed vendor snapshots. Do not edit.\n' +
    ordered.map((d) => d.text).join('\n') +
    '\nexport { ' +
    Object.entries(exportsMap)
      .map(([alias, name]) => `${name} as ${alias}`)
      .join(', ') +
    ' };\n' +
    groupedCode;
  const manifest = JSON.stringify(
    {
      ...sourceInfo,
      exports: exportsMap,
      exportGroups,
      declarations: ordered.map(({ name, start, end, text }) => ({ name, start, end, sha256: hash(text) })),
      overrides: [],
    },
    null,
    2,
  );
  return { moduleCode, manifest, count: ordered.length };
}

const dungeonWorker = {
  path: 'vendor/depthssim.worker-B32ATE3V.js',
  sourceUrl: 'https://deepveinidle.com/assets/depthssim.worker-B32ATE3V.js',
  sha256: '6586a187fdcf6bfc0a868e6eb5c2473640f2382b33941e0d5431492eb89229c8',
};
const workerSource = fs.readFileSync(dungeonWorker.path, 'utf8');
if (hash(workerSource) !== dungeonWorker.sha256) throw Error('Unreviewed dungeon Worker snapshot');
if (
  !fs
    .readFileSync('vendor/game-original.js', 'utf8')
    .includes('/assets/' + dungeonWorker.path.split('/').at(-1))
)
  throw Error('Dungeon Worker does not match the client snapshot');
const observedWorker = instrumentDungeonWorker(workerSource);
dungeonWorker.observed = { path: 'src/dungeon-observed-worker.js', sha256: hash(observedWorker) };
const workerBody = parse(workerSource, { ecmaVersion: 'latest', sourceType: 'module' }).body[0].expression
  .callee.body.body;
const workerVariables = new Map(
  workerBody
    .filter((node) => node.type === 'VariableDeclaration')
    .flatMap((node) => node.declarations.map(({ id, init }) => [id.name, init])),
);
const workerValue = (node) => workerSource.slice(node.start, node.end);
const dungeonConfigRules = {
  wellFed: workerVariables.get('$').properties.find((property) => property.key.name === 'wellFed').value,
  signature: workerVariables.get('Ue'),
  dust: workerVariables.get('rs'),
  wardRecovery: workerVariables.get('$A'),
  balmAccuracy: workerVariables.get('F4'),
  tonicDamageTaken: workerVariables.get('P4'),
};
const dungeonConfigCode =
  'export const dungeonConfigRules = Object.freeze({\n' +
  Object.entries(dungeonConfigRules)
    .map(([key, node]) => `  ${key}: ${workerValue(node)}`)
    .join(',\n') +
  '\n});\n';
const output = extractSnapshot(
  'vendor/game-original.js',
  current.sourceInfo,
  current.exportsMap,
  current.exportGroups,
);
fs.mkdirSync('src', { recursive: true });
fs.writeFileSync('src/upstream.js', output.moduleCode + dungeonConfigCode);
fs.writeFileSync(dungeonWorker.observed.path, observedWorker);
fs.writeFileSync(
  'vendor/manifest.json',
  JSON.stringify({ ...JSON.parse(output.manifest), dungeonWorker }, null, 2),
);
console.log(`Extracted ${output.count} original declarations into src/upstream.js.`);
