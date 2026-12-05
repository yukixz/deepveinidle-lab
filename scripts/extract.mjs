import fs from 'node:fs';
import crypto from 'node:crypto';
import {parse} from 'acorn';
import {analyze} from 'eslint-scope';
import {instrumentDungeonWorker} from './dungeon-observation.mjs';

// Reviewed symbol mappings for the exact public bundles identified by SHA-256.
const current = {
  "sourceInfo": {
    "sourceUrl": "https://deepveinidle.com/assets/index-BuJfTp4i.js",
    "retrieved": "2026-12-03",
    "changelogVersion": "1.0.1234",
    "sha256": "738226eecf27942a86de7e78f73bc0e983b2adfa263f417f0e91bc7af16ac1b2"
  },
  "exportsMap": {
    "features": "se",
    "skillOutfits": "sw",
    "outfitXpBonus": "EMo",
    "skillOffhandBonus": "UP",
    "houseLevelLimit": "DG",
    "questDay": "Sw",
    "questWeek": "nno",
    "monsters": "nh",
    "equipment": "BD",
    "items": "Pc",
    "marketCategories": "Em",
    "marketFamilies": "Fao",
    "marketFamily": "QP",
    "gear": "gs",
    "item": "ne",
    "canSell": "_i",
    "canTradeItem": "xi",
    "vendorPrice": "Vm",
    "encode": "Bn",
    "withRarity": "pe",
    "levelXp": "ps",
    "level": "He",
    "maxLevel": "ig",
    "accuracy": "P1",
    "maxHit": "Wd",
    "minHit": "NG",
    "weaponHitFloorFactor": "Mh",
    "evasion": "cf",
    "hitChance": "qd",
    "magic": "Fh",
    "style": "Eh",
    "attackTicks": "Ck",
    "maxHp": "Qa",
    "equipmentSlots": "jd",
    "masteries": "Am",
    "rooms": "Ys",
    "foodBuff": "P2",
    "validEatAt": "KDo",
    "preferredBankFood": "hA",
    "cropDuration": "apo",
    "isCrop": "Gso",
    "damageReduction": "RL",
    "brewScale": "Jn",
    "warriorAccuracyBonus": "j3o",
    "warriorMaxHitBonus": "wso",
    "nourishHealingBonus": "mso",
    "hasteAttackSpeedBonus": "gso",
    "combine": "Mi",
    "tickMs": "HD",
    "strength": "yae",
    "armour": "uDo",
    "magicDefenceScale": "s8",
    "maxEnhancement": "_r",
    "potions": "zc",
    "recipes": "Se",
    "translations": "N6",
    "worldTranslations": "r1e",
    "uiTranslations": "Yye",
    "homeTranslations": "Aye",
    "houseBonus": "dg",
    "houseDamageCap": "JFo",
    "masteryRankLimit": "bh",
    "masteryRankCost": "Hd",
    "masteryTotalCost": "KVo",
    "masteriesTotalCost": "Jf",
    "masteryEarnedPoints": "yb",
    "collectionPoints": "DK",
    "collectionItems": "Ak",
    "combatTick": "Cae",
    "killMonster": "Aae",
    "combatRarityMultiplier": "Yae",
    "rarityThresholds": "br",
    "mountRarityThresholds": "ab",
    "mountChance": "$te",
    "baseAttackTicks": "Mh",
    "combatPetChance": "ND",
    "combatPetItem": "C$o",
    "isPet": "Fi",
    "voidShardChance": "Hae",
    "voidShardQuantity": "Gae",
    "voidShardItemId": "Zl",
    "mountItemId": "Yb",
    "abyssalGoldBonus": "yso",
    "baseItemId": "io",
    "itemTier": "Zo",
    "coinItemId": "as",
    "hotSkill": "QR",
    "masteryOfflineBaseHours": "IVo",
    "predict": "G8",
    "offline": "jT",
    "tick": "W5o",
    "world": "V",
    "startFight": "X2",
    "resetActivity": "ms",
    "depositPack": "mno",
    "homeBank": "xA",
    "combatTargetTile": "Pue",
    "nearbyTile": "Fs",
    "predictionStartTick": "lH",
    "predictionChunkTicks": "IT",
    "allSkills": "ya",
    "createContext": "Sfo",
    "fullFoodLoad": "yp",
    "perks": "IL",
    "hotXp": "K$o",
    "hotRare": "j$o",
    "tools": "zuo",
    "tool": "Qr",
    "toolLuck": "Hp",
    "equipmentLuck": "Bv",
    "brewRarityMultiplier": "Kio",
    "houseRarityMultiplier": "h5",
    "masteryMultiplier": "Hn",
    "mountSpeed": "JL",
    "randomFloat": "Ls",
    "canEnhance": "qc",
    "enhanceChance": "VG",
    "enhanceCost": "jc",
    "enhanceXp": "Ene",
    "enhanceTicks": "$d",
    "protectionMin": "ls",
    "startWork": "_l",
    "workChance": "K4o",
    "workModifiers": "M7",
    "recipeInputs": "fn",
    "burnChance": "Pio",
    "workXpMultiplier": "Q2",
    "caughtChance": "A7",
    "packCapacity": "dn",
    "lootBoxItemId": "E1",
    "holidayLootBoxes": "HFo",
    "nearestWorkSite": "Ob",
    "depotGatheringSite": "OT",
    "armourMultiplier": "EK",
    "restock": "fgo",
    "upgradeRecipes": "Wp",
    "upgradeResult": "Yw",
    "upgradeMaterials": "U2",
    "recipeLevel": "eV",
    "windowModifiers": "mf",
    "hotRarityMultiplier": "sK",
    "skillPet": "Kao",
    "skillPetChance": "fL",
    "itemSupportsRarity": "kw",
    "bonusMinimumUncommon": "g2",
    "addPack": "or",
    "enhancementTargetLimit": "xG",
    "enhanceMasteryMultiplier": "DTo",
    "enhanceMasteryBonusCap": "ZK",
    "recipeRarity": "B2",
    "recipeOutput": "F1",
    "collectionExcluded": "Eso",
    "startUpgrade": "D4o",
    "upgradeSiteJob": "m7",
    "upgradeWorkTicks": "v5",
    "itemEnhancementLimit": "Hi",
    "rollPlayerDamage": "oae",
    "createPlayer": "cno",
    "dungeonZones": "Vo",
    "dungeonFoeNames": "bye",
    "dungeonPaths": "r0",
    "enabledDungeonPaths": "ei",
    "dungeonDust": "Bh",
    "dungeonToolSlot": "RX",
    "dungeonSupplyItem": "sko",
    "dungeonSupplyDefinition": "DD",
    "dungeonActiveMasteries": "Oy",
    "activeBrewTier": "zZo",
    "applyDungeonPicks": "S8o",
    "summarizeDungeon": "jwe",
    "dungeonBrewKinds": "mA",
    "brewDurationTicks": "Uv",
    "unfinishedGear": "Jr",
    "encodeRelics": "Eb",
    "itemRelics": "Ph",
    "itemEnhancement": "Po",
    "enhanceRules": "Xs",
    "enhanceProtectedFailTo": "Ag",
    "enhancePityChance": "Tne",
    "enhancePityActive": "O2",
    "enhancePityBucket": "JK",
    "enhancePityKey": "HTo",
    "enhancePityRead": "GTo",
    "enhanceShardId": "Zl",
    "enhanceScrollId": "vr",
    "enhanceEssenceId": "kr",
    "enhanceCoreId": "Eu",
    "dungeonKeyBaseTicks": "l$o",
    "isDungeonKey": "XP",
    "worldEarringBonus": "Gp",
    "earringIds": "Vl",
    "packmasterCoatId": "Qs",
    "packmasterMoveBonus": "CMo",
    "packmasterSlotBonus": "BX",
    "bosskeeperTonicId": "Hr",
    "dungeonKeyFragmentId": "Lc",
    "dungeonKeyFragmentChance": "h$o",
    "dungeonKeyFragmentRarityMultiplier": "FG",
    "workRarityMultiplier": "f2",
    "workSpeedOverflow": "jio",
    "workOverflowRarityBonus": "iK"
  },
  "exportGroups": {
    "dungeonChestRules": {
      "keyId": "ki",
      "keyMultiplier": "dMo",
      "coins": "Nto",
      "relicMean": "HUo",
      "heartChance": "M1",
      "heartPityChests": "HD",
      "scrollId": "A1",
      "scrollChance": "Kto",
      "potionChance": "GD",
      "potionMin": "kG",
      "potionMax": "vG",
      "earringChance": "V6",
      "coatChance": "J6",
      "tonicChance": "Z6",
      "gearTierChances": "qMo"
    },
    "bossFeedRules": {
      "rawBosses": "Eo",
      "rooms": "b$o",
      "makePlayer": "cno",
      "pointsBase": "Iv",
      "markMultiplier": "bG",
      "outfitContribution": "GXo",
      "contributionBonus": "Pre",
      "chestThreshold": "Nc",
      "feedXp": "ARo",
      "feedRecipe": "L2",
      "fuelItemsPerBatch": "vc",
      "fuelBurnTicks": "qRo",
      "feedUsesFarmingSpeed": "hVo",
      "productionXp": "Uio",
      "equippedSkillTool": "$8",
      "materialSavingSkill": "mfe",
      "swiftSpeedBonus": "gK",
      "essenceItemId": "Wc",
      "essenceItemsPerTick": "w5",
      "essenceBatchSize": "mRo",
      "item": "ne",
      "itemList": "Pc",
      "gear": "gs",
      "tool": "Qr",
      "decodeBase": "io",
      "tier": "Zo",
      "withRarity": "pe",
      "encode": "Bn",
      "level": "He",
      "levelXp": "ps",
      "workSpeed": "M7",
      "inventoryCapacity": "dn",
      "mountStride": "JL",
      "brewStrength": "Jn",
      "masteryMultiplier": "Hn",
      "sideSkillBonus": "UP",
      "workXpMultiplier": "Q2",
      "perkList": "IL",
      "maxLevel": "ig",
      "maxEnhancement": "_r",
      "masteryRankLimit": "bh",
      "houseLevelLimit": "DG",
      "canEnhance": "qc"
    },
    "bossWorkTimeGame": {
      "tickMs": "HD",
      "recipes": "Se",
      "upgradeRecipes": "Wp",
      "items": "Pc",
      "item": "ne",
      "coinItemId": "as",
      "recipeInputs": "fn",
      "recipeOutput": "F1",
      "itemSupportsRarity": "kw",
      "rarityThresholds": "br",
      "hotRarityMultiplier": "sK",
      "world": "V",
      "siteEntrance": "Fs",
      "walkPath": "zD",
      "withRarity": "pe",
      "baseItemId": "io",
      "itemTier": "Zo",
      "upgradeMaterials": "U2",
      "upgradeResult": "Yw",
      "levelSpeedCoefficient": "u_o",
      "upgradeBaseTicks": "Jno",
      "workRarityOverflow": "iK",
      "bonusMinimumUncommon": "g2",
      "levelXp": "ps",
      "skillPet": "Kao",
      "skillPetChance": "fL",
      "dungeonKeyFragmentId": "Lc",
      "dungeonKeyBaseTicks": "l$o",
      "dungeonKeyFragmentChance": "h$o",
      "dungeonKeyFragmentRarityMultiplier": "FG",
      "bosses": "Eo",
      "bossUnlockLevel": "ol",
      "bossFeedRecipe": "L2",
      "bossFeedParts": "$$o",
      "bossUsesFarmingSpeed": "hVo",
      "bossHeartLayout": "Ma",
      "bossKrakenLayout": "Un",
      "bossColonyLayout": "xu",
      "bossBlightLayout": "gi",
      "bossSiegeLayout": "Cl"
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
 for(const dep of new Set(refs))if(declarations.has(dep))collect(dep);else if(!allowed.has(dep)&&!(name==='Wte'&&dep==='globalThis'))throw Error(`Unexpected external dependency ${dep} in ${name}`);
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
  path:'vendor/depthssim.worker-BXnSHi8z.js',
  sourceUrl:'https://deepveinidle.com/assets/depthssim.worker-BXnSHi8z.js',
  sha256:'51f03d60e120504ff94230608e2245c90de29286c9d6008efb998ccce6186a5e'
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
