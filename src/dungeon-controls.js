import {pageHeading} from './page-heading.js';
import {bonusPercent,formatCardNumber,formatPercent,formatUnitPrice} from './number-format.js';
import {randomSimulationSeed} from './simulation-seed.js';
import * as game from './upstream.js';
import {characterFoodSelection,characterFoodThreshold,characterGearRow,characterGroup,characterOutfitBlock,characterLoadout,characterOptions,characterRarities,characterSkills,escapeCharacterText as esc} from './character-build.js';
import {characterBuildPanel,characterStorageFailureText,isCharacterImportConnectionError,probeCharacter,renderCharacterImportStatus,requestCharacter} from './import-controls.js';
import {importDungeonParty} from './dungeon-import.js';
import {dungeonChestValuation,dungeonCostCategory,dungeonCostEstimate,dungeonDailyEstimate} from './dungeon-economics.js';
import {dungeonItemLine,dungeonProfitMarkup} from './dungeon-profit-results.js';
import {bindResultSettings,pageValuation,resultSettings} from './page-prices.js';
import {getSnapshot,subscribe} from './price-service.js';
import {dungeonDustNote,dungeonEarringNote,dungeonFedNote,dungeonFoodNote,dungeonSignatureNote,dungeonZonePotionNote} from './dungeon-config-effects.js';
import {dungeonObservationMarkup} from './dungeon-results.js';
import {characterBonusField,characterFieldWithNote,updateCharacterBonusNote} from './character-bonus-fields.js';
import {potionEffectNote} from './potion-effects.js';
import {translatedItemName,translatedName} from './i18n.js';
import {combatOutfitEffectsNote,configuredWorkEquipment,outfitEffectsNote,veinBlessingNote,workOutfitXpEffect} from './work-config-effects.js';
import {makePlayer,equippedItemId,gearDetails,gearEnhancementLimit,gearForStyle,gearRelicLimit,selectStyle,skills,slots} from './model.js';
import {campBrews,campGearChoices,campRooms,campSkillTypes,campSlots,createDungeonJob,dungeonBrews,dungeonEquipmentIssues,dungeonFoodBuffs,dungeonFoodKeepFreeLimit,dungeonFoods,dungeonMasteries,dungeonMaxRuns,dungeonPaths,dungeonRooms,dungeonStorageKey,dungeonWorkerUrl,fighterPerks,normalizeDungeon,resetDungeonMember,validDungeonLineup} from './dungeon-model.js';
import {MAX_WORLD_RARITY} from './manual-settings.js';
import {readDungeonDebug} from './debug-controls.js';

const pathNames={
 quartermaster:['厨师','Chef'],smith:['铁匠','Smith'],carpenter:['制箭师','Fletcher'],
 herbalist:['酿药师','Brewer'],thief:['盗贼','Thief'],alchemist:['炼金师','Alchemist']
};
const labels={
 melee:'Melee',ranged:'Ranged',magic:'Magic',defence:'Defence',hitpoints:'Hitpoints',
 mining:'Mining',fishing:'Fishing',woodcutting:'Woodcutting',farming:'Farming',thieving:'Thieving',
 cooking:'Cooking',smithing:'Smithing',fletching:'Fletching',herblore:'Herblore',crafting:'Crafting',alchemy:'Alchemy',
 pickaxe:'Pickaxe',rod:'Fishing rod',axe:'Axe',gloves:'Gloves',hoe:'Hoe',flask:'Flask',
 pan:'Pan',hammer:'Hammer',knife:'Knife',mortar:'Mortar',needle:'Needle',
 weapon:'Weapon',shield:'Off-hand',helmet:'Head',body:'Body',legs:'Legs',ring:'Ring',amulet:'Amulet',earring:'Earring',mount:'Mount'
};
const zoneIcons={
 1:'<path d="M8 16l8-8a2 2 0 1 0 2-3 2 2 0 1 0-3 2l-8 8a2 2 0 1 0-2 3 2 2 0 1 0 3-2Z"/>',
 2:'<path d="M5 21h14M7 21V8a5 5 0 0 1 10 0v13M12 7v7m-2-4h4"/>',
 3:'<path d="M12 3v18M4.2 7.5l15.6 9m0-9-15.6 9M9 5l3 3 3-3m-6 14 3-3 3 3"/>'
};
const details=new Map();
let state,language='zh',activeMember=0,storageStatus='',worker=null,job=0,outcome=null;
let importBusy=false,importResult=null,importGeneration=0;
let seedDraft='',runsDraft=null;
const text=(zh,en)=>language==='zh'?zh:en;
const name=value=>translatedName(value,language);
const named=key=>name(labels[key]);
const itemName=id=>name(game.item(id).name);
const empty=()=>text('无','None');
const title=(zone)=>text(`地下城 ${zone.id}`,`Dungeon ${zone.id}`);
const getZone=()=>game.dungeonZones.find(zone=>zone.id===state.zone);
const rarityOptions=()=>characterRarities(language).map((label,id)=>[id,label]);

function load(){
 if(state)return;
 try{state=normalizeDungeon(JSON.parse(localStorage.getItem(dungeonStorageKey)));}
 catch{state=normalizeDungeon();storageStatus='read';}
}

function save(){
 try{localStorage.setItem(dungeonStorageKey,JSON.stringify(state));storageStatus='';}
 catch{storageStatus='write';}
}

const select=(path,label,choices,value,disabled=false)=>`<label class="potion"><span>${esc(label)}</span><select data-dungeon-field="${path}" ${disabled?'disabled':''}>${characterOptions(choices,value)}</select></label>`;
const levelField=(skill,value)=>`<label class="number-field"><span>${esc(named(skill))}</span><input type="number" min="1" max="${game.maxLevel}" step="1" value="${value}" data-dungeon-field="build.levels.${skill}"></label>`;
const grid=(content,extra='')=>`<div class="character-field-grid${extra?' '+extra:''}">${content}</div>`;
const group=(id,label,content)=>characterGroup(`dungeon-member-${activeMember}-${id}`,label,content);
const storageText=()=>storageStatus==='read'?text('已保存的地牢配置无法读取，当前使用默认配置。','Saved dungeon settings could not be read. Default settings are shown.')
 :storageStatus==='write'?characterStorageFailureText(language)
 :text('● 队伍配置独立保存在此浏览器','● Party settings saved separately in this browser');

function roleControls(member){
 if(member.role!=='camp')return select('role',text('站位','Position'),[['front',text('前排','Front')],['back',text('后排','Back')]],member.role);
 const otherPath=state.members[activeMember===3?4:3].path;
 const options=dungeonPaths.map(path=>{
  const label=`${text(...pathNames[path])} (${campSkillTypes(path).map(named).join(' + ')})`;
  return `<option value="${path}" ${path===member.path?'selected':''} ${path===otherPath&&path!==member.path?'disabled':''}>${esc(label)}</option>`;
 });
 return `<label class="potion"><span>${text('后勤路线','Camp path')}</span><select data-dungeon-field="path">${options.join('')}</select></label>`;
}

function gearNote(member,slot){
 const value=member.build.gear[slot];
 if(!value.id)return '—';
 const encoded=equippedItemId(value);
 const camp=member.role==='camp';
 const route=camp?game.dungeonPaths[member.path]:null;
 const tool=camp&&campSkillTypes(member.path).some(skill=>game.dungeonToolSlot(skill)===slot);
 const gear=tool?game.tool(encoded):gearDetails(slot,encoded);
 if(!gear)return '—';
 const speedLabel=slot==='mount'?text('移动速度','Movement speed'):text('工具速度','Tool speed');
 return [
  Number.isFinite(gear.bonus)&&`${speedLabel} ${bonusPercent(gear.bonus,language)}`,
  gear.accuracy&&`${text('命中','Accuracy')} +${gear.accuracy}`,
  gear.strength&&`${text('力量','Strength')} +${gear.strength}`,
  gear.defence&&`${text('防御','Defence')} +${gear.defence}`,
  gear.luck&&`${text('幸运','Luck')} ${bonusPercent(gear.luck,language)}`,
  gear.speed&&`${text('基础攻击间隔','Base attack interval')} ${formatCardNumber(gear.speed*game.tickMs/1000,language)} ${text('秒','s')}`,
  tool&&slot===game.dungeonToolSlot(route.gather)&&`${text('幸运','Luck')} ${bonusPercent(game.toolLuck(encoded),language)}`,
  slot==='earring'&&dungeonEarringNote(encoded,camp,language),
  camp&&slot==='shield'&&gear.offhand&&campSkillTypes(member.path).includes(gear.offhand.skill)&&
   `${named(gear.offhand.skill)}${text('速度',' speed')} ${bonusPercent(gear.offhand.lift,language)}`
 ].filter(Boolean).join(' · ')||'—';
}

function gearRow(member,slot){
 const camp=member.role==='camp',value=member.build.gear[slot],{id}=value;
 const source=camp?campGearChoices(slot):gearForStyle(slot,member.build.style).sort((a,b)=>a.levelReq-b.levelReq);
 const choices=source.map(gear=>[gear.itemId,`${itemName(gear.itemId)}${!camp&&slot!=='mount'?` · ${gear.levelReq}`:''}`]);
 const noGear=slot==='weapon'?text('空手','Unarmed'):empty();
 if(slot!=='weapon'||member.build.style==='melee')choices.unshift([0,noGear]);
 return characterGearRow({language,attribute:'data-dungeon-gear',slot,label:named(slot),value,choices,
  selectionTitle:id?itemName(id):noGear,maxPlus:gearEnhancementLimit(id),canEnhance:game.canEnhance(id),
  hasRarity:game.itemSupportsRarity(id),relicLimit:camp?0:gearRelicLimit(id),note:gearNote(member,slot)});
}

function foodGroup(member){
 const camp=member.role==='camp';
 const caps=text(['仅普通','最高罕见','最高稀有','最高史诗','任意品质'],['Normal only','Up to uncommon','Up to rare','Up to epic','Any rarity']);
 const food=characterFoodSelection({language,attribute:'data-dungeon-field',id:'dungeon-food',
  label:camp?text('装入','Packs'):text('食物','Food'),
  choices:[[0,camp?empty():text('从不进食','Never eats')],...dungeonFoods.map(({id})=>[id,itemName(id)])],
  value:member.food?.id??0,tier:member.food?.tier??0,
  canSelectTier:!!member.food&&game.itemSupportsRarity(member.food.id),
  noteId:'dungeon-food-healing-note',note:dungeonFoodNote(member,language)});
 const fields=`<div class="character-field-grid character-food-fields dungeon-food-selection">${food}</div>`
  +(camp?'':characterFoodThreshold(language,'data-dungeon-field="build.eatAt"',member.build.eatAt,!member.food,text('进食于 (%)','Eat at (%)'))
   +`<div>${select('foodMaxTier',text('可吃','May eat'),caps.map((label,tier)=>[tier,label]),member.foodMaxTier,!member.food)}
   <p class="micro">${text('仅限制其他食物。','Other foods only.')}</p></div>`);
 const buffs=camp?'':dungeonFoodBuffs.map(key=>{
  const label=key==='fed'?text('饱食','Well fed'):text('扎根','Well rooted');
  const note=key==='fed'?dungeonFedNote(member,language)
   :text('受到伤害 −20%。','Damage taken −20%.');
  const noteId=`dungeon-food-${key}-note`;
  return `<div class="character-food-buff"><label class="check"><span>${label}</span>
   <input type="checkbox" data-dungeon-field="build.${key}" aria-describedby="${noteId}" ${member.build[key]?'checked':''}></label>
   <p class="micro" id="${noteId}">${note}</p></div>`;
 }).join('');
 const keepFree=`<div><label class="number-field"><span>${text('预留空格','Keep free')}</span>
  <input type="number" min="0" max="${dungeonFoodKeepFreeLimit(member)}" step="1" value="${member.foodKeepFree}" data-dungeon-field="foodKeepFree"></label>
  <p class="micro">${text('装食物时保留。','Reserved when packing food.')}</p></div>`;
 return group('food',text('食物','Food'),grid(fields+buffs+keepFree));
}

function potionsGroup(member){
 const camp=member.role==='camp';
 const inactive=text('未启用','Inactive');
 const brews=(camp?campBrews:dungeonBrews).map(({kind,itemId})=>{
  const tier=member.build.brews[kind];
  return `<div>${select(`build.brews.${kind}`,itemName(itemId),[[-1,inactive],...rarityOptions()],tier)}
  <p class="micro">${esc(potionEffectNote(kind,tier,language))}</p></div>`;
 }).join('');
 return group('potions',text('药剂','Potions'),grid(brews+(camp
  ?characterFieldWithNote(select('build.blessing',text('矿脉祝福','Vein Blessing'),
   [[0,inactive],[1,text('启用','Enabled')]],Number(member.build.blessing)),veinBlessingNote(language,{xp:false,rarity:true})):''),
  'character-potions'));
}

function dungeonSupplyPlayer(member){
 const weapon=member.build.gear.weapon;
 return {depths:{gearSet:null},equipment:{weapon:weapon.id?equippedItemId(weapon):null}};
}

function suppliesGroup(member){
 const dust=characterFieldWithNote(
  select('dust',text('粉尘','Dust'),[['',empty()],...Object.entries(game.dungeonDust).map(([key,id])=>[key,itemName(id)])],member.dust??''),
  dungeonDustNote(member.dust,language));
 const label=text('地牢补给','Dungeon supplies');
 if(member.role==='camp')return group('supplies',label,grid(dust));
 const zone=getZone(),tier=member.supply[zone.id];
 const player=dungeonSupplyPlayer(member);
 const item=game.dungeonSupplyItem(player,zone.id);
 const inactive=text('未启用','Inactive'),enabled=text('启用','Enabled');
 return group('supplies',label,grid(
   characterFieldWithNote(
    select(`supply.${zone.id}`,item?itemName(item):text('招牌技补给','Signature supply'),[[-1,empty()],...rarityOptions()],tier,!item),
    dungeonSignatureNote(game.dungeonSignature(player),item?tier:-1,language))
   +dust
   +game.dungeonZones.map(({id,potion})=>characterFieldWithNote(
    select(`zonePotion.${id}`,itemName(potion),[[0,inactive],[1,enabled]],Number(member.zonePotion[id])),
    dungeonZonePotionNote(id,language))).join('')
  ));
}

function bonusGroup(id,label,entries,values){
 const fields=entries.map(entry=>{
  const path=`${id}.${entry.id}`;
  return characterBonusField('dungeon',path,name(entry.name),values[entry.id],language,{inputPath:`build.${path}`});
 }).join('');
 return group(id,label,grid(fields));
}

function memberOutfitNote(member){
 if(member.role!=='camp')return combatOutfitEffectsNote(makePlayer(member.build).player.equipment,language);
 const equipment=configuredWorkEquipment(member.build.gear);
 return outfitEffectsNote(campSkillTypes(member.path).map(skill=>
  workOutfitXpEffect(equipment,skill,named(skill),language)),language);
}

function memberFields(member){
 const camp=member.role==='camp',build=member.build;
 const skillList=camp?campSkillTypes(member.path):skills;
 const levels=characterSkills(text('技能与等级','Skills and levels'),skillList.map(skill=>({
  button:`<button type="button" ${camp||!['melee','ranged','magic'].includes(skill)?'disabled':`data-dungeon-style="${skill}" aria-pressed="${build.style===skill}" class="${build.style===skill?'selected':''}"`}>${esc(named(skill))}</button>`,
  field:levelField(skill,build.levels[skill])
 })),{work:camp});
 const equipment=group('equipment',camp?text('工具与装备','Tools & equipment'):text('装备','Equipment'),
  `<div class="character-equipment">${(camp?campSlots(member.path):slots).map(slot=>gearRow(member,slot)).join('')}</div>
   ${characterOutfitBlock(memberOutfitNote(member))}`);
 const masteries=camp?game.masteries.filter(({id})=>Object.hasOwn(build.masteries,id)):dungeonMasteries;
 const perks=camp?game.perks.filter(({id})=>Object.hasOwn(build.perks,id)):fighterPerks;
 const perkFields=perks.map(perk=>{
  const id=perk.id,path=camp?`build.perks.${id}`:id==='meals'?'build.meals':`build.manual.perks.${id}`;
  const value=camp?build.perks[id]:id==='meals'?build.meals:build.manual.perks[id];
  return characterBonusField('dungeon',`perks.${id}`,name(perk.name),value,language,{inputPath:path});
 }).join('');
 const groups=foodGroup(member)+potionsGroup(member)+suppliesGroup(member)
  +bonusGroup('masteries',text('精通','Masteries'),masteries,build.masteries)
  +bonusGroup('house',text('家园','Home'),camp?campRooms(member.path):dungeonRooms,build.house)
  +group('perks',text('特权','Perks'),grid(perkFields));
 return roleControls(member)+characterLoadout(levels,equipment,groups);
}

function rememberDetails(host){
 for(const element of host.querySelectorAll('details[id]'))details.set(element.id,element.open);
}

function partyBuffs(){
 return characterGroup('dungeon-party-buffs',text('全队增益','Party buffs'),`
  ${grid(`<label class="number-field"><span>${text('世界增益稀有发现 (%)','World buff rare finds (%)')}</span>
   <input id="dungeon-world-rarity" type="number" min="0" max="${MAX_WORLD_RARITY}" step="any" value="${state.worldRarity}" aria-describedby="dungeon-world-rarity-note">
  </label>`)}
  <p id="dungeon-world-rarity-note" class="micro">${text('影响两名后勤的产出品质。','Affects the output quality of both camp members.')}</p>
  <p class="micro">${text('暂不计入地牢经验及升级加成，包括公会经验、世界增益经验、经验获取精通、矿脉灵药、战斗成员的矿脉祝福、训练场和盔甲架。','Dungeon XP and level-up bonuses are excluded for now, including guild XP, world buff XP, XP mastery, Elixir of the Vein, Vein Blessing for fighters, Training Yard, and Armour Stand.')}</p>`,false);
}

const partyImportMessages={
 dungeonScriptOutdated:['请更新实验室助手并刷新游戏和实验室。','Update the Lab Assistant and refresh the game and the Lab.'],
 noDungeonParty:['请先在游戏里打开当前队伍的模拟窗口。','Open the current party’s simulator in the game first.'],
 incompleteDungeonParty:['队伍资料未齐或已变化，请在游戏里重新打开当前队伍的模拟窗口。','Party data is incomplete or has changed. Reopen the current party’s simulator in the game.'],
 wrongDungeonLineup:['需要三名战斗成员及两名不同路线的后勤成员。','The party needs three fighters and two skillers on different paths.'],
 hiddenDungeonMember:['有队友未向队伍共享装备。','A party member has hidden their equipment from the party.'],
 dungeonCaptureFailed:['脚本保存队伍资料失败，请在游戏里重新打开模拟窗口。','The script could not save the party data. Reopen the simulator in the game.'],
 dungeonEditConflict:['读取期间配置已修改，请重新导入。','The configuration changed during the import. Try again.']
};
const partyImportText=code=>Object.hasOwn(partyImportMessages,code)?text(...partyImportMessages[code]):undefined;

function renderPartyImport(){
 const button=document.getElementById('dungeon-import'),status=document.getElementById('dungeon-import-status');
 if(!button||!status)return;
 button.disabled=importBusy;
 const {error,partial,warnings=[]}=importResult??{};
 const message=importBusy?text('正在读取队伍资料…','Reading party data…')
  :partial?text('已导入可读取的队伍配置。','Imported the available party settings.')
  :!importResult?text('在游戏里打开队伍的模拟窗口，再导入。','Open the party simulator in the game, then import.')
  :warnings.length?'':undefined;
 const errorText=error==='dungeonSaveFailed'?characterStorageFailureText(language,{preserved:true}):partyImportText(error);
 renderCharacterImportStatus(status,language,importResult,importBusy,{message,errorText,warnings:warnings.map(partyImportText).join(' '),warningSeparator:' '});
}

async function readParty(){
 if(importBusy)return;
 const generation=++importGeneration,initial=state;
 importBusy=true;importResult=null;
 renderPartyImport();
 try{
  if((await probeCharacter()).dungeonPartyVersion!==1)throw Error('dungeonScriptOutdated');
  if(generation!==importGeneration)return;
  const {party}=await requestCharacter('readDungeonParty');
  if(generation!==importGeneration)return;
  if(state!==initial)throw Error('dungeonEditConflict');
  const {state:next,warnings}=importDungeonParty(state,party);
  if(next!==state){
   try{localStorage.setItem(dungeonStorageKey,JSON.stringify(next));}
   catch{throw Error('dungeonSaveFailed');}
   storageStatus='';
   commit(document.getElementById('dungeon-content'),()=>{state=next;},{persist:false});
   importResult=warnings.length?{partial:true,warnings}:{
    capturedAt:[party.cards?.receivedAt,party.group?.receivedAt].find(time=>Number.isFinite(time)&&time>0)
   };
  }else importResult={warnings};
 }catch(error){
  if(generation===importGeneration){
   const code=error.message;
   const known=Object.hasOwn(partyImportMessages,code)||isCharacterImportConnectionError(code)||code==='dungeonSaveFailed';
   importResult={error:known?code:'invalidSnapshot'};
   if(!known&&code!=='invalidDungeonParty')console.error('[Dungeon party import]',error);
  }
 }finally{
  if(generation===importGeneration){importBusy=false;renderPartyImport();}
 }
}

function memberLabel({name},index){
 return name??(index<3?text(`战斗 ${index+1}`,`Fighter ${index+1}`):text(`后勤 ${index-2}`,`Skiller ${index-2}`));
}

const reviewNoteId='dungeon-import-review';
const reviewField=input=>input.dataset.dungeonField??`build.${input.dataset.dungeonGear}`;

function pendingReview(member,zone){
 const missing=member.missing??[];
 if(member.role==='camp'){
  const {path}=member;
  return missing.some(field=>{
   const [,group,key]=field.split('.');
   if(group==='levels')return campSkillTypes(path).includes(key);
   if(group==='gear')return campSlots(path).includes(key);
   if(group==='house')return campRooms(path).some(({id})=>id===key);
   return true;
  });
 }
 return missing.some(field=>{
  if(field.startsWith('supply.'))return field===`supply.${zone.id}`&&game.dungeonSupplyItem(dungeonSupplyPlayer(member),zone.id);
  return !['build.eatAt','foodMaxTier'].includes(field)||member.food!==null;
 });
}

function updateReviewIndicators(host){
 const zone=getZone(),pending=state.members.map(member=>pendingReview(member,zone));
 host.querySelector(`#${reviewNoteId}`).hidden=!pending.some(Boolean);
 for(const tab of host.querySelectorAll('[data-dungeon-member]')){
  const marked=pending[tab.dataset.dungeonMember];
  tab.toggleAttribute('data-dungeon-review-pending',marked);
  if(marked)tab.setAttribute('aria-describedby',reviewNoteId);
  else tab.removeAttribute('aria-describedby');
 }
}

function showReviewFields(host,member){
 const missing=new Set(member.missing);
 for(const input of host.querySelectorAll('[data-dungeon-field], [data-dungeon-gear]')){
  const path=reviewField(input);
  if(input.disabled||!missing.has(path))continue;
  const label=input.closest('label');
  const fieldName=input.getAttribute('aria-label')??label.querySelector('span')?.textContent;
  const button=document.createElement('button');
  button.type='button';
  button.className='text-button dungeon-confirm-default';
  button.dataset.dungeonConfirm=path;
  button.textContent=text('接受当前值','Accept current value');
  button.setAttribute('aria-label',`${button.textContent} · ${fieldName}`);
  input.dataset.dungeonUnread=path;
  input.setAttribute('aria-describedby',[input.getAttribute('aria-describedby'),reviewNoteId].filter(Boolean).join(' '));
  if(input.dataset.dungeonGear){
   input.closest('.gear-row').append(button);
  }else{
   const wrapper=document.createElement('div');
   wrapper.className='dungeon-import-field';
   label.before(wrapper);
   wrapper.append(label,button);
  }
 }
 updateReviewIndicators(host);
}

function confirmField(path){
 const member=state.members[activeMember];
 if(!member.missing?.includes(path))return false;
 member.missing=member.missing.filter(field=>field!==path);
 return true;
}

function clearReviewField(input){
 const path=input.dataset.dungeonUnread;
 if(path===undefined)return;
 delete input.dataset.dungeonUnread;
 const descriptions=input.getAttribute('aria-describedby').split(/\s+/).filter(id=>id!==reviewNoteId);
 if(descriptions.length)input.setAttribute('aria-describedby',descriptions.join(' '));
 else input.removeAttribute('aria-describedby');
 const host=document.getElementById('dungeon-member');
 host.querySelector(`[data-dungeon-confirm="${path}"]`).remove();
 updateReviewIndicators(host);
}

function renderMember(){
 const host=document.getElementById('dungeon-member');
 rememberDetails(host);
 const member=state.members[activeMember];
 const buttons=state.members.map((member,i)=>{
  const label=memberLabel(member,i);
  return `<button type="button" data-dungeon-member="${i}" aria-pressed="${i===activeMember}" class="${i===activeMember?'selected':''}">${esc(label)}<span class="dungeon-review-marker" aria-hidden="true"></span></button>`;
 }).join('');
 host.innerHTML=characterBuildPanel(language,{page:'dungeon',importId:'dungeon-import',statusId:'dungeon-import-status',
  importLabel:text('导入游戏队伍','Import game party'),automatic:false,
  resetLabel:text('清空当前角色','Clear current character'),resetAllLabel:text('清空所有角色','Clear all characters'),content:`
  <div class="presets dungeon-roles" role="group" aria-label="${text('队伍成员','Party members')}">${buttons}</div>
  <p id="${reviewNoteId}" class="micro dungeon-import-review" hidden>${text('红色标记表示游戏数据未提供可用配置。可手动修改，或接受当前值。','Red marks indicate settings unavailable from the game. Edit them or accept the current values.')}</p>
  ${memberFields(member)}
  ${partyBuffs()}
  <p id="dungeon-save" class="save-note" role="status">${storageText()}</p>`});
 for(const element of host.querySelectorAll('details[id]')){
  if(details.has(element.id))element.open=details.get(element.id);
  element.ontoggle=()=>{if(element.isConnected)details.set(element.id,element.open);};
 }
 showReviewFields(host,member);
 renderPartyImport();
}

function stat(label,value,primary=false){
 return `<div class="stat${primary?' primary':''}"><span>${label}</span><strong>${value}</strong></div>`;
}

function formatDungeonTime(ticks){
 const duration=ticks*game.tickMs/1000;
 if(duration<60)return `${formatCardNumber(duration,language)} ${text('秒','s')}`;
 const seconds=Math.round(duration);
 const minutes=Math.floor(seconds/60),remainder=seconds%60;
 return text(`${minutes}分${remainder}秒`,`${minutes} min ${remainder} s`);
}

function renderOutcome(){
 const host=document.getElementById('dungeon-outcome');
 if(!host)return;
 const session=outcome,tally=session?.tally,summary=tally?.runs?game.summarizeDungeon(tally):null;
 const status=session?.status, count=session?` · ${tally?.runs??0} / ${session.runs}`:'';
 const duplicate=!validDungeonLineup(state);
 const equipmentIssues=dungeonEquipmentIssues(state);
 const message=duplicate?text('两名后勤须选择不同路线。','Choose a different path for each skiller.'):({
  running:text('正在模拟','Simulating')+count,stopped:text('已停止','Stopped')+count,
  done:text('已完成','Complete')+count,error:text('地牢模拟失败。','Dungeon simulation failed.'),
  rejected:text('原版模拟未能让队伍入场。','The original simulator could not admit the party.')
 }[status]??'');
 document.getElementById('dungeon-start').disabled=runsDraft!==null||enteredSeed()===null||duplicate||equipmentIssues.length>0||status==='running';
 document.getElementById('dungeon-stop').disabled=status!=='running';
 document.getElementById('dungeon-progress-text').textContent=message;
 const equipmentError=document.getElementById('dungeon-equipment-error');
 equipmentError.innerHTML=equipmentIssues.map(({index,id,skill,level})=>{
  const requirement=text(`需要${named(skill)} ${level} 级`,`requires ${named(skill)} level ${level}`);
  return `<li>${esc(`${memberLabel(state.members[index],index)} · ${itemName(id)} · ${requirement}`)}</li>`;
 }).join('');
 equipmentError.hidden=!equipmentIssues.length;
 const progress=document.getElementById('dungeon-progress');
 progress.hidden=status!=='running';
 progress.max=session?.runs??1;
 progress.value=tally?.runs??0;
 const members=(session?.members??[]).map((member,index)=>({
  ...member,label:memberLabel(member,index),route:member.path?text(...pathNames[member.path]):null
 }));
 const relics=session?.observation?.relics;
 const relicsPer=tally?.seats>0&&relics!==undefined?relics/tally.seats:null;
 const cycleHours=tally?.cycleTicks*game.tickMs/3600000;
 const uncertainty=summary&&formatCardNumber(summary.plus,language,0);
 const clearChance=summary
  ?formatPercent(tally.cleared/tally.runs,language)+`<small>${text(`（±${uncertainty} 个百分点）`,` (±${uncertainty} pp)`)}</small>`
  :'—';
 host.innerHTML=`
  ${session?.stale?`<p class="table-note">${text('结果来自修改前的配置。','These results use the previous configuration.')}</p>`:''}
  <div class="stats dungeon-stats">
   ${stat(text('通关率','Clear chance'),clearChance,true)}
   ${stat(text('平均通关时间','Average clear time'),summary?summary.clearTicks===null?text('未通关','No clears'):formatDungeonTime(summary.clearTicks):'—')}
   ${stat(text('每小时通关次数','Clears per hour'),summary&&cycleHours>0?formatCardNumber(tally.cleared/cycleHours,language,1):'—')}
   ${stat(text('每人每小时宝箱','Chests per player per hour'),summary?formatCardNumber(summary.chestsPerHour,language,1):'—')}
   ${stat(text('每人每小时遗物','Relics per player per hour'),relicsPer===null||!(cycleHours>0)?'—':formatCardNumber(relicsPer*tally.runs/cycleHours,language,1))}
   ${stat(text('每人每次宝箱','Chests per player per run'),summary?formatCardNumber(summary.chestsPer,language,2):'—')}
   ${stat(text('每人每次遗物','Relics per player per run'),relicsPer===null?'—':formatCardNumber(relicsPer,language,2))}
  </div>
  ${dungeonObservationMarkup(session?.observation,members,language)}`;
 renderCosts();
}

export function syncDungeonProfitVisibility(){
 const panel=document.getElementById('dungeon-profit');
 const hidden=readDungeonDebug()!==true;
 if(panel.hidden===hidden)return;
 panel.hidden=hidden;
 if(!hidden)renderCosts();
}

function renderCosts(){
 const panel=document.getElementById('dungeon-profit');
 if(!panel||panel.hidden)return;
 const host=document.getElementById('dungeon-costs');
 const {tally,observation,members=[],stale,zone=getZone()}=outcome??{};
 const valuation=pageValuation('dungeon',getSnapshot());
 let chest,estimate,daily,overflow=false;
 try{
  chest=dungeonChestValuation(zone,state.keyTier,valuation,{zeroEarrings:state.zeroEarrings});
  estimate=dungeonCostEstimate(tally,observation,members,id=>valuation(id,'consumables'));
  daily=dungeonDailyEstimate(tally,observation,estimate,zone,state.keyTier,chest,valuation);
 }catch(error){
  if(error.message!=='priceOverflow')throw error;
  overflow=true;
 }
 const formatMoney=value=>value==null?'—':formatUnitPrice(value,language);
 const rarities=characterRarities(language);
 const itemLabel=id=>esc(translatedItemName(id,language)+(game.itemSupportsRarity(game.baseItemId(id))?' · '+rarities[game.itemTier(id)]:''));
 const costItem=({id,quantity,estimated,price,amount})=>dungeonItemLine(itemLabel(id),formatMoney(price),
  (estimated?text('估算 ','Est. '):'')+formatCardNumber(quantity*daily.perDay,language,2),formatMoney(amount===null?null:amount*daily.perDay));
 const openDetails=new Set([...host.querySelectorAll('details[open]')].map(detail=>detail.id));
 const focusedDetail=document.activeElement?.closest('#dungeon-costs details')?.id;
 const detail=(id,summary,body)=>`<details id="${id}" class="reward-detail"${openDetails.has(id)?' open':''}>
   <summary>${summary}</summary><div>${body}</div>
  </details>`;
 const costCell=(items,category,index)=>{
  if(!daily)return '—';
  const campFood=category==='food'&&members[index].role==='camp';
  if(!items.length){
   return campFood&&observation.members[index+1].foodGiven===0?'0':'—';
  }
  const priced=items.filter(item=>item.amount!==null);
  const total=priced.length||campFood?priced.reduce((sum,item)=>sum+item.amount,0):null;
  const warning=text('部分物资缺价，金额仅含已定价项目。','Some supplies are unpriced. Amounts include priced entries only.');
  const note=priced.length<items.length?`<span title="${warning}" aria-label="${warning}">⚠</span> `:'';
  return detail(`dungeon-cost-${index}-${category}`,note+formatMoney(total===null?null:total*daily.perDay),items.map(costItem).join(''));
 };
 const headers=[text('角色','Character'),text('入场费/天','Entry fees/day'),text('食物/天','Food/day'),text('地牢补给/天','Dungeon supplies/day'),text('药剂/天','Potions/day'),
  text('地牢成本/天','Dungeon cost/day'),text('利润/天','Profit/day')];
 const dailyCell=(amount,missing,profit=false)=>{
  const note=profit?text('利润估值不完整','Incomplete profit estimate'):text('仅含已定价项目','Priced entries only');
  return `<td class="dungeon-daily-amount">${missing?`<span title="${note}" aria-label="${note}">⚠</span> `:''}${formatMoney(amount)}</td>`;
 };
 const scrollPositions=Array.from(host.querySelectorAll('.table-scroll'),table=>[table.id,table.scrollLeft]);
 host.innerHTML=`
  ${stale?`<p class="table-note">${text('结果来自修改前的配置。','These results use the previous configuration.')}</p>`:''}
  ${overflow?`<p class="issue-box" role="alert">${text('收益或成本超出可估算范围。','Income or cost exceeds the supported range.')}</p>`
   :dungeonProfitMarkup(chest,daily,title(zone),language,itemLabel,detail)}
  ${estimate?.missing?`<p class="micro">${text('部分物资缺价，金额仅含已定价项目。','Some supplies are unpriced. Amounts include priced entries only.')}</p>`:''}
  <h3 id="dungeon-cost-table-title">${text('各角色成本与收益','Costs and earnings by character')}</h3>
  <div class="table-scroll" id="dungeon-character-cost-scroll" tabindex="0" role="region" aria-labelledby="dungeon-cost-table-title">
   <table class="dungeon-cost-table" aria-labelledby="dungeon-cost-table-title"><thead><tr>${headers.map((label,index)=>`<th scope="col"${index>=5?' class="dungeon-daily-amount"':''}>${label}</th>`).join('')}</tr></thead>
   <tbody>${estimate?estimate.rows.map(({entryFee:fee,items},index)=>{
    const cells={food:[],supply:[],potion:[]};
    for(const item of items)cells[dungeonCostCategory(item.id)].push(item);
    const share=daily?.rows[index];
    return `<tr><th scope="row">${esc(memberLabel(members[index],index))}</th><td>${formatMoney(daily?fee*daily.perDay:null)}</td>
     ${Object.entries(cells).map(([category,items])=>`<td data-cost-category="${category}">${costCell(items,category,index)}</td>`).join('')}
     ${dailyCell(share?.dungeonCost,share?.dungeonCostMissing)}
     ${dailyCell(share?.profit,share?.dungeonCostMissing||daily?.keys.amount===null||daily?.incomeMissing,true)}</tr>`;
   }).join(''):`<tr><td class="empty-results" colspan="${headers.length}">${text('暂无可估算的模拟样本。','No simulation samples to estimate yet.')}</td></tr>`}</tbody></table></div>
  ${daily?`<p class="table-note">${text('地牢成本按各角色的模拟消耗折算。每日收入和钥匙成本按五人均分。','Dungeon costs use each character’s simulated consumption. Daily income and key costs are shared equally among the five characters.')}</p>`:''}`;
 for(const [id,left] of scrollPositions){
  const table=document.getElementById(id);
  if(table)table.scrollLeft=left;
 }
 if(focusedDetail)document.getElementById(focusedDetail)?.querySelector('summary').focus({preventScroll:true});
}

subscribe(change=>{if(change.prices||change.market)renderCosts();});

function finish(status){
 worker?.terminate();
 worker=null;
 if(outcome)outcome.status=status;
 renderOutcome();
}

function invalidateOutcome(){
 if(outcome)outcome.stale=true;
 if(worker)finish('stopped');
}

export function leaveDungeon(){
 importGeneration++;importBusy=false;
 renderPartyImport();
 if(worker)finish('stopped');
}

function start(){
 const requestedSeed=enteredSeed();
 if(worker||runsDraft!==null||requestedSeed===null||!validDungeonLineup(state)||dungeonEquipmentIssues(state).length)return;
 const current=++job;
 outcome={runs:state.runs,zone:getZone(),status:'running',tally:null,stale:false,
  members:state.members.map(({name,role,path,build})=>{
   const brew=campBrews[0],tier=role==='camp'?build.brews[brew.kind]:-1;
   return {name,role,path,campDrink:tier>=0?game.withRarity(brew.itemId,tier):null};
  })};
 try{
  const seed=requestedSeed??randomSimulationSeed();
  if(requestedSeed===undefined){
   seedDraft=String(seed);
   document.getElementById('dungeon-seed').value=seedDraft;
  }
  outcome.seed=seed;
  const input=createDungeonJob(state,{job:current,seed});
  const task=new Worker(dungeonWorkerUrl);
  worker=task;
  task.onmessage=({data})=>{
   if(task!==worker||data.job!==current)return;
   outcome.tally=data.tally;
   outcome.observation=data.observation;
   if(data.done)finish(data.tally.runs===input.runs&&data.tally.seats===input.runs*5?'done':'rejected');
   else renderOutcome();
  };
  task.onerror=task.onmessageerror=()=>{if(task===worker)finish('error');};
  task.postMessage(input);
 }catch(error){console.error(error);finish('error');}
 renderOutcome();
}


function commit(host,edit,{refresh=true,persist=true}={}){
 edit();
 state=normalizeDungeon(state);
 if(persist)save();
 invalidateOutcome();
 if(refresh){
  const focused=document.activeElement;
  const selector=focused?.dataset.dungeonField? `[data-dungeon-field="${focused.dataset.dungeonField}"]`
   :focused?.dataset.dungeonGear?`[data-dungeon-gear="${focused.dataset.dungeonGear}"]`
   :focused?.dataset.dungeonStyle?`[data-dungeon-style="${focused.dataset.dungeonStyle}"]`
   :['dungeon-reset','dungeon-reset-all','dungeon-import'].includes(focused?.id)?'#'+focused.id:null;
  renderMember();
  if(selector)host.querySelector(selector)?.focus({preventScroll:true});
 }else document.getElementById('dungeon-save').textContent=storageText();
 renderOutcome();
}

function setMemberField(input){
 const member=state.members[activeMember],path=reviewField(input);
 confirmField(path);
 const value=input.value;
 if(path==='food.id'){member.food=Number(value)?{id:Number(value),tier:member.food?.tier??0}:null;return;}
 const keys=path.split('.'),key=keys.pop(),owner=keys.reduce((target,part)=>target[part],member);
 if(['role','path','dust'].includes(key)){owner[key]=value||null;return;}
 if(input.type==='checkbox'){owner[key]=input.checked;return;}
 owner[key]=path.startsWith('zonePotion.')||path==='build.blessing'?value==='1':Number(value);
 if(input.dataset.dungeonGear&&key==='id'&&member.role!=='camp'){
  if(gearRelicLimit(owner.id))owner.relics=1;
  else delete owner.relics;
 }
}

function numberEdit(host,input,normalizeInput){
 const key=input.dataset.dungeonField,gear=input.dataset.dungeonGear;
 if(!key&&!gear)return;
 const path=key??`build.${gear}`;
 if(gear?.endsWith('.relics')&&input.valueAsNumber===0){
  if(!normalizeInput)return;
  input.value='1';
 }
 const value=()=>path.split('.').reduce((current,part)=>current?.[part],state.members[activeMember]);
 if(input.value!==''&&input.checkValidity()&&Number(input.value)!==value()){
  commit(host,()=>setMemberField(input),{refresh:false});
  clearReviewField(input);
  if(gear){
   const slot=gear.split('.')[1];
   const member=state.members[activeMember];
   input.closest('.gear-row').querySelector('.gear-stats').textContent=gearNote(member,slot);
   host.querySelector('#dungeon-member .character-outfit-effect').textContent=memberOutfitNote(member);
  }else if(input.closest('.character-bonus-field')){
   const bonusPath=path==='build.meals'?'perks.meals':path.replace(/^build\.(?:manual\.)?/,'');
   updateCharacterBonusNote(input,'dungeon',bonusPath,value(),language);
   if(bonusPath==='perks.meals'){
    host.querySelector('#dungeon-food-healing-note').textContent=dungeonFoodNote(state.members[activeMember],language);
   }
   if(bonusPath==='perks.pockets'){
    const member=state.members[activeMember];
    const keepFree=host.querySelector('[data-dungeon-field="foodKeepFree"]');
    keepFree.max=dungeonFoodKeepFreeLimit(member);
    keepFree.value=member.foodKeepFree;
   }
  }
 }
 if(normalizeInput)input.value=value()??'';
}

function editRuns(host,input){
 const valid=input.checkValidity();
 runsDraft=valid?null:input.value;
 input.setAttribute('aria-invalid',String(!valid));
 document.getElementById('dungeon-runs-error').hidden=valid;
 if(valid&&input.valueAsNumber!==state.runs)commit(host,()=>{state.runs=input.valueAsNumber;},{refresh:false});
 else renderOutcome();
}

function editWorldRarity(host,input,normalizeInput){
 const value=input.valueAsNumber;
 if(Number.isFinite(value)&&input.checkValidity()&&value!==state.worldRarity){
  commit(host,()=>{state.worldRarity=value;},{refresh:false});
 }
 if(normalizeInput)input.value=state.worldRarity;
}

function enteredSeed(){
 const value=seedDraft.trim();
 if(!value)return undefined;
 const seed=Number(value);
 return /^\d+$/.test(value)&&seed<=0xffffffff?seed:null;
}

function editSeed(input){
 seedDraft=input.value;
 const seed=enteredSeed();
 input.setAttribute('aria-invalid',String(seed===null));
 document.getElementById('dungeon-seed-error').hidden=seed!==null;
 if(seed!=null&&outcome&&seed!==outcome.seed)invalidateOutcome();
 renderOutcome();
}

function renderSettings(){
 const host=document.getElementById('dungeon-settings');
 host.innerHTML=`
 <div class="panel-heading configuration-heading"><h2 id="dungeon-title">${text('地牢模拟','Dungeon simulation')}</h2></div>
 <div class="dungeon-simulation-fields">
  <div>
   <label class="potion"><span>${text('模拟次数','Runs')}</span>
    <input id="dungeon-runs" data-dungeon-field="runs" type="number" required min="1" max="${dungeonMaxRuns}" step="1"
     value="${esc(runsDraft??state.runs)}" aria-invalid="${runsDraft!==null}" aria-describedby="dungeon-runs-error">
   </label>
   <p id="dungeon-runs-error" class="micro" role="status" ${runsDraft===null?'hidden':''}>${text(`请输入 1 至 ${dungeonMaxRuns} 的整数。`,`Enter an integer from 1 to ${dungeonMaxRuns}.`)}</p>
  </div>
  <div>
   <label class="potion"><span>${text('随机种子','Random seed')}</span>
    <input id="dungeon-seed" type="text" inputmode="numeric" autocomplete="off" value="${esc(seedDraft)}"
     placeholder="${text('自动生成','Auto')}" aria-invalid="${enteredSeed()===null}" aria-describedby="dungeon-seed-error">
   </label>
   <p id="dungeon-seed-error" class="micro" role="status" ${enteredSeed()===null?'':'hidden'}>${text('请输入 0 至 4294967295 的整数。','Enter an integer from 0 to 4294967295.')}</p>
  </div>
 </div>
 <div class="import-actions">
  <button type="button" id="dungeon-start" class="secondary">${text('开始模拟','Simulate')}</button>
  <button type="button" id="dungeon-stop" class="secondary">${text('停止','Stop')}</button>
 </div>
 <progress id="dungeon-progress" aria-label="${text('地牢模拟进度','Dungeon simulation progress')}" hidden></progress>
 <p id="dungeon-progress-text" class="micro" role="status"></p>
 <div role="status"><ul id="dungeon-equipment-error" class="micro" hidden></ul></div>`;
}

export function renderDungeon(nextLanguage){
 language=nextLanguage;
 load();
 const host=document.getElementById('dungeon-content');
 if(!host)return;
 host.innerHTML=`<div class="results">
  ${pageHeading('dungeon',language)}
  <div class="presets gather-skills boss-picker" id="dungeon-zone-picker" role="group" aria-label="${text('地下城','Dungeon')}">
   ${game.dungeonZones.map(zone=>{
    const selected=zone.id===state.zone;
    return `<button type="button" data-dungeon-zone="${zone.id}" class="${selected?'selected':''}" aria-pressed="${selected}">
     <span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${zoneIcons[zone.id]??''}</svg></span>${title(zone)}
    </button>`;
   }).join('')}
  </div>
  <div id="dungeon-member"></div>
  <p class="issue-box dungeon-development-warning" role="alert">
   <strong>${text('地牢模拟仍在开发中','Dungeon simulation is still in development')}</strong>
   ${text('模拟使用的参数可能与游戏内的实际情况不一致，结果仅供参考。','Simulation inputs may differ from actual in-game conditions. Use the results as a guide.')}
  </p>
  <section id="dungeon-settings" class="panel config simulation-config" aria-labelledby="dungeon-title"></section>
  <section class="panel enemies" aria-labelledby="dungeon-result-title">
   <div class="enemies-heading"><h2 id="dungeon-result-title">${text('模拟结果','Simulation results')}</h2></div>
   <div id="dungeon-outcome"></div>
  </section>
  <section id="dungeon-profit" class="panel enemies" aria-labelledby="dungeon-cost-title" ${readDungeonDebug()===true?'':'hidden'}>
   <div class="enemies-heading simulation-heading result-panel-heading"><h2 id="dungeon-cost-title">${text('收益估算','Profit estimate')}</h2>${resultSettings('dungeon',language)}</div>
   <div class="dungeon-profit-options">
    ${select('keyTier',text('开箱钥匙品质','Chest key rarity'),rarityOptions(),state.keyTier)}
    <label class="check">
     <input type="checkbox" data-dungeon-field="zeroEarrings" ${state.zeroEarrings?'checked':''}>
     <span>${text('耳环按 0 估值','Value earrings at zero')}</span>
    </label>
   </div>
   <div id="dungeon-costs"></div>
  </section>
 </div>`;
 bindResultSettings('dungeon',null,renderCosts);
 renderSettings();
 renderMember();
 renderOutcome();
 host.onclick=event=>{
  const el=event.target.closest('button');
  if(!el)return;
  if(el.dataset.dungeonZone){
   const zone=Number(el.dataset.dungeonZone);
   if(zone===state.zone)return;
   commit(host,()=>{state.zone=zone;});
   for(const button of host.querySelectorAll('[data-dungeon-zone]')){
    const selected=button===el;
    button.classList.toggle('selected',selected);
    button.setAttribute('aria-pressed',String(selected));
   }
   return;
  }
  if(el.id==='dungeon-import')void readParty();
  if(el.id==='dungeon-start')start();
  if(el.id==='dungeon-stop')finish('stopped');
  if(el.dataset.dungeonMember!==undefined){
   activeMember=Number(el.dataset.dungeonMember);
   renderMember();
   host.querySelector(`[data-dungeon-member="${activeMember}"]`).focus({preventScroll:true});
  }
  if(el.dataset.dungeonConfirm){
   const path=el.dataset.dungeonConfirm;
   if(confirmField(path)){
    state=normalizeDungeon(state);
    save();
    renderMember();
    const fields=host.querySelectorAll('#dungeon-member [data-dungeon-field], #dungeon-member [data-dungeon-gear]');
    Array.from(fields).find(input=>reviewField(input)===path)?.focus({preventScroll:true});
   }
  }
  if(el.dataset.dungeonStyle)commit(host,()=>{const member=state.members[activeMember];member.build=selectStyle(member.build,el.dataset.dungeonStyle);});
  if(el.id==='dungeon-reset'||el.id==='dungeon-reset-all')commit(host,()=>{
   state.members=state.members.map((member,index)=>el.id==='dungeon-reset-all'||index===activeMember
    ?resetDungeonMember(member.role,member.path):member);
  });
 };
 host.oninput=({target})=>{
  if(target.id==='dungeon-seed')editSeed(target);
  else if(target.id==='dungeon-runs')editRuns(host,target);
  else if(target.id==='dungeon-world-rarity')editWorldRarity(host,target,false);
  else if(target.type==='number')numberEdit(host,target,false);
 };
 host.onchange=({target})=>{
  if(target.id==='dungeon-world-rarity')return editWorldRarity(host,target,true);
  const key=target.dataset.dungeonField;
  if(key==='runs'){
   if(runsDraft===null)target.value=state.runs;
   return;
  }
  if(key==='keyTier'||key==='zeroEarrings'){
   state[key]=key==='keyTier'?Number(target.value):target.checked;
   save();
   document.getElementById('dungeon-save').textContent=storageText();
   renderCosts();
   return;
  }
  if(!key&&!target.dataset.dungeonGear)return;
  if(target.type==='number')numberEdit(host,target,true);
  else commit(host,()=>setMemberField(target));
 };
}
