import fs from 'node:fs';
import crypto from 'node:crypto';
import {parse} from 'acorn';
import {analyze} from 'eslint-scope';
import {instrumentDungeonWorker} from './dungeon-observation.mjs';

// Reviewed symbol mappings for the exact public bundles identified by SHA-256.
const current = {
  "sourceInfo": {
    "sourceUrl": "https://deepveinidle.com/assets/index-CPPQ2U3-.js",
    "retrieved": "2026-11-29",
    "changelogVersion": "1.0.1231",
    "sha256": "d7df4b5764ea6cde2817d8f9be6e5102036cf9ceb20247654f9bf6528eb09bae"
  },
  "exportsMap": {
    "features": "te",
    "skillOutfits": "lb",
    "outfitXpBonus": "NSo",
    "skillOffhandBonus": "mL",
    "houseLevelLimit": "GH",
    "questDay": "Mb",
    "questWeek": "Geo",
    "monsters": "Kl",
    "equipment": "cD",
    "items": "wc",
    "marketCategories": "Af",
    "marketFamilies": "aoo",
    "marketFamily": "kL",
    "gear": "cs",
    "item": "ie",
    "canSell": "Ei",
    "canTradeItem": "ui",
    "vendorPrice": "pm",
    "encode": "Jn",
    "withRarity": "Fe",
    "levelXp": "rs",
    "level": "Ye",
    "maxLevel": "Sm",
    "accuracy": "Ry",
    "maxHit": "dd",
    "evasion": "Wu",
    "hitChance": "cd",
    "magic": "lh",
    "style": "mh",
    "attackTicks": "F0",
    "maxHp": "Ka",
    "equipmentSlots": "Ru",
    "masteries": "zp",
    "rooms": "Ss",
    "foodBuff": "Bv",
    "preferredBankFood": "zY",
    "cropDuration": "Vho",
    "isCrop": "Xoo",
    "damageReduction": "Sq",
    "brewScale": "jn",
    "warriorAccuracyBonus": "UYo",
    "warriorMaxHitBonus": "joo",
    "nourishHealingBonus": "Ioo",
    "hasteAttackSpeedBonus": "Poo",
    "combine": "wi",
    "tickMs": "Q3",
    "strength": "BVo",
    "armour": "hAo",
    "magicDefenceScale": "Iq",
    "maxEnhancement": "Br",
    "potions": "Sd",
    "recipes": "xe",
    "translations": "I6",
    "worldTranslations": "Cue",
    "uiTranslations": "Zde",
    "homeTranslations": "oue",
    "houseBonus": "$m",
    "houseDamageCap": "oAo",
    "masteryRankLimit": "Jl",
    "masteryRankCost": "Zc",
    "masteryTotalCost": "DOo",
    "masteriesTotalCost": "_p",
    "masteryEarnedPoints": "Tw",
    "collectionPoints": "JL",
    "collectionItems": "Y0",
    "combatTick": "VVo",
    "killMonster": "jVo",
    "combatRarityMultiplier": "KVo",
    "rarityThresholds": "lr",
    "mountRarityThresholds": "bg",
    "mountChance": "dVo",
    "baseAttackTicks": "Qh",
    "combatPetChance": "yD",
    "combatPetItem": "BHo",
    "isPet": "vi",
    "voidShardChance": "IVo",
    "voidShardQuantity": "PVo",
    "voidShardItemId": "bc",
    "mountItemId": "qg",
    "abyssalGoldBonus": "Noo",
    "baseItemId": "lo",
    "itemTier": "ee",
    "coinItemId": "gs",
    "hotSkill": "v5",
    "masteryOfflineBaseHours": "$Oo",
    "predict": "PS",
    "offline": "cE",
    "tick": "nTo",
    "world": "Q",
    "startFight": "zv",
    "resetActivity": "ps",
    "depositPack": "Reo",
    "homeBank": "rG",
    "combatTargetTile": "une",
    "nearbyTile": "Rs",
    "predictionStartTick": "rS",
    "predictionChunkTicks": "kT",
    "allSkills": "da",
    "createContext": "gho",
    "fullFoodLoad": "If",
    "perks": "Dq",
    "hotXp": "NHo",
    "hotRare": "OHo",
    "tools": "Klo",
    "tool": "Lr",
    "toolLuck": "rb",
    "equipmentLuck": "Rk",
    "brewRarityMultiplier": "oao",
    "houseRarityMultiplier": "W5",
    "masteryMultiplier": "hn",
    "mountSpeed": "jD",
    "randomFloat": "qs",
    "canEnhance": "hc",
    "enhanceChance": "KH",
    "enhanceCost": "vc",
    "enhanceXp": "OQo",
    "enhanceTicks": "ad",
    "protectionMin": "os",
    "startWork": "bh",
    "workChance": "DDo",
    "workModifiers": "NI",
    "recipeInputs": "ln",
    "burnChance": "$Do",
    "workXpMultiplier": "_v",
    "caughtChance": "MDo",
    "packCapacity": "Us",
    "lootBoxItemId": "Cy",
    "nearestWorkSite": "Pf",
    "armourMultiplier": "sI",
    "restock": "Udo",
    "upgradeRecipes": "Km",
    "upgradeResult": "Tb",
    "upgradeMaterials": "jv",
    "recipeLevel": "Uz",
    "windowModifiers": "Pu",
    "hotRarityMultiplier": "$L",
    "skillPet": "moo",
    "skillPetChance": "nq",
    "itemSupportsRarity": "Gb",
    "bonusMinimumUncommon": "dv",
    "addPack": "Ni",
    "enhancementTargetLimit": "gH",
    "enhanceMasteryMultiplier": "S$o",
    "enhanceMasteryBonusCap": "bI",
    "recipeRarity": "Fv",
    "recipeOutput": "Gy",
    "collectionExcluded": "reo",
    "startUpgrade": "gDo",
    "upgradeSiteJob": "TI",
    "upgradeWorkTicks": "U5",
    "itemEnhancementLimit": "pi",
    "rollPlayerDamage": "bVo",
    "createPlayer": "Deo",
    "dungeonZones": "Jo",
    "dungeonFoeNames": "Xde",
    "dungeonPaths": "Ov",
    "enabledDungeonPaths": "dr",
    "dungeonDust": "ph",
    "dungeonToolSlot": "DU",
    "dungeonSupplyItem": "Ebo",
    "dungeonSupplyDefinition": "sD",
    "dungeonActiveMasteries": "EH",
    "activeBrewTier": "Bzo",
    "applyDungeonPicks": "aBo",
    "summarizeDungeon": "xde",
    "dungeonBrewKinds": "eG",
    "unfinishedGear": "El",
    "encodeRelics": "CS",
    "itemRelics": "pc",
    "itemEnhancement": "qo",
    "enhanceRules": "Os",
    "enhanceProtectedFailTo": "Nm",
    "enhancePityChance": "LQo",
    "enhancePityActive": "Kv",
    "enhancePityBucket": "gI",
    "enhancePityKey": "g$o",
    "enhancePityRead": "b$o",
    "enhanceShardId": "bc",
    "enhanceScrollId": "Fl",
    "enhanceEssenceId": "sl",
    "enhanceCoreId": "cu",
    "dungeonKeyTier": "ooo",
    "dungeonKeyChance": "pHo",
    "dungeonKeyBaseTicks": "fHo",
    "isDungeonKey": "yL",
    "worldEarringBonus": "Ym",
    "earringIds": "Bl",
    "packmasterCoatId": "zs",
    "packmasterMoveBonus": "KZ",
    "packmasterSlotBonus": "WU",
    "bosskeeperTonicId": "pr"
  },
  "exportGroups": {
    "bossFeedRules": {
      "rawBosses": "jo",
      "rooms": "kHo",
      "makePlayer": "Deo",
      "pointsBase": "qk",
      "markMultiplier": "dH",
      "outfitContribution": "pjo",
      "contributionBonus": "Uoe",
      "chestThreshold": "yd",
      "feedXp": "SMo",
      "feedRecipe": "Wv",
      "fuelItemsPerBatch": "bD",
      "fuelBurnTicks": "MMo",
      "feedUsesFarmingSpeed": "JNo",
      "productionXp": "sie",
      "equippedSkillTool": "iE",
      "materialSavingSkill": "Ine",
      "swiftSpeedBonus": "LL",
      "essenceItemId": "cc",
      "essenceItemsPerTick": "N5",
      "essenceBatchSize": "rMo",
      "item": "ie",
      "itemList": "wc",
      "gear": "cs",
      "tool": "Lr",
      "decodeBase": "lo",
      "tier": "ee",
      "withRarity": "Fe",
      "encode": "Jn",
      "level": "Ye",
      "levelXp": "rs",
      "workSpeed": "NI",
      "inventoryCapacity": "Us",
      "mountStride": "jD",
      "brewStrength": "jn",
      "masteryMultiplier": "hn",
      "sideSkillBonus": "mL",
      "workXpMultiplier": "_v",
      "perkList": "Dq",
      "maxLevel": "Sm",
      "maxEnhancement": "Br",
      "masteryRankLimit": "Jl",
      "houseLevelLimit": "GH",
      "canEnhance": "hc"
    },
    "bossWorkTimeGame": {
      "tickMs": "Q3",
      "recipes": "xe",
      "upgradeRecipes": "Km",
      "items": "wc",
      "item": "ie",
      "coinItemId": "gs",
      "recipeInputs": "ln",
      "recipeOutput": "Gy",
      "itemSupportsRarity": "Gb",
      "rarityThresholds": "lr",
      "hotRarityMultiplier": "$L",
      "world": "Q",
      "siteEntrance": "Rs",
      "walkPath": "SD",
      "withRarity": "Fe",
      "baseItemId": "lo",
      "itemTier": "ee",
      "upgradeMaterials": "jv",
      "upgradeResult": "Tb",
      "levelSpeedCoefficient": "l9o",
      "upgradeBaseTicks": "wto",
      "bonusMinimumUncommon": "dv",
      "levelXp": "rs",
      "skillPet": "moo",
      "skillPetChance": "nq",
      "dungeonKeyTier": "ooo",
      "dungeonKeyBaseTicks": "fHo",
      "dungeonKeyChance": "pHo",
      "bosses": "jo",
      "bossUnlockLevel": "yc",
      "bossFeedRecipe": "Wv",
      "bossFeedParts": "THo",
      "bossUsesFarmingSpeed": "JNo",
      "bossHeartLayout": "Ha",
      "bossKrakenLayout": "Rn",
      "bossColonyLayout": "_d",
      "bossBlightLayout": "li",
      "bossSiegeLayout": "kl"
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
 for(const dep of new Set(refs))if(declarations.has(dep))collect(dep);else if(!allowed.has(dep))throw Error(`Unexpected external dependency ${dep} in ${name}`);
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
  path:'vendor/depthssim.worker-CIBu93jZ.js',
  sourceUrl:'https://deepveinidle.com/assets/depthssim.worker-CIBu93jZ.js',
  sha256:'0a4ca09d7d7de2b27afbd97a606df7c7b8db59b5d584924c370d3538149e9be0'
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
