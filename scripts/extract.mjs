import fs from 'node:fs';
import crypto from 'node:crypto';
import { parse } from 'acorn';
import { analyze } from 'eslint-scope';
import { instrumentDungeonWorker } from './dungeon-observation.mjs';

// Reviewed symbol mappings for the exact public bundles identified by SHA-256.
const current = {
  sourceInfo: {
    sourceUrl: 'https://deepveinidle.com/assets/index-R2-3baQE.js',
    retrieved: '2026-12-09',
    changelogVersion: '1.0.1236',
    sha256: 'b7dab45ef9fc0292caaf1fe1964efaf5602287b2abbaaa39d6d696b6b7a57a26',
  },
  exportsMap: {
    features: 'ee',
    skillOutfits: 'xw',
    outfitXpBonus: 'EFo',
    skillOffhandBonus: 'R7',
    houseLevelLimit: 'GY',
    questDay: 'Ow',
    questWeek: 'wro',
    monsters: 'Ll',
    equipment: 'NT',
    items: 'sc',
    marketCategories: 'cg',
    marketFamilies: 'Pno',
    marketFamily: 'E$',
    gear: 'ys',
    item: 're',
    canSell: 'ar',
    canTradeItem: 'Tn',
    vendorPrice: 'xg',
    encode: '_n',
    withRarity: 'ne',
    levelXp: 'Ss',
    level: 'we',
    maxLevel: 'Dg',
    accuracy: 'p1',
    maxHit: 'eu',
    dungeonOutfitDamageMultiplier: 'J3o',
    dungeonOutfitAttackSpeedMultiplier: 'Z3o',
    minHit: 'qY',
    weaponHitFloorFactor: 'Kh',
    evasion: 'Rf',
    hitChance: 'ou',
    magic: 'Oh',
    style: 'Jh',
    attackTicks: 'bv',
    maxHp: 'Ja',
    equipmentSlots: 'lu',
    masteries: 'Jm',
    rooms: 'Hs',
    foodBuff: 'Fx',
    foodHealing: 'jJ',
    validEatAt: 'K5o',
    preferredBankFood: 'eA',
    cropDuration: 'Ago',
    isCrop: 'Bio',
    damageReduction: 'iI',
    brewScale: 'ni',
    warriorAccuracyBonus: 'KTo',
    warriorMaxHitBonus: 'Aio',
    nourishHealingBonus: 'Gio',
    hasteAttackSpeedBonus: 'Yio',
    combine: 'Li',
    tickMs: 'AT',
    strength: 'sle',
    armour: 'u5o',
    magicDefenceScale: 'DI',
    maxEnhancement: 'sl',
    potions: 'id',
    recipes: 'He',
    translations: 'FT',
    worldTranslations: 'uxe',
    uiTranslations: 'F2e',
    homeTranslations: 'D2e',
    houseBonus: 'Eg',
    houseDamageCap: 'JRo',
    masteryRankLimit: 'Dh',
    masteryRankCost: 'Ld',
    masteryTotalCost: 'Hte',
    masteriesTotalCost: 'vp',
    masteryEarnedPoints: 'Kb',
    collectionPoints: 'y9',
    collectionItems: 'cv',
    combatTick: 'yle',
    killMonster: 'ule',
    combatRarityMultiplier: 'dle',
    rarityThresholds: 'Fi',
    mountRarityThresholds: 'Yb',
    mountChance: 'pre',
    baseAttackTicks: 'Kh',
    combatPetChance: 'VT',
    combatPetItem: 'CDo',
    isPet: 'Ii',
    voidShardChance: 'hle',
    voidShardQuantity: 'cle',
    voidShardItemId: 'fh',
    mountItemId: '_b',
    abyssalGoldBonus: 'Mio',
    baseItemId: 'no',
    itemTier: 'Oo',
    coinItemId: 'ns',
    hotSkill: 'r4',
    masteryOfflineBaseHours: 'xte',
    predict: 'ZI',
    offline: 'VR',
    tick: 'jBo',
    world: 'J',
    startFight: 'Ex',
    resetActivity: 'ws',
    depositPack: 'Aro',
    homeBank: 'pA',
    combatTargetTile: 'Dbe',
    nearbyTile: 'Ws',
    predictionStartTick: 'VH',
    predictionChunkTicks: 'XR',
    allSkills: 'wa',
    createContext: 'Xmo',
    fullFoodLoad: 'Lp',
    perks: 'pI',
    hotXp: 'g0',
    hotRare: 'KDo',
    tools: 'wmo',
    tool: 'ci',
    toolLuck: 'Np',
    equipmentLuck: 'v2',
    brewRarityMultiplier: 'oho',
    houseRarityMultiplier: 'S4',
    masteryMultiplier: 'cn',
    mountSpeed: 'GI',
    randomFloat: '_s',
    canEnhance: 'Xc',
    enhanceChance: 'KY',
    enhanceCost: 'ed',
    enhanceXp: 'xce',
    enhanceTicks: 'Od',
    protectionMin: 'us',
    startWork: 'rh',
    workChance: 'tWo',
    workModifiers: 'V4',
    recipeInputs: 'kn',
    burnChance: 'Zlo',
    workXpMultiplier: 'Lx',
    caughtChance: 'gj',
    packCapacity: 'wn',
    lootBoxItemId: 'd1',
    holidayLootBoxes: 'xRo',
    nearestWorkSite: 'Gg',
    depotGatheringSite: 'ZR',
    armourMultiplier: 'H9',
    restock: 'Iwo',
    upgradeRecipes: 'If',
    upgradeResult: 'zw',
    upgradeMaterials: 'Bx',
    recipeLevel: 'sZ',
    windowModifiers: 'Pf',
    hotRarityMultiplier: 'kte',
    skillPet: 'oio',
    skillPetChance: 'P8',
    itemSupportsRarity: 'Pw',
    bonusMinimumUncommon: 'tx',
    addPack: 'dr',
    enhancementTargetLimit: 'fY',
    enhanceMasteryMultiplier: 'F4o',
    enhanceMasteryBonusCap: 'I9',
    recipeRarity: 'Yx',
    recipeOutput: 'w2',
    collectionExcluded: 'Vio',
    startUpgrade: 'Nqo',
    upgradeSiteJob: 'tj',
    upgradeWorkTicks: 'C4',
    itemEnhancementLimit: 'ui',
    rollPlayerDamage: 'Lre',
    createPlayer: 'Sro',
    dungeonZones: 'Jo',
    dungeonFoeNames: 'b2e',
    dungeonPaths: 'Xw',
    enabledDungeonPaths: 'li',
    dungeonDust: 'Vh',
    dungeonSignature: 'c$',
    dungeonToolSlot: 'DV',
    dungeonSupplyItem: 'z2o',
    dungeonSupplyDefinition: 'WT',
    dungeonActiveMasteries: 'w0',
    activeBrewTier: 'Fse',
    applyDungeonPicks: 'b7o',
    summarizeDungeon: 'jve',
    dungeonBrewKinds: 'lA',
    brewDurationTicks: 'D2',
    unfinishedGear: 'll',
    encodeRelics: 'kg',
    itemRelics: 'ec',
    itemEnhancement: 'Ko',
    enhanceRules: 'en',
    enhanceProtectedFailTo: 'Zg',
    enhancePityChance: 'gce',
    enhancePityActive: 'Cx',
    enhancePityBucket: 'L9',
    enhancePityKey: 'S4o',
    enhancePityRead: 'H4o',
    enhanceShardId: 'fh',
    enhanceScrollId: 'Rr',
    enhanceEssenceId: 'Tr',
    enhanceCoreId: 'af',
    dungeonKeyBaseTicks: 'lDo',
    isDungeonKey: 't4',
    worldEarringBonus: 'uh',
    wardenReviveFraction: 'RFo',
    earringIds: 'An',
    packmasterCoatId: 'tn',
    packmasterMoveBonus: 'CFo',
    packmasterSlotBonus: 'BV',
    bosskeeperTonicId: 'qr',
    bosskeeperTonicContribution: 'k2',
    veinBlessingXpMultiplier: 'hR',
    veinBlessingRarityMultiplier: 'cR',
    materialSaveChance: 'J2',
    dungeonKeyFragmentId: 'ac',
    dungeonKeyFragmentChance: 'hDo',
    dungeonKeyFragmentRarityMultiplier: 'HY',
    workRarityMultiplier: 'Z2',
    workSpeedOverflow: 'eho',
    workOverflowRarityBonus: 'O7',
    dungeonKeyFragmentRarityThresholds: 'nno',
    steadfastWorkBonus: 'qpe',
    workUncappedRate: 'eWo',
  },
  exportGroups: {
    dungeonChestRules: {
      keyId: 'Ri',
      keyMultiplier: 'cFo',
      coins: 'ano',
      relicMean: 'DQo',
      heartChance: 't1',
      heartPityChests: 'AT',
      scrollId: 'e1',
      scrollChance: 'eno',
      potionChance: 'MT',
      potionMin: 'dY',
      potionMax: 'uY',
      earringChance: 'x8',
      coatChance: 'S8',
      tonicChance: 'H8',
      gearTierChances: 'KT',
      earringKinds: 'PT',
      gearTier: 'WV',
    },
    bossFeedRules: {
      rawBosses: 'qo',
      rooms: 'bDo',
      makePlayer: 'Sro',
      pointsBase: 'H2',
      markMultiplier: 'lY',
      outfitContribution: 'CZo',
      contributionBonus: 'Hue',
      chestThreshold: 'td',
      feedXp: 'ACo',
      feedRecipe: 'Ax',
      fuelItemsPerBatch: '_d',
      fuelBurnTicks: 'ulo',
      feedUsesFarmingSpeed: 'kee',
      productionXp: 'sho',
      equippedSkillTool: 'aP',
      materialSavingSkill: 'nwe',
      swiftSpeedBonus: 'a9',
      essenceItemId: 'Qc',
      essenceItemsPerTick: 'T4',
      essenceBatchSize: 'gCo',
      item: 're',
      itemList: 'sc',
      gear: 'ys',
      tool: 'ci',
      decodeBase: 'no',
      tier: 'Oo',
      withRarity: 'ne',
      encode: '_n',
      level: 'we',
      levelXp: 'Ss',
      workSpeed: 'V4',
      inventoryCapacity: 'wn',
      mountStride: 'GI',
      brewStrength: 'ni',
      masteryMultiplier: 'cn',
      sideSkillBonus: 'R7',
      workXpMultiplier: 'Lx',
      perkList: 'pI',
      maxLevel: 'Dg',
      maxEnhancement: 'sl',
      masteryRankLimit: 'Dh',
      houseLevelLimit: 'GY',
      canEnhance: 'Xc',
    },
    bossWorkTimeGame: {
      tickMs: 'AT',
      recipes: 'He',
      upgradeRecipes: 'If',
      items: 'sc',
      item: 're',
      coinItemId: 'ns',
      recipeInputs: 'kn',
      recipeOutput: 'w2',
      itemSupportsRarity: 'Pw',
      rarityThresholds: 'Fi',
      hotRarityMultiplier: 'kte',
      world: 'J',
      siteEntrance: 'Ws',
      walkPath: 'eR',
      withRarity: 'ne',
      baseItemId: 'no',
      itemTier: 'Oo',
      upgradeMaterials: 'Bx',
      upgradeResult: 'zw',
      levelSpeedCoefficient: 'kVo',
      upgradeBaseTicks: 'flo',
      workRarityOverflow: 'O7',
      bonusMinimumUncommon: 'tx',
      levelXp: 'Ss',
      skillPet: 'oio',
      skillPetChance: 'P8',
      dungeonKeyFragmentId: 'ac',
      dungeonKeyBaseTicks: 'lDo',
      dungeonKeyFragmentChance: 'hDo',
      dungeonKeyFragmentRarityMultiplier: 'HY',
      bosses: 'qo',
      bossUnlockLevel: 'hr',
      bossFeedRecipe: 'Ax',
      bossFeedParts: 'ADo',
      bossUsesFarmingSpeed: 'kee',
      bossHeartLayout: 'Wa',
      bossKrakenLayout: 'oi',
      bossColonyLayout: 'Iu',
      bossBlightLayout: '$i',
      bossSiegeLayout: 'zl',
      dungeonKeyFragmentRarityThresholds: 'nno',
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
      else if (!allowed.has(dep) && !(name === 'vre' && dep === 'globalThis'))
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
  path: 'vendor/depthssim.worker-BU4j9UC3.js',
  sourceUrl: 'https://deepveinidle.com/assets/depthssim.worker-BU4j9UC3.js',
  sha256: '7300cd1a08d0765ae9b1245484fadc1406848a6a0d9844c4cf9560b78670ec16',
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
  wellFed: workerVariables.get('V').properties.find((property) => property.key.name === 'wellFed').value,
  signature: workerVariables.get('We'),
  dust: workerVariables.get('is'),
  wardRecovery: workerVariables.get('PA'),
  balmAccuracy: workerVariables.get('M4'),
  tonicDamageTaken: workerVariables.get('R4'),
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
