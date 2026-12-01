import * as game from './upstream.js';
import {foodThresholdPercent,skills,slots} from './model.js';
import {campSkills,campSkillTypes,campSlots,dungeonBrews,dungeonFoods,dungeonPaths,normalizeDungeon} from './dungeon-model.js';

const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const natural=value=>Number.isSafeInteger(value)&&value>=0;
const memberId=value=>natural(value)&&value>0;
const hasName=value=>typeof value==='string'&&value.trim().length>0;
const slotsFor=member=>member.role==='camp'?campSlots(member.path):slots;
const requireData=condition=>{if(!condition)throw Error('invalidDungeonParty');};

function decodeItem(value){
 if(!natural(value)||value===0)return null;
 return {id:game.baseItemId(value),tier:game.itemTier(value),plus:game.itemEnhancement(value),relics:game.itemRelics(value)};
}

function decodeGear(source,member){
 requireData(record(source));
 return Object.fromEntries(slotsFor(member).flatMap(slot=>{
  const value=source[slot];
  if(value===undefined||value===null||value===0)return [];
  requireData(natural(value));
  const gear=decodeItem(value);
  const item=game.gear(value)??game.tool(value);
  requireData(item?.slot===slot);
  return [[slot,gear]];
 }));
}

function ownEquipment(player,member){
 const {depths}=player;
 requireData(record(depths)&&record(player.equipment));
 let set=depths.gearSet;
 if(member.role==='camp'){
  const {gather,make}=game.dungeonPaths[member.path];
  set=[depths.skillerSet,player.skillSets?.[make],player.skillSets?.[gather]]
   .find(index=>natural(index)&&record(player.gearSets?.[index]?.items));
 }
 if(set!==null&&set!==undefined){
  const items=player.gearSets?.[set]?.items;
  requireData(record(items));
  return {...player.equipment,...items};
 }
 return player.equipment;
}

function ownBuild(player,member){
 const camp=member.role==='camp';
 const keys=camp?campSkillTypes(member.path):skills;
 const levels=Object.fromEntries(keys.map(key=>{
  const xp=player.skills?.[key];
  requireData(Number.isFinite(xp)&&xp>=0);
  return [key,game.level(xp)];
 }));
 if(camp)for(const key of campSkills){
  const xp=player.skills?.[key];
  if(!Object.hasOwn(levels,key)&&Number.isFinite(xp)&&xp>=0)levels[key]=game.level(xp);
 }
 const masteries=game.dungeonActiveMasteries({
  ...player,masteries:player.masteries??{},masteryDepths:player.masteryDepths??{},
  masteryAway:player.masteryAway??{},masteryDepthsMore:player.masteryDepthsMore??{},masteryPage:player.masteryPage??1
 },member.role);
 const house=Object.fromEntries(Object.entries(player.house??{}).filter(([id])=>record(player.houseFurniture?.[id])));
 const brews=Object.fromEntries(dungeonBrews.filter(({kind})=>Number.isFinite(player.lastTick)&&player.brews?.[kind]>player.lastTick)
  .map(({kind})=>[kind,game.activeBrewTier(player,kind)]));
 return {levels,gear:decodeGear(ownEquipment(player,member),member),masteries,house,brews,perks:player.perks??{}};
}

function cardCampLevels(path,stats){
 const {gather,make}=game.dungeonPaths[path];
 if(![stats?.gather,stats?.make].every(level=>natural(level)&&level>0&&level<=game.maxLevel))return null;
 return {[gather]:stats.gather,[make]:stats.make};
}

function cardBuild({card,paths},member,picks){
 let levels;
 if(member.role==='camp'){
  const camp=card.path&&card.path!==member.path?paths?.[member.path]:card.camp??paths?.[member.path];
  const chosen=cardCampLevels(member.path,camp);
  requireData(chosen!==null);
  levels={};
  for(const path of dungeonPaths){
   const stats=path===card.path?card.camp??paths?.[path]:paths?.[path];
   Object.assign(levels,cardCampLevels(path,stats));
  }
  Object.assign(levels,chosen);
 }else{
  levels=Object.fromEntries(skills.map((skill,index)=>[skill,card.levels?.[index]]));
  requireData(Object.values(levels).every(level=>natural(level)&&level>0&&level<=game.maxLevel));
 }
 const gear=decodeGear(picks.set??card.gear,member);
 const {masteries,house,meals,pockets,quick}=card.lifts??{};
 const brews=Object.fromEntries((Array.isArray(card.brews)?card.brews:[]).flatMap(brew=>{
  const potion=dungeonBrews.find(({kind})=>kind===brew?.kind);
  const item=decodeItem(brew?.item);
  return potion&&item?.id===potion.itemId&&item.tier<=4&&(brew.left===undefined||brew.left>0)?[[potion.kind,item.tier]]:[];
 }));
 return {levels,gear,masteries,house,perks:{meals,pockets,quick},brews};
}

function foodFromPick(value){
 if(value===null)return null;
 const food=decodeItem(value);
 return food&&dungeonFoods.some(({id})=>id===food.id)&&food.tier<=4?{id:food.id,tier:food.tier}:undefined;
}

function supplyFromPick(value,zone){
 const item=decodeItem(value),definition=item&&game.dungeonSupplyDefinition(item.id);
 return definition&&item.tier<=4&&(!zone||definition.zone===zone)?[definition.zone,item.tier]:null;
}

function memberConfig(member,build,picks,sourceZone,own){
 const camp=member.role==='camp';
 const threshold=foodThresholdPercent(picks.eatAt);
 const food=threshold===0?null:foodFromPick(picks.food);
 const supplies=Object.fromEntries((Array.isArray(own?.depths?.supplies)?own.depths.supplies:[])
  .map(value=>supplyFromPick(value)).filter(Boolean));
 const supply=supplyFromPick(picks.supply,sourceZone);
 if(supply&&!Object.hasOwn(supplies,supply[0]))supplies[supply[0]]=supply[1];
 return {
  role:member.role,name:member.name,path:member.path,food,supply:supplies,dust:picks.dust,
  build:camp?build:{...build,eatAt:threshold,meals:build.perks.meals,manual:{perks:{pockets:build.perks.pockets}}}
 };
}

function groupSignature(group){
 if(!Array.isArray(group?.members))return null;
 const rows=group.members.map(member=>{
  const {food,eatAt,supply,dust,set}=member?.picks??{};
  const slots=record(set)?Object.entries(set).sort(([a],[b])=>a.localeCompare(b)):set;
  return [member?.id,member?.role,member?.path,member?.hidden===true,food,eatAt,supply,dust,slots];
 }).sort(([a],[b])=>a-b);
 return JSON.stringify([group.code,group.level,rows]);
}

export function importDungeonParty(current,snapshot){
 if(!snapshot||snapshot.closed)throw Error('noDungeonParty');
 if(snapshot.error)throw Error('dungeonCaptureFailed');
 requireData(snapshot.version===1&&typeof snapshot.session==='string'&&snapshot.session.length>0);
 const own=snapshot.player,group=snapshot.group?.value,cards=snapshot.cards?.value;
 const roster=group?.members;
 if(!Array.isArray(roster)||!roster.length)throw Error('noDungeonParty');
 requireData(roster.every(member=>record(member)&&memberId(member.id))&&new Set(roster.map(member=>member.id)).size===roster.length);
 const members=roster.map(member=>({...member,role:member.role??(member.id===own?.id?own.depths?.role:'back')}));
 const fighters=members.filter(({role})=>role==='front'||role==='back');
 const camp=members.filter(({role})=>role==='camp');
 if(members.length!==5||fighters.length!==3||camp.length!==2)throw Error('wrongDungeonLineup');
 if(!memberId(own?.id)||!members.some(({id})=>id===own.id))throw Error('incompleteDungeonParty');
 if(members.some(member=>member.id!==own.id&&member.hidden===true))throw Error('hiddenDungeonMember');
 if(!Array.isArray(cards)||!snapshot.groupAtCards||groupSignature(snapshot.groupAtCards.value)!==groupSignature(group))
  throw Error('incompleteDungeonParty');
 requireData(cards.every(entry=>record(entry)&&memberId(entry.id)&&record(entry.card))
  &&new Set(cards.map(({id})=>id)).size===cards.length);
 const byId=new Map(cards.map(entry=>[entry.id,entry]));
 if([...byId.keys()].some(id=>!members.some(member=>member.id===id)))throw Error('incompleteDungeonParty');
 for(const member of camp)member.path??=member.id===own.id?own.depths?.campPath:byId.get(member.id)?.card.path;
 if(camp.some(({path})=>!dungeonPaths.includes(path))||camp[0].path===camp[1].path)throw Error('wrongDungeonLineup');
 const sourceZone=game.dungeonZones.find(zone=>group.level>=zone.first&&group.level<=zone.last)?.id;
 const builds=[...fighters,...camp].map(member=>{
  if(member.id===own.id){
   const food=own.depths?.food??own;
   const picks={food:food.foodItemId,eatAt:food.eatAt,...member.picks};
   if(own.depths?.food&&foodThresholdPercent(food.eatAt)!==undefined)picks.eatAt=food.eatAt;
   if(foodFromPick(food.foodItemId))picks.food=food.foodItemId;
   if(Object.hasOwn(game.dungeonDust,own.depths?.dust))picks.dust=own.depths.dust;
   return memberConfig({...member,name:hasName(own.name)?own.name:member.name},ownBuild(own,member),picks,sourceZone,own);
  }
  const entry=byId.get(member.id);
  if(entry?.card.hidden===true)throw Error('hiddenDungeonMember');
  if(!entry||!record(member.picks))throw Error('incompleteDungeonParty');
  return memberConfig({...member,name:hasName(member.name)?member.name:entry.card.name},
   cardBuild(entry,member,member.picks),member.picks,sourceZone);
 });
 return normalizeDungeon({...current,members:builds});
}
