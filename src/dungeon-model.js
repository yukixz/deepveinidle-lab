import * as game from './upstream.js';
import {defaults,foods,makePlayer,normalize,equippedItemId,skills,slots} from './model.js';
import {validateSimulationSeed} from './simulation-seed.js';
import {normalizeWorkGear,slotItems,workEquipmentSlots} from './gathering-model.js';

export const dungeonStorageKey='dvi-dungeon-v1';
const dungeonDefaultRuns=100;
export const dungeonMaxRuns=10000;
export const dungeonWorkerUrl=new URL('./dungeon-observed-worker.js',import.meta.url);
export const dungeonFoods=foods;
export const dungeonBrews=game.potions.filter(({kind})=>game.dungeonBrewKinds.includes(kind));
export const dungeonMasteries=game.masteries.filter(({id})=>['hp','maxhit','accuracy','move'].includes(id));
export const dungeonRooms=game.rooms.filter(({bonus})=>bonus.kind==='dmg');
export const fighterPerks=game.perks.filter(({id})=>['pockets','meals'].includes(id));
export const dungeonPaths=game.enabledDungeonPaths;
export const campSkills=[...new Set(dungeonPaths.flatMap(path=>campSkillTypes(path)))];
const campEquipment=['amulet','earring',...workEquipmentSlots];
export const allCampSlots=[...new Set(campSkills.map(game.dungeonToolSlot)),...campEquipment];
export const campMasteryIds=['craft','rare'];
const campPerkIds=['quick','pockets'];
const reserve=10000;
export const allCampRooms=[...new Set(dungeonPaths.flatMap(path=>campRooms(path).map(room=>room.id)))];
const fieldPaths=(prefix,keys,suffix='')=>keys.map(key=>`${prefix}.${key}${suffix}`);
const campImportFields=new Set(['path','food.id',
 ...fieldPaths('build.levels',campSkills),...fieldPaths('build.gear',allCampSlots,'.id'),
 ...fieldPaths('build.masteries',campMasteryIds),...fieldPaths('build.house',allCampRooms),...fieldPaths('build.perks',campPerkIds)
]);
const fighterImportFields=new Set(['role','food.id','build.eatAt','dust','build.meals','build.manual.perks.pockets',
 ...fieldPaths('build.levels',skills),...fieldPaths('build.gear',slots,'.id'),...fieldPaths('build.masteries',dungeonMasteries.map(({id})=>id)),
 ...fieldPaths('build.house',dungeonRooms.map(({id})=>id)),...fieldPaths('build.brews',dungeonBrews.map(({kind})=>kind)),
 ...fieldPaths('supply',game.dungeonZones.map(({id})=>id)),...fieldPaths('zonePotion',game.dungeonZones.map(({id})=>id))
]);

function bounded(value,min,max,fallback=min){
 return Number.isFinite(value)?Math.min(max,Math.max(min,Math.floor(value))):fallback;
}

export function campSkillTypes(path){
 const {gather,make}=game.dungeonPaths[path];
 return [...new Set([gather,make])];
}

export function campSlots(path){
 return [...campSkillTypes(path).map(game.dungeonToolSlot),...campEquipment];
}

export function campGearChoices(slot){
 if(slot!=='earring')return slotItems(slot);
 const ids=[game.earringIds.quartermaster,game.earringIds.thrifty,game.earringIds.steady];
 return game.equipment.filter(item=>ids.includes(item.itemId));
}

export function campRooms(path){
 const {make}=game.dungeonPaths[path];
 return game.rooms.filter(({bonus})=>bonus.kind==='rareChance'||bonus.kind==='craftSpeed'&&bonus.skill===make||make==='alchemy'&&bonus.kind==='alchemyYield');
}

function campBuild(raw={}){
 return {
  levels:Object.fromEntries(campSkills.map(skill=>[skill,bounded(raw.levels?.[skill],1,game.maxLevel)])),
  gear:Object.fromEntries(allCampSlots.map(slot=>[slot,normalizeWorkGear(slot,raw.gear?.[slot],campGearChoices(slot))])),
  masteries:Object.fromEntries(campMasteryIds.map(id=>[id,bounded(raw.masteries?.[id],0,game.masteryRankLimit)])),
  house:Object.fromEntries(allCampRooms.map(id=>[id,bounded(raw.house?.[id],0,game.houseLevelLimit)])),
  perks:Object.fromEntries(game.perks.filter(({id})=>campPerkIds.includes(id)).map(({id,ranks})=>[id,bounded(raw.perks?.[id],0,ranks)]))
 };
}

function foodChoice(raw,fallback){
 if(raw===null)return null;
 const id=raw?.id;
 return dungeonFoods.some(food=>food.id===id)?{id,tier:game.itemSupportsRarity(id)?bounded(raw.tier,0,4):0}:fallback;
}

export function resetDungeonMember(role,path=null){
 return role==='camp'?{role,path,build:campBuild(),food:null}
  :{role,build:normalize(defaults()),food:defaults().food,supply:{},dust:null,zonePotion:{}};
}

export function normalizeDungeon(raw){
 const zone=game.dungeonZones.find(({id})=>id===raw?.zone)??game.dungeonZones[0];
 const runs=Number.isInteger(raw?.runs)&&raw.runs>=1&&raw.runs<=dungeonMaxRuns?raw.runs:dungeonDefaultRuns;
 const members=['front','back','back','camp','camp'].map((role,index)=>{
  const member=raw?.members?.[index];
  const name=typeof member?.name==='string'?member.name.trim()||undefined:undefined;
  const allowed=role==='camp'?campImportFields:fighterImportFields;
  const missing=Array.isArray(member?.missing)?[...new Set(member.missing.filter(field=>allowed.has(field)))]:[];
  const review=missing.length?{missing}:{};
  if(role==='camp'){
   const path=dungeonPaths.includes(member?.path)?member.path:dungeonPaths[index-3];
   return {role,name,path,build:campBuild(member?.build??{}),food:foodChoice(member?.food,null),...review};
  }
  if(['front','back'].includes(member?.role))role=member.role;
  const fallback=resetDungeonMember(role);
  return {role,name,build:normalize(member?.build),food:foodChoice(member?.food,fallback.food),
   supply:Object.fromEntries(game.dungeonZones.map(({id})=>[id,bounded(member?.supply?.[id],-1,4,-1)])),
   dust:Object.hasOwn(game.dungeonDust,member?.dust)?member.dust:null,
   zonePotion:Object.fromEntries(game.dungeonZones.map(({id})=>[id,member?.zonePotion?.[id]===true])),...review};
 });
 return {zone:zone.id,runs,members};
}

export function validDungeonLineup({members}){
 return members[3].path!==members[4].path;
}

function equipCamp(player,member){
 const {path,build}=member;
 for(const skill of campSkillTypes(path))player.skills[skill]=game.levelXp(build.levels[skill]);
 for(const slot of campSlots(path)){
  const gear=build.gear[slot];
  if(gear.id)player.equipment[slot]=equippedItemId(gear);
 }
 for(const {id} of campRooms(path)){
  if(build.house[id]>0){
   player.house[id]=build.house[id];
   player.houseFurniture[id]={cell:0,slot:0};
  }
 }
 Object.assign(player.perks,build.perks);
 player.masteries={...build.masteries};
 player.depths.campPath=path;
}

function equipFighter(player,member,zone){
 // Reuse the combat build's equipment and level checks. The dungeon door
 // applies its own consumables and fight state.
 const {player:build}=makePlayer(member.build);
 for(const key of ['equipment','masteries','house','houseFurniture'])
  player[key]={...build[key]};
 Object.assign(player.skills,build.skills);
 player.perks.meals=member.build.meals;
 player.perks.pockets=member.build.manual.perks.pockets;
 for(const {kind,itemId} of dungeonBrews){
  const tier=member.build.brews[kind];
  if(tier>=0)player.bank[game.withRarity(itemId,tier)]=reserve;
 }
 if(member.zonePotion[zone.id])player.bank[zone.potion]=reserve;
}

export function createDungeonJob(raw,{job=1,tick=game.predictionStartTick,seed=0}={}){
 const state=normalizeDungeon(raw);
 if(!validDungeonLineup(state))throw Error('duplicateCampPath');
 const zone=game.dungeonZones.find(({id})=>id===state.zone);
 const door=game.world.sites.find(site=>site.look==='depths-door');
 if(!door)throw Error('missingDungeonDoor');
 const members=state.members.map((member,index)=>{
  const p=game.createPlayer(index+1,'',door.x,door.y+2,0);
  const {role,food}=member,camp=role==='camp';
  p.depths.role=role;
  p.coins=zone.fee;
  if(camp)equipCamp(p,member);
  else equipFighter(p,member,zone);
  game.applyDungeonPicks(p,{
   gearSet:null,path:camp?member.path:null,food:food?game.withRarity(food.id,food.tier):null,eatAt:camp?0:member.build.eatAt/100,
   supply:camp||member.supply[zone.id]<0?null:member.supply[zone.id],dust:camp?null:member.dust
  },null,zone.id);
  return {role,p};
 });
 return {job,members,level:zone.first,tick,seed:validateSimulationSeed(seed),camp:true,runs:state.runs};
}
