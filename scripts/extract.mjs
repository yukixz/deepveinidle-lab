import fs from 'node:fs';
import crypto from 'node:crypto';
import {parse} from 'acorn';
import {analyze} from 'eslint-scope';
import {instrumentDungeonWorker} from './dungeon-observation.mjs';

// Reviewed symbol mappings for the exact public bundles identified by SHA-256.
const current = {
  "sourceInfo": {
    "sourceUrl": "https://deepveinidle.com/assets/index-Dma8_ukn.js",
    "retrieved": "2026-12-01",
    "changelogVersion": "1.0.1232",
    "sha256": "1aa2d20d56052c0d8f175137ae539c357bbdb97c0e1b721d3f73dc0d4da27e74"
  },
  "exportsMap": {
    "features": "se",
    "skillOutfits": "Wb",
    "outfitXpBonus": "wGo",
    "skillOffhandBonus": "qI",
    "houseLevelLimit": "hY",
    "questDay": "Zb",
    "questWeek": "kao",
    "monsters": "Vl",
    "equipment": "eT",
    "items": "Gc",
    "marketCategories": "Of",
    "marketFamilies": "zeo",
    "marketFamily": "KI",
    "gear": "ms",
    "item": "ne",
    "canSell": "Ki",
    "canTradeItem": "gi",
    "vendorPrice": "qm",
    "encode": "Cn",
    "withRarity": "He",
    "levelXp": "us",
    "level": "Ge",
    "maxLevel": "Um",
    "accuracy": "c1",
    "maxHit": "xd",
    "evasion": "Vu",
    "hitChance": "vd",
    "magic": "wh",
    "style": "Gh",
    "attackTicks": "ik",
    "maxHp": "Oa",
    "equipmentSlots": "Td",
    "masteries": "pm",
    "rooms": "Ys",
    "foodBuff": "g2",
    "validEatAt": "f3o",
    "preferredBankFood": "CG",
    "cropDuration": "Qdo",
    "isCrop": "Ito",
    "damageReduction": "FE",
    "brewScale": "Xn",
    "warriorAccuracyBonus": "vAo",
    "warriorMaxHitBonus": "Cto",
    "nourishHealingBonus": "Dto",
    "hasteAttackSpeedBonus": "Tto",
    "combine": "xi",
    "tickMs": "ND",
    "strength": "roe",
    "armour": "LMo",
    "magicDefenceScale": "tL",
    "maxEnhancement": "Kr",
    "potions": "Cc",
    "recipes": "xe",
    "translations": "_q",
    "worldTranslations": "kge",
    "uiTranslations": "Lme",
    "homeTranslations": "Ime",
    "houseBonus": "Qm",
    "houseDamageCap": "$Mo",
    "masteryRankLimit": "ih",
    "masteryRankCost": "hd",
    "masteryTotalCost": "D_o",
    "masteriesTotalCost": "Ef",
    "masteryEarnedPoints": "ab",
    "collectionPoints": "kP",
    "collectionItems": "ok",
    "combatTick": "xoe",
    "killMonster": "moe",
    "combatRarityMultiplier": "poe",
    "rarityThresholds": "ur",
    "mountRarityThresholds": "Pg",
    "mountChance": "gZo",
    "baseAttackTicks": "gh",
    "combatPetChance": "cT",
    "combatPetItem": "d$o",
    "isPet": "Yi",
    "voidShardChance": "uoe",
    "voidShardQuantity": "foe",
    "voidShardItemId": "Ul",
    "mountItemId": "hb",
    "abyssalGoldBonus": "Wto",
    "baseItemId": "ro",
    "itemTier": "ee",
    "coinItemId": "Qa",
    "hotSkill": "g4",
    "masteryOfflineBaseHours": "A_o",
    "predict": "xH",
    "offline": "vL",
    "tick": "r5o",
    "world": "J",
    "startFight": "G2",
    "resetActivity": "fs",
    "depositPack": "Mao",
    "homeBank": "zG",
    "combatTargetTile": "uhe",
    "nearbyTile": "qs",
    "predictionStartTick": "jS",
    "predictionChunkTicks": "c5",
    "allSkills": "ga",
    "createContext": "wdo",
    "fullFoodLoad": "sp",
    "perks": "LE",
    "hotXp": "y$o",
    "hotRare": "k$o",
    "tools": "Nco",
    "tool": "Ur",
    "toolLuck": "dp",
    "equipmentLuck": "uv",
    "brewRarityMultiplier": "Xso",
    "houseRarityMultiplier": "M4",
    "masteryMultiplier": "fn",
    "mountSpeed": "CT",
    "randomFloat": "Ls",
    "canEnhance": "kc",
    "enhanceChance": "GY",
    "enhanceCost": "Mc",
    "enhanceXp": "Ste",
    "enhanceTicks": "pd",
    "protectionMin": "ss",
    "startWork": "Nl",
    "workChance": "f4o",
    "workModifiers": "m7",
    "recipeInputs": "un",
    "burnChance": "d4o",
    "workXpMultiplier": "$2",
    "caughtChance": "u4o",
    "packCapacity": "_s",
    "lootBoxItemId": "r1",
    "nearestWorkSite": "np",
    "armourMultiplier": "$P",
    "restock": "cpo",
    "upgradeRecipes": "fg",
    "upgradeResult": "aw",
    "upgradeMaterials": "S2",
    "recipeLevel": "MX",
    "windowModifiers": "af",
    "hotRarityMultiplier": "VI",
    "skillPet": "nto",
    "skillPetChance": "fE",
    "itemSupportsRarity": "Vb",
    "bonusMinimumUncommon": "Nv",
    "addPack": "_i",
    "enhancementTargetLimit": "QH",
    "enhanceMasteryMultiplier": "aDo",
    "enhanceMasteryBonusCap": "KP",
    "recipeRarity": "u2",
    "recipeOutput": "o1",
    "collectionExcluded": "Zto",
    "startUpgrade": "e4o",
    "upgradeSiteJob": "t7",
    "upgradeWorkTicks": "I4",
    "itemEnhancementLimit": "wi",
    "rollPlayerDamage": "KZo",
    "createPlayer": "Hao",
    "dungeonZones": "Jo",
    "dungeonFoeNames": "Rme",
    "dungeonPaths": "A1",
    "enabledDungeonPaths": "Qn",
    "dungeonDust": "Hh",
    "dungeonToolSlot": "c_",
    "dungeonSupplyItem": "Xyo",
    "dungeonSupplyDefinition": "VD",
    "dungeonActiveMasteries": "fy",
    "activeBrewTier": "qVo",
    "applyDungeonPicks": "jqo",
    "summarizeDungeon": "rme",
    "dungeonBrewKinds": "PG",
    "unfinishedGear": "gl",
    "encodeRelics": "kb",
    "itemRelics": "Ad",
    "itemEnhancement": "Lo",
    "enhanceRules": "zs",
    "enhanceProtectedFailTo": "pg",
    "enhancePityChance": "bte",
    "enhancePityActive": "x2",
    "enhancePityBucket": "PP",
    "enhancePityKey": "V3o",
    "enhancePityRead": "J3o",
    "enhanceShardId": "Ul",
    "enhanceScrollId": "gr",
    "enhanceEssenceId": "mr",
    "enhanceCoreId": "Yu",
    "dungeonKeyTier": "Neo",
    "dungeonKeyChance": "KGo",
    "dungeonKeyBaseTicks": "PGo",
    "isDungeonKey": "PI",
    "worldEarringBonus": "_m",
    "earringIds": "jl",
    "packmasterCoatId": "Xs",
    "packmasterMoveBonus": "Feo",
    "packmasterSlotBonus": "p_",
    "bosskeeperTonicId": "yr"
  },
  "exportGroups": {
    "bossFeedRules": {
      "rawBosses": "Uo",
      "rooms": "_Go",
      "makePlayer": "Hao",
      "pointsBase": "pv",
      "markMultiplier": "zH",
      "outfitContribution": "mUo",
      "contributionBonus": "Hse",
      "chestThreshold": "Fd",
      "feedXp": "aTo",
      "feedRecipe": "p2",
      "fuelItemsPerBatch": "lT",
      "fuelBurnTicks": "cTo",
      "feedUsesFarmingSpeed": "Jzo",
      "productionXp": "sce",
      "equippedSkillTool": "HL",
      "materialSavingSkill": "Ihe",
      "swiftSpeedBonus": "rP",
      "essenceItemId": "Yh",
      "essenceItemsPerTick": "E4",
      "essenceBatchSize": "PDo",
      "item": "ne",
      "itemList": "Gc",
      "gear": "ms",
      "tool": "Ur",
      "decodeBase": "ro",
      "tier": "ee",
      "withRarity": "He",
      "encode": "Cn",
      "level": "Ge",
      "levelXp": "us",
      "workSpeed": "m7",
      "inventoryCapacity": "_s",
      "mountStride": "CT",
      "brewStrength": "Xn",
      "masteryMultiplier": "fn",
      "sideSkillBonus": "qI",
      "workXpMultiplier": "$2",
      "perkList": "LE",
      "maxLevel": "Um",
      "maxEnhancement": "Kr",
      "masteryRankLimit": "ih",
      "houseLevelLimit": "hY",
      "canEnhance": "kc"
    },
    "bossWorkTimeGame": {
      "tickMs": "ND",
      "recipes": "xe",
      "upgradeRecipes": "fg",
      "items": "Gc",
      "item": "ne",
      "coinItemId": "Qa",
      "recipeInputs": "un",
      "recipeOutput": "o1",
      "itemSupportsRarity": "Vb",
      "rarityThresholds": "ur",
      "hotRarityMultiplier": "VI",
      "world": "J",
      "siteEntrance": "qs",
      "walkPath": "pT",
      "withRarity": "He",
      "baseItemId": "ro",
      "itemTier": "ee",
      "upgradeMaterials": "S2",
      "upgradeResult": "aw",
      "levelSpeedCoefficient": "hNo",
      "upgradeBaseTicks": "uso",
      "bonusMinimumUncommon": "Nv",
      "levelXp": "us",
      "skillPet": "nto",
      "skillPetChance": "fE",
      "dungeonKeyTier": "Neo",
      "dungeonKeyBaseTicks": "PGo",
      "dungeonKeyChance": "KGo",
      "bosses": "Uo",
      "bossUnlockLevel": "$c",
      "bossFeedRecipe": "p2",
      "bossFeedParts": "i$o",
      "bossUsesFarmingSpeed": "Jzo",
      "bossHeartLayout": "Aa",
      "bossKrakenLayout": "Pn",
      "bossColonyLayout": "lu",
      "bossBlightLayout": "fi",
      "bossSiegeLayout": "$l"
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
 for(const dep of new Set(refs))if(declarations.has(dep))collect(dep);else if(!allowed.has(dep)&&!(name==='SZo'&&dep==='globalThis'))throw Error(`Unexpected external dependency ${dep} in ${name}`);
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
  path:'vendor/depthssim.worker-EQAmxPpm.js',
  sourceUrl:'https://deepveinidle.com/assets/depthssim.worker-EQAmxPpm.js',
  sha256:'12c078cc4751f780454dd0827c8fb9a08dd0bf0e253c84d458ddd50a15ec59d3'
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
