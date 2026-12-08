import fs from 'node:fs';
import crypto from 'node:crypto';
import {parse} from 'acorn';
import {analyze} from 'eslint-scope';
import {instrumentDungeonWorker} from './dungeon-observation.mjs';

// Reviewed symbol mappings for the exact public bundles identified by SHA-256.
const current = {
  "sourceInfo": {
    "sourceUrl": "https://deepveinidle.com/assets/index-BpsmCjz-.js",
    "retrieved": "2026-12-06",
    "changelogVersion": "1.0.1235",
    "sha256": "c4e35a6b70f5a0d812f8151885d56ae80996f2ad825b2881b3b0230feceb2ea1"
  },
  "exportsMap": {
    "features": "te",
    "skillOutfits": "hw",
    "outfitXpBonus": "H$o",
    "skillOffhandBonus": "fK",
    "houseLevelLimit": "PG",
    "questDay": "Mw",
    "questWeek": "Dno",
    "monsters": "hh",
    "equipment": "_D",
    "items": "Oc",
    "marketCategories": "Pm",
    "marketFamilies": "tso",
    "marketFamily": "n5",
    "gear": "gs",
    "item": "ne",
    "canSell": "Ji",
    "canTradeItem": "$i",
    "vendorPrice": "Zm",
    "encode": "Kn",
    "withRarity": "ue",
    "levelXp": "ks",
    "level": "Se",
    "maxLevel": "lg",
    "accuracy": "z1",
    "maxHit": "Kd",
    "dungeonOutfitDamageMultiplier": "WMo",
    "dungeonOutfitAttackSpeedMultiplier": "qMo",
    "minHit": "oY",
    "weaponHitFloorFactor": "Th",
    "evasion": "gf",
    "hitChance": "Pd",
    "magic": "Ch",
    "style": "Kh",
    "attackTicks": "Ok",
    "maxHp": "Va",
    "equipmentSlots": "Xd",
    "masteries": "Fm",
    "rooms": "Ms",
    "foodBuff": "J2",
    "foodHealing": "fV",
    "validEatAt": "YTo",
    "preferredBankFood": "wA",
    "cropDuration": "Cpo",
    "isCrop": "Vso",
    "damageReduction": "JL",
    "brewScale": "ei",
    "warriorAccuracyBonus": "AFo",
    "warriorMaxHitBonus": "Nso",
    "nourishHealingBonus": "Pso",
    "hasteAttackSpeedBonus": "Kso",
    "combine": "Ci",
    "tickMs": "TD",
    "strength": "vse",
    "armour": "QDo",
    "magicDefenceScale": "S8",
    "maxEnhancement": "Jr",
    "potions": "Jc",
    "recipes": "He",
    "translations": "lL",
    "worldTranslations": "w0e",
    "uiTranslations": "q1e",
    "homeTranslations": "E1e",
    "houseBonus": "mg",
    "houseDamageCap": "WDo",
    "masteryRankLimit": "vh",
    "masteryRankCost": "Md",
    "masteryTotalCost": "NJo",
    "masteriesTotalCost": "np",
    "masteryEarnedPoints": "Gb",
    "collectionPoints": "QK",
    "collectionItems": "Ek",
    "combatTick": "Wse",
    "killMonster": "$se",
    "combatRarityMultiplier": "Mse",
    "rarityThresholds": "Hi",
    "mountRarityThresholds": "cb",
    "mountChance": "Dae",
    "baseAttackTicks": "Th",
    "combatPetChance": "oT",
    "combatPetItem": "y3o",
    "isPet": "Bi",
    "voidShardChance": "Yse",
    "voidShardQuantity": "Ase",
    "voidShardItemId": "ah",
    "mountItemId": "Tb",
    "abyssalGoldBonus": "Oso",
    "baseItemId": "so",
    "itemTier": "Xo",
    "coinItemId": "ss",
    "hotSkill": "l5",
    "masteryOfflineBaseHours": "KJo",
    "predict": "O8",
    "offline": "JT",
    "tick": "H4o",
    "world": "J",
    "startFight": "ix",
    "resetActivity": "ms",
    "depositPack": "Pno",
    "homeBank": "FA",
    "combatTargetTile": "_fe",
    "nearbyTile": "Ts",
    "predictionStartTick": "bH",
    "predictionChunkTicks": "QT",
    "allSkills": "ba",
    "createContext": "opo",
    "fullFoodLoad": "Gp",
    "perks": "n8",
    "hotXp": "zy",
    "hotRare": "A3o",
    "tools": "Hfo",
    "tool": "ii",
    "toolLuck": "Mp",
    "equipmentLuck": "zv",
    "brewRarityMultiplier": "pro",
    "houseRarityMultiplier": "x5",
    "masteryMultiplier": "Fn",
    "mountSpeed": "b8",
    "randomFloat": "Ks",
    "canEnhance": "Lc",
    "enhanceChance": "iY",
    "enhanceCost": "_c",
    "enhanceXp": "Lie",
    "enhanceTicks": "Cd",
    "protectionMin": "hs",
    "startWork": "Vl",
    "workChance": "RCo",
    "workModifiers": "_7",
    "recipeInputs": "bn",
    "burnChance": "fro",
    "workXpMultiplier": "rx",
    "caughtChance": "U7",
    "packCapacity": "mn",
    "lootBoxItemId": "O1",
    "holidayLootBoxes": "lDo",
    "nearestWorkSite": "Qb",
    "depotGatheringSite": "oR",
    "armourMultiplier": "t7",
    "restock": "Ogo",
    "upgradeRecipes": "Ep",
    "upgradeResult": "Dw",
    "upgradeMaterials": "ax",
    "recipeLevel": "MV",
    "windowModifiers": "xf",
    "hotRarityMultiplier": "IJo",
    "skillPet": "pso",
    "skillPetChance": "TL",
    "itemSupportsRarity": "Gw",
    "bonusMinimumUncommon": "Y2",
    "addPack": "nr",
    "enhancementTargetLimit": "FG",
    "enhanceMasteryMultiplier": "pRo",
    "enhanceMasteryBonusCap": "w7",
    "recipeRarity": "z2",
    "recipeOutput": "W1",
    "collectionExcluded": "cno",
    "startUpgrade": "xCo",
    "upgradeSiteJob": "C7",
    "upgradeWorkTicks": "C5",
    "itemEnhancementLimit": "li",
    "rollPlayerDamage": "tse",
    "createPlayer": "Wno",
    "dungeonZones": "Vo",
    "dungeonFoeNames": "Y1e",
    "dungeonPaths": "m0",
    "enabledDungeonPaths": "si",
    "dungeonDust": "Ph",
    "dungeonSignature": "$Y",
    "dungeonToolSlot": "tQ",
    "dungeonSupplyItem": "Kko",
    "dungeonSupplyDefinition": "LD",
    "dungeonActiveMasteries": "Qy",
    "activeBrewTier": "Qoe",
    "applyDungeonPicks": "MIo",
    "summarizeDungeon": "Jye",
    "dungeonBrewKinds": "HA",
    "brewDurationTicks": "a2",
    "unfinishedGear": "tl",
    "encodeRelics": "jb",
    "itemRelics": "Oh",
    "itemEnhancement": "Ko",
    "enhanceRules": "Js",
    "enhanceProtectedFailTo": "Tg",
    "enhancePityChance": "Rie",
    "enhancePityActive": "tx",
    "enhancePityBucket": "b7",
    "enhancePityKey": "rRo",
    "enhancePityRead": "lRo",
    "enhanceShardId": "ah",
    "enhanceScrollId": "Yr",
    "enhanceEssenceId": "Gr",
    "enhanceCoreId": "ju",
    "dungeonKeyBaseTicks": "z$o",
    "isDungeonKey": "a5",
    "worldEarringBonus": "th",
    "wardenReviveFraction": "y$o",
    "earringIds": "Sn",
    "packmasterCoatId": "Zs",
    "packmasterMoveBonus": "k$o",
    "packmasterSlotBonus": "iQ",
    "bosskeeperTonicId": "$r",
    "bosskeeperTonicContribution": "_v",
    "veinBlessingXpMultiplier": "uT",
    "veinBlessingRarityMultiplier": "fT",
    "materialSaveChance": "x2",
    "dungeonKeyFragmentId": "jc",
    "dungeonKeyFragmentChance": "X$o",
    "dungeonKeyFragmentRarityMultiplier": "IG",
    "workRarityMultiplier": "S2",
    "workSpeedOverflow": "mro",
    "workOverflowRarityBonus": "GK",
    "dungeonKeyFragmentRarityThresholds": "wao",
    "steadfastWorkBonus": "Zce",
    "workUncappedRate": "TCo"
  },
  "exportGroups": {
    "dungeonChestRules": {
      "keyId": "Ai",
      "keyMultiplier": "XMo",
      "coins": "gao",
      "relicMean": "H_o",
      "heartChance": "C1",
      "heartPityChests": "TD",
      "scrollId": "R1",
      "scrollChance": "pao",
      "potionChance": "RD",
      "potionMin": "MG",
      "potionMax": "$G",
      "earringChance": "mL",
      "coatChance": "gL",
      "tonicChance": "bL",
      "gearTierChances": "OD",
      "earringKinds": "ND",
      "gearTier": "lQ"
    },
    "bossFeedRules": {
      "rawBosses": "Lo",
      "rooms": "a3o",
      "makePlayer": "Wno",
      "pointsBase": "Vv",
      "markMultiplier": "GG",
      "outfitContribution": "YQo",
      "contributionBonus": "Kle",
      "chestThreshold": "zc",
      "feedXp": "c5o",
      "feedRecipe": "Q2",
      "fuelItemsPerBatch": "Gc",
      "fuelBurnTicks": "w5o",
      "feedUsesFarmingSpeed": "hJo",
      "productionXp": "wro",
      "equippedSkillTool": "X8",
      "materialSavingSkill": "vpe",
      "swiftSpeedBonus": "BK",
      "essenceItemId": "Ic",
      "essenceItemsPerTick": "D5",
      "essenceBatchSize": "JRo",
      "item": "ne",
      "itemList": "Oc",
      "gear": "gs",
      "tool": "ii",
      "decodeBase": "so",
      "tier": "Xo",
      "withRarity": "ue",
      "encode": "Kn",
      "level": "Se",
      "levelXp": "ks",
      "workSpeed": "_7",
      "inventoryCapacity": "mn",
      "mountStride": "b8",
      "brewStrength": "ei",
      "masteryMultiplier": "Fn",
      "sideSkillBonus": "fK",
      "workXpMultiplier": "rx",
      "perkList": "n8",
      "maxLevel": "lg",
      "maxEnhancement": "Jr",
      "masteryRankLimit": "vh",
      "houseLevelLimit": "PG",
      "canEnhance": "Lc"
    },
    "bossWorkTimeGame": {
      "tickMs": "TD",
      "recipes": "He",
      "upgradeRecipes": "Ep",
      "items": "Oc",
      "item": "ne",
      "coinItemId": "ss",
      "recipeInputs": "bn",
      "recipeOutput": "W1",
      "itemSupportsRarity": "Gw",
      "rarityThresholds": "Hi",
      "hotRarityMultiplier": "IJo",
      "world": "J",
      "siteEntrance": "Ts",
      "walkPath": "sT",
      "withRarity": "ue",
      "baseItemId": "so",
      "itemTier": "Xo",
      "upgradeMaterials": "ax",
      "upgradeResult": "Dw",
      "levelSpeedCoefficient": "uzo",
      "upgradeBaseTicks": "Gio",
      "workRarityOverflow": "GK",
      "bonusMinimumUncommon": "Y2",
      "levelXp": "ks",
      "skillPet": "pso",
      "skillPetChance": "TL",
      "dungeonKeyFragmentId": "jc",
      "dungeonKeyBaseTicks": "z$o",
      "dungeonKeyFragmentChance": "X$o",
      "dungeonKeyFragmentRarityMultiplier": "IG",
      "bosses": "Lo",
      "bossUnlockLevel": "sl",
      "bossFeedRecipe": "Q2",
      "bossFeedParts": "p3o",
      "bossUsesFarmingSpeed": "hJo",
      "bossHeartLayout": "Fa",
      "bossKrakenLayout": "Xn",
      "bossColonyLayout": "Au",
      "bossBlightLayout": "xi",
      "bossSiegeLayout": "Il",
      "dungeonKeyFragmentRarityThresholds": "wao"
    }
  }
};

const hash=s=>crypto.createHash('sha256').update(s).digest('hex');

function extractSnapshot(snapshot,sourceInfo,exportsMap,exportGroups={}) {
const source = fs.readFileSync(snapshot,'utf8');
if(hash(source)!==sourceInfo.sha256)throw Error('Unreviewed upstream snapshot: review source metadata, export mappings and signatures before extraction');
const ast = parse(source,{ecmaVersion:'latest',sourceType:'module',ranges:true});
const declarations = new Map();
for (const node of ast.body) {
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') declarations.set(node.id.name,{name:node.id.name,start:node.start,end:node.end,text:source.slice(node.start,node.end)});
  if (node.type === 'VariableDeclaration') for(const d of node.declarations) {
    // Keep destructuring together, so dependent constants retain original initialization.
    const ids=[]; const walk=n=>{if(!n)return;if(n.type==='Identifier')ids.push(n.name);else if(n.type==='ObjectPattern')n.properties.forEach(p=>walk(p.value));else if(n.type==='ArrayPattern')n.elements.forEach(walk);};walk(d.id);
    const entry={name:ids.join(','),start:d.start,end:d.end,text:node.kind+' '+source.slice(d.start,d.end)+';'};
    ids.forEach(id=>declarations.set(id,entry));
  }
}
const selected=new Set(); const allowed=new Set(['WeakSet','WeakMap','Uint8Array','Uint16Array','Uint32Array','Int16Array','Int32Array','Float64Array','Math','Map','Set','Number','Object','Array','String','Error','Date','Boolean','Infinity','NaN','undefined','JSON','RegExp','parseInt','parseFloat']);
function collect(name){
 const d=declarations.get(name);if(!d)throw Error('Missing declaration '+name);if(selected.has(d))return;selected.add(d);
 const a=parse(d.text,{ecmaVersion:'latest',sourceType:'module',ranges:true});
 const refs=analyze(a,{ecmaVersion:2024,sourceType:'module'}).globalScope.through.map(r=>r.identifier.name);
 for(const dep of new Set(refs))if(declarations.has(dep))collect(dep);else if(!allowed.has(dep)&&!(name==='Eae'&&dep==='globalThis'))throw Error(`Unexpected external dependency ${dep} in ${name}`);
}
Object.values(exportsMap).forEach(collect);
for(const group of Object.values(exportGroups))Object.values(group).forEach(collect);
const ordered=[...selected].sort((a,b)=>a.start-b.start);
const workTimeSource={sourceVersion:sourceInfo.changelogVersion,sourceUrl:sourceInfo.sourceUrl,sha256:sourceInfo.sha256};
const groupedCode=Object.entries(exportGroups).map(([name,group])=>{
 const members=Object.entries(group).map(([key,symbol])=>`  ${key}: ${symbol}`);
 if(name==='bossWorkTimeGame')members.push(`  source: Object.freeze(${JSON.stringify(workTimeSource)})`);
 return `export const ${name} = Object.freeze({\n${members.join(',\n')}\n});\n`;
}).join('');
const moduleCode='// GENERATED from reviewed vendor snapshots. Do not edit.\n'+ordered.map(d=>d.text).join('\n')+'\nexport { '+Object.entries(exportsMap).map(([alias,name])=>`${name} as ${alias}`).join(', ')+' };\n'+groupedCode;
const manifest=JSON.stringify({...sourceInfo,exports:exportsMap,exportGroups,declarations:ordered.map(({name,start,end,text})=>({name,start,end,sha256:hash(text)})),overrides:[]},null,2);
return {moduleCode,manifest,count:ordered.length};
}

const dungeonWorker = {
  path:'vendor/depthssim.worker-wOJa15Kd.js',
  sourceUrl:'https://deepveinidle.com/assets/depthssim.worker-wOJa15Kd.js',
  sha256:'bd8becbc7761efcb92f5b9266969f829c5f54665c166e9c5dca1005fa1282d51'
};
const workerSource=fs.readFileSync(dungeonWorker.path,'utf8');
if(hash(workerSource)!==dungeonWorker.sha256)
 throw Error('Unreviewed dungeon Worker snapshot');
if(!fs.readFileSync('vendor/game-original.js','utf8').includes('/assets/'+dungeonWorker.path.split('/').at(-1)))
 throw Error('Dungeon Worker does not match the client snapshot');
const observedWorker=instrumentDungeonWorker(workerSource);
dungeonWorker.observed={path:'src/dungeon-observed-worker.js',sha256:hash(observedWorker)};
const workerBody=parse(workerSource,{ecmaVersion:'latest',sourceType:'module'}).body[0].expression.callee.body.body;
const workerVariables=new Map(workerBody
  .filter(node=>node.type==='VariableDeclaration')
  .flatMap(node=>node.declarations.map(({id,init})=>[id.name,init])));
const workerValue=node=>workerSource.slice(node.start,node.end);
const dungeonConfigRules={
  wellFed:workerVariables.get('J').properties.find(property=>property.key.name==='wellFed').value,
  signature:workerVariables.get('Ge'),
  dust:workerVariables.get('Ai'),
  wardRecovery:workerVariables.get('$q'),
  balmAccuracy:workerVariables.get('b4'),
  tonicDamageTaken:workerVariables.get('y4'),
};
const dungeonConfigCode='export const dungeonConfigRules = Object.freeze({\n'
  +Object.entries(dungeonConfigRules).map(([key,node])=>`  ${key}: ${workerValue(node)}`).join(',\n')
  +'\n});\n';
const output = extractSnapshot('vendor/game-original.js', current.sourceInfo, current.exportsMap, current.exportGroups);
fs.mkdirSync('src',{recursive:true});
fs.writeFileSync('src/upstream.js', output.moduleCode+dungeonConfigCode);
fs.writeFileSync(dungeonWorker.observed.path,observedWorker);
fs.writeFileSync('vendor/manifest.json', JSON.stringify({...JSON.parse(output.manifest), dungeonWorker},null,2));
console.log(`Extracted ${output.count} original declarations into src/upstream.js.`);
