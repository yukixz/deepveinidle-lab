import fs from 'node:fs';
import crypto from 'node:crypto';
import {parse} from 'acorn';
import {analyze} from 'eslint-scope';
import {instrumentDungeonWorker} from './dungeon-observation.mjs';

// Reviewed symbol mappings for the exact public bundles identified by SHA-256.
const current = {
  "sourceInfo": {
    "sourceUrl": "https://deepveinidle.com/assets/index-D6kFHN6_.js",
    "retrieved": "2026-12-01",
    "changelogVersion": "1.0.1233",
    "sha256": "3ff695d73c73cf7a44baf97ef9c7b37f37710cd69846bd1ecae5371c07f0fb1b"
  },
  "exportsMap": {
    "features": "se",
    "skillOutfits": "Kb",
    "outfitXpBonus": "e$o",
    "skillOffhandBonus": "oP",
    "houseLevelLimit": "wY",
    "questDay": "lw",
    "questWeek": "Uao",
    "monsters": "Vl",
    "equipment": "uT",
    "items": "Cc",
    "marketCategories": "Qf",
    "marketFamilies": "yto",
    "marketFamily": "nP",
    "gear": "gs",
    "item": "ne",
    "canSell": "Ni",
    "canTradeItem": "gi",
    "vendorPrice": "jm",
    "encode": "qn",
    "withRarity": "Se",
    "levelXp": "ps",
    "level": "Ye",
    "maxLevel": "Jm",
    "accuracy": "S1",
    "maxHit": "$d",
    "evasion": "Zu",
    "hitChance": "Gd",
    "magic": "kh",
    "style": "Ah",
    "attackTicks": "wk",
    "maxHp": "za",
    "equipmentSlots": "Rd",
    "masteries": "km",
    "rooms": "Gs",
    "foodBuff": "H2",
    "validEatAt": "Z3o",
    "preferredBankFood": "NG",
    "cropDuration": "Guo",
    "isCrop": "fao",
    "damageReduction": "z6",
    "brewScale": "Xn",
    "warriorAccuracyBonus": "aMo",
    "warriorMaxHitBonus": "iao",
    "nourishHealingBonus": "aao",
    "hasteAttackSpeedBonus": "sao",
    "combine": "xi",
    "tickMs": "eT",
    "strength": "Xoe",
    "armour": "S3o",
    "magicDefenceScale": "bL",
    "maxEnhancement": "Nr",
    "potions": "Ic",
    "recipes": "xe",
    "translations": "r6",
    "worldTranslations": "ybe",
    "uiTranslations": "Bge",
    "homeTranslations": "Lge",
    "houseBonus": "ag",
    "houseDamageCap": "c3o",
    "masteryRankLimit": "lh",
    "masteryRankCost": "pd",
    "masteryTotalCost": "yXo",
    "masteriesTotalCost": "jf",
    "masteryEarnedPoints": "lb",
    "collectionPoints": "LP",
    "collectionItems": "dk",
    "combatTick": "cee",
    "killMonster": "aee",
    "combatRarityMultiplier": "tee",
    "rarityThresholds": "pr",
    "mountRarityThresholds": "zg",
    "mountChance": "noe",
    "baseAttackTicks": "wh",
    "combatPetChance": "yT",
    "combatPetItem": "_$o",
    "isPet": "Yi",
    "voidShardChance": "oee",
    "voidShardQuantity": "eee",
    "voidShardItemId": "Ul",
    "mountItemId": "pb",
    "abyssalGoldBonus": "rao",
    "baseItemId": "io",
    "itemTier": "ee",
    "coinItemId": "os",
    "hotSkill": "G5",
    "masteryOfflineBaseHours": "bXo",
    "predict": "FH",
    "offline": "LL",
    "tick": "NFo",
    "world": "V",
    "startFight": "R2",
    "resetActivity": "ms",
    "depositPack": "tso",
    "homeBank": "a$",
    "combatTargetTile": "ice",
    "nearbyTile": "Es",
    "predictionStartTick": "JS",
    "predictionChunkTicks": "gF",
    "allSkills": "wa",
    "createContext": "Udo",
    "fullFoodLoad": "cp",
    "perks": "oL",
    "hotXp": "tAo",
    "hotRare": "aAo",
    "tools": "wdo",
    "tool": "zr",
    "toolLuck": "mp",
    "equipmentLuck": "xv",
    "brewRarityMultiplier": "xno",
    "houseRarityMultiplier": "L5",
    "masteryMultiplier": "pn",
    "mountSpeed": "PT",
    "randomFloat": "Ls",
    "canEnhance": "Yc",
    "enhanceChance": "WY",
    "enhanceCost": "qc",
    "enhanceXp": "pae",
    "enhanceTicks": "yd",
    "protectionMin": "rs",
    "startWork": "Nl",
    "workChance": "X5o",
    "workModifiers": "E7",
    "recipeInputs": "fn",
    "burnChance": "z5o",
    "workXpMultiplier": "q2",
    "caughtChance": "_5o",
    "packCapacity": "Qs",
    "lootBoxItemId": "k1",
    "nearestWorkSite": "Cb",
    "depotGatheringSite": "q7",
    "armourMultiplier": "UP",
    "restock": "Epo",
    "upgradeRecipes": "bg",
    "upgradeResult": "uw",
    "upgradeMaterials": "T2",
    "recipeLevel": "ZX",
    "windowModifiers": "rf",
    "hotRarityMultiplier": "fP",
    "skillPet": "Tto",
    "skillPetChance": "$6",
    "itemSupportsRarity": "nw",
    "bonusMinimumUncommon": "Zv",
    "addPack": "Qi",
    "enhancementTargetLimit": "lY",
    "enhanceMasteryMultiplier": "jDo",
    "enhanceMasteryBonusCap": "r7",
    "recipeRarity": "k2",
    "recipeOutput": "d1",
    "collectionExcluded": "Yao",
    "startUpgrade": "E5o",
    "upgradeSiteJob": "S7",
    "upgradeWorkTicks": "V5",
    "itemEnhancementLimit": "wi",
    "rollPlayerDamage": "Doe",
    "createPlayer": "Vao",
    "dungeonZones": "Jo",
    "dungeonFoeNames": "Rge",
    "dungeonPaths": "K1",
    "enabledDungeonPaths": "Jn",
    "dungeonDust": "$h",
    "dungeonToolSlot": "q_",
    "dungeonSupplyItem": "Y1o",
    "dungeonSupplyDefinition": "rT",
    "dungeonActiveMasteries": "Yy",
    "activeBrewTier": "YVo",
    "applyDungeonPicks": "S6o",
    "summarizeDungeon": "ige",
    "dungeonBrewKinds": "VG",
    "dungeonChestLoot": "NQ",
    "dungeonChestKey": "x5",
    "dungeonChestGearRarity": "JGo",
    "dungeonChestQuarterGuarantee": "eT",
    "brewDurationTicks": "Tv",
    "unfinishedGear": "Xr",
    "encodeRelics": "Yb",
    "itemRelics": "Dc",
    "itemEnhancement": "Lo",
    "enhanceRules": "Xs",
    "enhanceProtectedFailTo": "wg",
    "enhancePityChance": "lae",
    "enhancePityActive": "D2",
    "enhancePityBucket": "i7",
    "enhancePityKey": "WDo",
    "enhancePityRead": "EDo",
    "enhanceShardId": "Ul",
    "enhanceScrollId": "wr",
    "enhanceEssenceId": "br",
    "enhanceCoreId": "Mu",
    "dungeonKeyTier": "gto",
    "dungeonKeyChance": "Y$o",
    "dungeonKeyBaseTicks": "H$o",
    "isDungeonKey": "sP",
    "worldEarringBonus": "og",
    "earringIds": "jl",
    "packmasterCoatId": "Vs",
    "packmasterMoveBonus": "sto",
    "packmasterSlotBonus": "L_",
    "bosskeeperTonicId": "xr"
  },
  "exportGroups": {
    "bossFeedRules": {
      "rawBosses": "Eo",
      "rooms": "T$o",
      "makePlayer": "Vao",
      "pointsBase": "Yv",
      "markMultiplier": "aY",
      "outfitContribution": "szo",
      "contributionBonus": "gne",
      "chestThreshold": "Wc",
      "feedXp": "LTo",
      "feedRecipe": "x2",
      "fuelItemsPerBatch": "uc",
      "fuelBurnTicks": "zTo",
      "feedUsesFarmingSpeed": "I_o",
      "productionXp": "Jce",
      "equippedSkillTool": "KL",
      "materialSavingSkill": "Rce",
      "swiftSpeedBonus": "HP",
      "essenceItemId": "Gc",
      "essenceItemsPerTick": "_5",
      "essenceBatchSize": "$To",
      "item": "ne",
      "itemList": "Cc",
      "gear": "gs",
      "tool": "zr",
      "decodeBase": "io",
      "tier": "ee",
      "withRarity": "Se",
      "encode": "qn",
      "level": "Ye",
      "levelXp": "ps",
      "workSpeed": "E7",
      "inventoryCapacity": "Qs",
      "mountStride": "PT",
      "brewStrength": "Xn",
      "masteryMultiplier": "pn",
      "sideSkillBonus": "oP",
      "workXpMultiplier": "q2",
      "perkList": "oL",
      "maxLevel": "Jm",
      "maxEnhancement": "Nr",
      "masteryRankLimit": "lh",
      "houseLevelLimit": "wY",
      "canEnhance": "Yc"
    },
    "bossWorkTimeGame": {
      "tickMs": "eT",
      "recipes": "xe",
      "upgradeRecipes": "bg",
      "items": "Cc",
      "item": "ne",
      "coinItemId": "os",
      "recipeInputs": "fn",
      "recipeOutput": "d1",
      "itemSupportsRarity": "nw",
      "rarityThresholds": "pr",
      "hotRarityMultiplier": "fP",
      "world": "V",
      "siteEntrance": "Es",
      "walkPath": "ST",
      "withRarity": "Se",
      "baseItemId": "io",
      "itemTier": "ee",
      "upgradeMaterials": "T2",
      "upgradeResult": "uw",
      "levelSpeedCoefficient": "JNo",
      "upgradeBaseTicks": "Bso",
      "bonusMinimumUncommon": "Zv",
      "levelXp": "ps",
      "skillPet": "Tto",
      "skillPetChance": "$6",
      "dungeonKeyTier": "gto",
      "dungeonKeyBaseTicks": "H$o",
      "dungeonKeyChance": "Y$o",
      "bosses": "Eo",
      "bossUnlockLevel": "Vr",
      "bossFeedRecipe": "x2",
      "bossFeedParts": "j$o",
      "bossUsesFarmingSpeed": "I_o",
      "bossHeartLayout": "Aa",
      "bossKrakenLayout": "jn",
      "bossColonyLayout": "du",
      "bossBlightLayout": "ui",
      "bossSiegeLayout": "Al"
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
const selected=new Set(); const allowed=new Set(['WeakSet','WeakMap','Uint8Array','Uint16Array','Uint32Array','Int16Array','Int32Array','Float64Array','Math','Map','Set','Number','Object','Array','String','Error','Date','Boolean','Infinity','undefined','JSON','RegExp','parseInt','parseFloat']);
function collect(name){
 const d=declarations.get(name);if(!d)throw Error('Missing declaration '+name);if(selected.has(d))return;selected.add(d);
 const a=parse(d.text,{ecmaVersion:'latest',sourceType:'module',ranges:true});
 const refs=analyze(a,{ecmaVersion:2024,sourceType:'module'}).globalScope.through.map(r=>r.identifier.name);
 for(const dep of new Set(refs))if(declarations.has(dep))collect(dep);else if(!allowed.has(dep)&&!(name==='uoe'&&dep==='globalThis'))throw Error(`Unexpected external dependency ${dep} in ${name}`);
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
  path:'vendor/depthssim.worker-CRHS5vQp.js',
  sourceUrl:'https://deepveinidle.com/assets/depthssim.worker-CRHS5vQp.js',
  sha256:'28f47dc811ddca107a3182ebf025dfa7d6a84006cf751c493b5c4d6f73fb8a77'
};
const workerSource=fs.readFileSync(dungeonWorker.path,'utf8');
if(hash(workerSource)!==dungeonWorker.sha256)
 throw Error('Unreviewed dungeon Worker snapshot');
if(!fs.readFileSync('vendor/game-original.js','utf8').includes('/assets/'+dungeonWorker.path.split('/').at(-1)))
 throw Error('Dungeon Worker does not match the client snapshot');
const observedWorker=instrumentDungeonWorker(workerSource);
dungeonWorker.observed={path:'src/dungeon-observed-worker.js',sha256:hash(observedWorker)};
const output = extractSnapshot('vendor/game-original.js', current.sourceInfo, current.exportsMap, current.exportGroups);
fs.mkdirSync('src',{recursive:true});
fs.writeFileSync('src/upstream.js', output.moduleCode);
fs.writeFileSync(dungeonWorker.observed.path,observedWorker);
fs.writeFileSync('vendor/manifest.json', JSON.stringify({...JSON.parse(output.manifest), dungeonWorker},null,2));
console.log(`Extracted ${output.count} original declarations into src/upstream.js.`);
