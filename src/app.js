import {startUsageReporting} from './usage-statistics.js';
import {pageHeading} from './page-heading.js';
import {configuredCombatDropBonus} from './combat-expectation.js';
import {mobileNavMarkup,mountSidebar,sidebarCollapseButton,sidebarMarkup} from './sidebar.js';
import {pages,sectionForPath} from './routes.js';
import {renderDungeon,leaveDungeon,syncDungeonProfitVisibility} from './dungeon-controls.js';
import {combatOutfitEffectsNote} from './work-config-effects.js';
import {characterGearRow,characterGroup,characterOutfitBlock,characterLoadout,characterSkills} from './character-build.js';
import * as game from './upstream.js';
import {bindSimulationHours} from './simulation-hours-control.js';
import {bindResultSettings,closeResultSettings,pageValuation,resultSettings} from './page-prices.js';
import {timingDetails} from './activity-timing.js';
import {potionEffectNote} from './potion-effects.js';
import {characterBonusField,compactRarity,updateCharacterBonusNote} from './character-bonus-fields.js';
import {mountAppreciation} from './appreciation-controls.js';
import {mountWorkUpgrade,openWorkUpgrade,workUpgradeCell} from './work-upgrade.js';
import {mountUsageDashboard} from './usage-dashboard.js';
import {bonusPercent,compactNumber,formatCardNumber,formatDropQuantity,formatPercent,formatOneDecimal,formatUnitPrice} from './number-format.js';
import {mountScrollLayout,rememberScrollLayout} from './scroll-layout.js';
import {startAutomaticPriceImport} from './price-auto-import.js';
import {mountItemPrices} from './item-price-controls.js';
import {getSnapshot,subscribe} from './price-service.js';
import {valueCombatRewards} from './item-prices.js';
import {renderMastery} from './mastery-controls.js';
import {setMasteryCombatSource,setMasteryGatheringSource,setMasteryCraftingSource,invalidateMasteryOptimizer,leaveMasteryOptimizer} from './mastery-optimizer-controls.js';
import {renderGathering,getGatheringConfig} from './gathering-controls.js';
import {renderCrafting,getCraftingConfig} from './crafting-controls.js';
import {renderBossFeed} from './boss-feed-controls.js';
import {selectedEnemies} from './enemy-selection.js';
import {renderDebug} from './debug-controls.js';
import {renderEnhancement} from './enhancement-controls.js';
import {simulationHotMarkup,rewardAmount} from './combat-hot.js';
import {randomSimulationSeed} from './simulation-seed.js';
import {renderForecast,updateForecast} from './forecast-controls.js';
import {importCharacter,importWarningText} from './character-import.js';
import {registerCharacterUpdates,setCharacterImportPage,characterBuildPanel,probeCharacter,requestCharacter,characterStorageFailureText,renderCharacterImportStatus,refreshCharacterSnapshotTime,mountScriptDialog,scriptConnectionButton} from './import-controls.js';
import {combatPotions,combatRooms,combatMasteries} from './combat-options.js';
import {manualControls} from './manual-controls.js';
import {dictionary,translatedName} from './i18n.js';
import {gearEnhancementLimit,gearRelicLimit,equippedItemId,gearDetails,slots,skills,foods,defaults,normalize,calculate,preset,chooseLanguage,gearForStyle,selectStyle,sortEnemies} from './model.js';
const $=s=>document.querySelector(s),storageKey='dvi-simulator-v1';
const gameInviteUrl='https://deepveinidle.com/?ref=Alice';
let saved;try{saved=JSON.parse(localStorage.getItem(storageKey)||'null');}catch{}
let language=chooseLanguage(saved?.language,navigator.languages||[navigator.language]),state=normalize(saved?.state||preset('ranged')),query='',sort='level',sortDirection='desc',activeSection=sectionForPath(location.pathname);
state=selectStyle(state,state.style);
setMasteryCombatSource(()=>state);
setMasteryGatheringSource(getGatheringConfig);
setMasteryCraftingSource(getCraftingConfig);
let importBusy=false,importStatus=null;
const copy={zh:{title:"Alice's 实验室",browserTitle:"Alice's 实验室 · Deep Vein Idle",sub:'配好装备，看看每一场战斗。',beta:'1.22.5',config:'角色配置',melee:'近战',ranged:'远程',magic:'魔法',defence:'防御',hitpoints:"生命值",levels:'技能',equipment:'装备',weapon:'武器',shield:'副手',helmet:'头部',body:'胸部',legs:"护腿",ring:'戒指',amulet:'护符',earring:'耳环',mount:'坐骑',moveSpeed:'移动速度',empty:"无",unarmed:'空手',rarity:['普通','罕见','稀有','史诗','传说'],food:'食物',fed:'饱食',fedEffect:'伤害 +25%',rooted:'扎根',rootedEffect:'受到伤害 -20%',potions:'药水',off:'未启用',home:'家园',masteries:'精通',depot:'模拟仓库',accuracy:"命中",maxhit:'最大伤害',minhit:'最小伤害',hp:"生命上限",mastery:'精通等级',house:'家园设施等级（已放置）',reset:'清空配置',resetConfirm:'重置技能、装备与增益？',evasion:'闪避',dropBonus:'掉落加成',speed:'攻击间隔',second:'秒',targets:'普通战斗',search:'搜索怪物名称（中 / 英）',level:'等级',enemy:'敌人',rounding:'手动及导入配置模拟未保留实际库存、队列、技能等级内的经验进度、家园升级进度、增益到期时间及账号随机种子等。',saved:'配置自动保存在此浏览器',emptyResults:'没有匹配的敌人',warnings:'配装提示',levelIssue:'等级不足，仍计入：需要',styleIssue:'流派不匹配，未计入战斗',twoHanded:'大剑占用双手，副手未计入',missing:'该稀有度不存在，本件未计入',acc:'命中',str:'力量',def:'防御',},en:{title:'Alice’s Lab',browserTitle:"Alice's Lab for Deep Vein Idle",sub:'Build your loadout. Know every matchup.',beta:'1.22.5',config:'Character build',melee:'Melee',ranged:'Ranged',magic:'Magic',defence:'Defence',hitpoints:'Hitpoints',levels:'Skills',equipment:'Equipment',weapon:'Weapon',shield:'Off-hand',helmet:'Head',body:'Body',legs:'Legs',ring:'Ring',amulet:'Amulet',earring:'Earring',mount:'Mount',moveSpeed:'Movement speed',empty:'None',unarmed:'Unarmed',rarity:['Normal','Uncommon','Rare','Epic','Legendary'],food:'Food',fed:'Fed',fedEffect:'Damage +25%',rooted:'Rooted',rootedEffect:'Damage taken -20%',potions:'Potions',off:'Inactive',home:'Home',masteries:'Masteries',depot:'Simulated depot',accuracy:'Accuracy',maxhit:'Max hit',minhit:'Min hit',hp:'Max HP',mastery:'Mastery ranks',house:'Placed home station levels',reset:'Reset build',resetConfirm:'Reset all skills, equipment and buffs?',evasion:'Evasion',dropBonus:'Drop bonus',speed:'Attack interval',second:'s',targets:'Normal combat',search:'Search enemies in English or Chinese',level:'Level',enemy:'Enemy',rounding:'Manual and imported build simulations do not preserve actual inventory, queued tasks, progress within skill levels, home upgrade progress, buff expiry times, or account random seeds.',saved:'Build saved automatically in this browser',emptyResults:'No matching enemies',warnings:'Loadout notes',levelIssue:'Level too low; included: requires',styleIssue:'Wrong combat style; excluded from combat',twoHanded:'Greatsword uses both hands; off-hand excluded',missing:'This rarity is unavailable; item excluded',acc:'Accuracy',str:'Strength',def:'Defence',}};
Object.assign(copy.zh,{projectAuthor:'项目作者：',copyright:'Deep Vein Idle 的名称、标识、相关设计、游戏代码，以及美术素材、截图、角色、世界设定和其他可识别的游戏资源，其知识产权归原游戏作者或相应权利人所有，保留所有权利。其他商标归各自权利人所有。',projectNotice:'本项目为玩家制作的非官方模拟工具，仅用于信息展示与交流，不代表原游戏官方立场或认可，也不声称已获得官方授权。工具的内容与运行由本项目作者独立维护。'});
Object.assign(copy.en,{projectAuthor:'Project author: ',copyright:'The Deep Vein Idle name, logos, associated designs, game code, artwork, screenshots, characters, world settings and other recognizable game resources are the intellectual property of the original game creator or their respective rights holders. All rights reserved. All other trademarks belong to their respective owners.',projectNotice:'This is an unofficial, player-created tool for information and community discussion. It does not represent the game’s official views or endorsement, and makes no claim of official authorization. The project author independently maintains the content and operation of this tool.'});
Object.assign(copy.zh,{health:'生命',damage:'我方最大伤害',chance:'我方命中率',enemyDamage:'敌方最大伤害',enemyChance:'敌方命中率'});
Object.assign(copy.en,{health:'Health',damage:'Player max hit',chance:'Player hit chance',enemyDamage:'Enemy max hit',enemyChance:'Enemy hit chance'});
copy.zh.sections='主要板块';
copy.en.sections='Main sections';
const t=k=>copy[language][k]??k;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dict=dictionary;
const name=s=>translatedName(s,language);
const options=(arr,value)=>arr.map(([v,label])=>`<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(label)}</option>`).join('');
const number=(path,label,value,max,min=0,step=1)=>`<label class="number-field"><span>${esc(label)}</span><input type="number" data-path="${path}" value="${value}" min="${min}" max="${max}" step="${step}" aria-label="${esc(label)}"></label>`;
let saveOK=true;
function save(){try{localStorage.setItem(storageKey,JSON.stringify({language,state}));saveOK=true;}catch{saveOK=false;}invalidateMasteryOptimizer();}
function gearSummary(slot,g){
 if(!g)return '—';
 const percent=value=>bonusPercent(value,language);
 if(slot==='earring'&&state.gear.earring.id===game.earringIds.scholar){
  const bonus=game.worldEarringBonus({earring:equippedItemId(state.gear.earring)},'scholar');
  return (language==='zh'?'额外热门加成':'Extra hot bonus')+' '+percent(bonus);
 }
 const attributes=slot==='mount'?[[g.bonus,t('moveSpeed'),percent]]:[
  [g.accuracy,t('acc')],[g.strength,t('str')],[g.defence,t('def')],
  [g.speed,language==='zh'?'基础攻击间隔':'Base attack interval',value=>`${Number((value*game.tickMs/1000).toFixed(2))} ${t('second')}`],
  [g.luck,language==='zh'?'幸运加成':'Luck bonus',percent]
 ];
 return attributes.filter(([value])=>Number.isFinite(value)&&value!==0).map(([value,label,format])=>`${label} ${format?format(value):value}`).join(' · ')||'—';
}
function equipRow(slot){
 const value=state.gear[slot],{id}=value,empty=t(slot==='weapon'?'unarmed':'empty');
 const choices=gearForStyle(slot,state.style).sort((a,b)=>a.levelReq-b.levelReq)
  .map(x=>[x.itemId,`${name(game.item(x.itemId).name)}${slot==='mount'?'':` · ${x.levelReq}`}`]);
 if(slot!=='weapon'||state.style==='melee')choices.unshift([0,empty]);
 return characterGearRow({language,attribute:'data-path',slot,label:t(slot),value,choices,
  selectionTitle:id?name(game.item(id).name):empty,maxPlus:gearEnhancementLimit(id),
  canEnhance:game.canEnhance(id),hasRarity:game.itemSupportsRarity(id),relicLimit:gearRelicLimit(id),
  note:gearSummary(slot,id?gearDetails(slot,equippedItemId(value)):null)});
}
const enemyColumns=[['enemy','level'],['xpHour','xp'],['totalIncomeHour','totalIncome'],['profitHour','profit'],['movingShare','movingRatio'],['killsHour','kills'],['coinsHour','coins'],['normalHour','normalValue'],['rareHour','rareValue'],['extraHour','extraValue'],['foodHour','consumableCost'],['actions']];
const simulationSortKeys=new Set(['homeBank','kills','xp','coins','normal','rare','normalValue','rareValue','extraValue','totalIncome','profit','consumableCost']);
function visibleEnemyColumns(){return enemyColumns;}
function enemyHeaders(){return visibleEnemyColumns().map(([label,key])=>`<th ${key?`data-column="${key}" aria-sort="${key===sort?(sortDirection==='asc'?'ascending':'descending'):'none'}"`:''}>${key?`<button class="sort-header" data-sort="${key}">${t(label)} <span class="sort-arrow" aria-hidden="true">${key===sort?(sortDirection==='asc'?'↑':'↓'):'↕'}</span></button>`:t(label)}</th>`).join('');}
function showSection(section){
 if(section!==activeSection){
  closeResultSettings();
  document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
 }
 rememberScrollLayout();
 const wasCombat=activeSection==='combat';
 if(activeSection==='dungeon'&&section!=='dungeon')leaveDungeon();
 activeSection=section;
 if(wasCombat&&section!=='combat')stopSimulation();
 if(section==='mastery')renderMastery(language);else leaveMasteryOptimizer();
 renderGathering(language,{isActive:section==='gather'});
 renderCrafting(language,{isActive:section==='craft'});
 for(const id of pages)document.getElementById(`${id}-section`).hidden=id!==section;
 if(section==='combat')scheduleSimulation();
 if(section==='dungeon'){
  if($('#dungeon-content').firstElementChild)syncDungeonProfitVisibility();
  else renderDungeon(language);
 }
 if(section==='admin')mountUsageDashboard($('#admin-section'),language);
 if(section==='boss-feed')renderBossFeed(language);
 setCharacterImportPage(section);
 document.querySelectorAll('[data-section]').forEach(link=>{
  const selected=link.dataset.section===activeSection;
  if(selected)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 });
}
window.addEventListener('popstate',()=>{
 const section=sectionForPath(location.pathname);
 if(section)showSection(section);
 else location.reload();
});
function combatCharacterPanel(controls){
 const section=characterGroup;
 const level=(skill)=>number(`levels.${skill}`,t(skill),state.levels[skill],game.maxLevel,1);
 const styleOptions=['melee','ranged','magic'].map((skill,i)=>({
  button:`<button type="button" data-preset="${skill}" aria-pressed="${state.style===skill}" class="${state.style===skill?'selected':''}"><span aria-hidden="true">${['⚔','➶','✧'][i]}</span>${t(skill)}</button>`,
  field:level(skill)
 }));
 const skills=characterSkills(language==='zh'?'战斗风格与等级':'Combat styles and levels',[
  ...styleOptions,...['defence','hitpoints'].map(skill=>({button:`<button type="button" disabled>${t(skill)}</button>`,field:level(skill)}))
 ]);
 const equipment=section('equipment-settings',t('equipment'),`
  <div class="character-equipment">${slots.map(equipRow).join('')}</div>${characterOutfitBlock()}`);
 const food=section('food-settings',t('food'),`
  <div class="character-field-grid character-food-fields">
   <div class="character-food-selection">
    <div class="character-food-choice">
     <label for="combat-food">${t('food')}</label>
     <select id="combat-food" title="${esc(name(game.item(state.food.id).name))}" data-path="food.id" aria-describedby="combat-food-healing">${options(foods.map(x=>[x.id,name(x.name)]),state.food.id)}</select>
     <span class="compact-food-select">
      <select data-path="food.tier" aria-label="${language==='zh'?'食物稀有度':'Food rarity'}" aria-describedby="combat-food-healing">${options(t('rarity').map((rarity,tier)=>[tier,rarity]),state.food.tier)}</select>
      ${compactRarity(state.food.tier,language)}
     </span>
    </div>
    <p class="micro" id="combat-food-healing"></p>
   </div>
   ${controls.food}
   ${['fed','rooted'].map(key=>`<div class="character-food-buff">
    <label class="check"><span>${t(key)}</span><input type="checkbox" data-path="${key}" aria-describedby="combat-food-${key}-note" ${state[key]?'checked':''}></label>
    <p class="micro" id="combat-food-${key}-note">${t(key+'Effect')}</p>
   </div>`).join('')}
  </div>`);
 const potions=section('potion-settings',t('potions'),`<div class="character-field-grid character-potions">${combatPotions.map(({kind,itemId})=>`
  <div><label class="potion"><span>${esc(name(game.item(itemId).name))}</span><select data-path="brews.${kind}">${options([[-1,t('off')],...t('rarity').map((value,i)=>[i,value])],state.brews[kind])}</select></label>
  <p class="micro">${esc(potionEffectNote(kind,state.brews[kind],language))}</p></div>`).join('')}</div>`);
 const masteries=section('mastery-settings',t('masteries'),`
  <div class="character-field-grid">${combatMasteries.map(m=>
   characterBonusField('combat',`masteries.${m.id}`,name(m.name),state.masteries[m.id],language)).join('')}</div>`);
 const home=section('home-settings',t('home'),`
  <div class="character-field-grid">${combatRooms.map(r=>
   characterBonusField('combat',`house.${r.id}`,name(r.name),state.house[r.id],language)).join('')}</div>`);
 return characterBuildPanel(language,{page:'combat',importId:'import-character',statusId:'import-status',content:`
  ${characterLoadout(skills,equipment,food+potions+masteries+home+controls.other)}
  <p class="save-note" id="save-note"${saveOK?'':' data-import-problem'}>${saveOK?'● '+t('saved'):characterStorageFailureText(language)}</p>`});
}
let unmountScrollLayout,unmountSidebar;
function render(){
 unmountScrollLayout?.();
 const sidebarOpen=$('#sidebar-drawer')?.open;
 unmountSidebar?.();
 const controls=manualControls(state,{language,number,options,esc,name});
 const openDetails=new Map([...document.querySelectorAll('details[id]')].map(el=>[el.id,el.open]));
 document.documentElement.lang=language==='zh'?'zh-CN':'en';document.title=t('browserTitle');
 $('#app').innerHTML=`
 ${sidebarCollapseButton(language)}
 ${sidebarMarkup({language,activeSection,gameInviteUrl,translate:t,scriptButton:scriptConnectionButton(language)})}
 <div class="app-workspace">
  ${mobileNavMarkup({language,brandName:t('title'),scriptButton:scriptConnectionButton(language,true)})}
 <main id="combat-section" class="page-stack" aria-labelledby="combat-page-title" ${activeSection!=='combat'?'hidden':''}><div class="results">${pageHeading('combat',language,'<span id="style-badge" class="style-badge"></span>')}<div id="stats" class="stats"></div><div id="issues" aria-live="polite"></div>${combatCharacterPanel(controls)}<section class="panel enemies"><div class="enemies-heading simulation-heading result-panel-heading"><div><h2>${t('targets')}</h2></div><p id="simulation-status" class="simulation-progress" aria-live="polite"></p>${resultSettings('combat',language,controls.simulation,'rerun-combat')}</div><div class="toolbar target-toolbar">${controls.enemies}<div class="search-wrap"><img class="search-icon" src="/src/assets/search.svg" alt="" width="14" height="14"><input id="search" type="search" placeholder="${t('search')}" aria-label="${t('search')}" value="${esc(query)}"></div></div><div class="table-scroll"><table><thead><tr>${enemyHeaders()}</tr></thead><tbody id="rows"></tbody></table></div><p id="combat-method-note" class="table-note">${t('rounding')} <strong class="simulation-caveat">${language==='zh'?'结果可能与游戏内的预测值和实际情况不同。':'Results may differ from in-game predictions and actual gameplay.'}</strong><br>${t('combatMethodNote')}</p></section></div></main><section id="gather-section" aria-labelledby="gather-page-title" ${activeSection!=='gather'?'hidden':''}><div id="gather-content" class="page-stack"></div></section><section id="craft-section" aria-labelledby="craft-page-title" ${activeSection!=='craft'?'hidden':''}><div id="craft-content" class="page-stack"></div></section><section id="boss-feed-section" aria-labelledby="boss-feed-page-title" ${activeSection!=='boss-feed'?'hidden':''}><div id="boss-feed-content" class="page-stack"></div></section><section id="enhance-section" aria-labelledby="enhance-page-title" ${activeSection!=='enhance'?'hidden':''}><div id="enhance-content" class="page-stack"></div></section><section id="mastery-section" aria-labelledby="mastery-page-title" ${activeSection!=='mastery'?'hidden':''}><div id="mastery-content" class="page-stack"></div></section><section id="forecast-section" class="forecast-section" aria-labelledby="forecast-page-title" ${activeSection!=='forecast'?'hidden':''}><div id="forecast-content"></div></section><section id="debug-section" class="forecast-section" aria-labelledby="debug-page-title" ${activeSection!=='debug'?'hidden':''}><div id="debug-content"></div></section><section id="dungeon-section" aria-labelledby="dungeon-page-title" ${activeSection!=='dungeon'?'hidden':''}><div id="dungeon-content" class="page-stack"></div></section><section id="admin-section" class="forecast-section usage-dashboard" aria-labelledby="admin-page-title" ${activeSection!=='admin'?'hidden':''}></section><footer class="project-footer"><div class="footer-contact"><span>${t('projectAuthor')}<strong>Alice</strong></span><a href="${gameInviteUrl}" target="_blank" rel="noopener noreferrer">Deep Vein Idle ↗</a></div><p>${t('copyright')}</p><p>${t('projectNotice')}</p></footer></div>`;
 unmountSidebar=mountSidebar({open:sidebarOpen});
 document.querySelectorAll('.brand-home, [data-section]').forEach(link=>link.onclick=event=>{
  if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  if(location.pathname!==link.getAttribute('href'))history.pushState(null,'',link.getAttribute('href'));
  showSection(link.dataset.section??'combat');
 });
 for(const [id,open]of openDetails){const el=document.getElementById(id);if(el)el.open=open;}
 document.querySelectorAll('[data-path^="levels."]').forEach(el=>{const k=el.dataset.path.split('.')[1];el.closest('label').classList.toggle('active-skill',k===state.style);});
 $('#language').onchange=e=>{
  const restoreFocus=e.target===document.activeElement;
  language=e.target.value;save();render();
  if(restoreFocus)$('#language').focus();
 };
 $('#reset').onclick=()=>{
  if(!confirm(t('resetConfirm')))return;
  combatUpdater.reset();
  const {enemySelection,simulationHours,hotSetting}=state.manual;
  state=selectStyle(defaults(),'melee');
  Object.assign(state.manual,{enemySelection,simulationHours,hotSetting});
  save();render();
 };
 document.querySelectorAll('[data-preset]').forEach(el=>el.onclick=()=>{const style=el.dataset.preset;if(state.style!==style)combatUpdater.invalidate();state=selectStyle(state,style);save();render();});
 bindSimulationHours($('[data-path="manual.simulationHours"]'),hours=>{
  if(state.manual.simulationHours===hours)return;
  state.manual.simulationHours=hours;save();renderResults();
 });
 document.querySelectorAll('[data-path]:not([data-simulation-hours])').forEach(el=>{
  const keys=el.dataset.path.split('.'),field=keys.at(-1),relicField=keys[0]==='gear'&&field==='relics';
  const validThreshold=()=>el.dataset.path!=='eatAt'||el.checkValidity();
  const bonusField=el.closest('.character-bonus-field');
  const bonusPath=el.dataset.path==='meals'?'perks.meals':el.dataset.path.replace(/^manual\./,'');
  const update=()=>{
   const owner=keys.slice(0,-1).reduce((value,key)=>value[key],state);
   if(el.type==='checkbox')owner[field]=el.checked;
   else if(['manual.hotSetting','manual.enemySelection'].includes(el.dataset.path))owner[field]=el.value;
   else owner[field]=relicField?Math.max(1,Number(el.value)):Number(el.value);
   if(keys[0]==='gear'&&field==='id'){
    if(gearRelicLimit(owner.id))owner.relics=1;
    else delete owner.relics;
   }
   state=normalize(state);
   if(bonusField)updateCharacterBonusNote(el,'combat',bonusPath,keys.reduce((value,key)=>value[key],state),language);
   save();
  };
  if(el.type==='number'){
   el.oninput=()=>{
    if(el.value===''||!Number.isFinite(el.valueAsNumber)||!validThreshold())return;
    update();renderResults();
    if(keys[0]==='gear'){
     const slot=keys[1],gear=gearDetails(slot,equippedItemId(state.gear[slot]));
     el.closest('.gear-row').querySelector('small.gear-stats').textContent=gearSummary(slot,gear);
    }
   };
   el.onblur=()=>{
    if((!relicField||el.value!=='')&&validThreshold())update();
    const value=keys.reduce((owner,key)=>owner[key],state);
    el.value=value;
    renderResults();
   };
  }else el.onchange=()=>{update();render();document.querySelector(`[data-path="${el.dataset.path}"]`)?.focus();};
 });
 renderDebug(language,{refresh:render});
 $('#import-character').onclick=()=>runCharacterImport();updateImportStatus();
 $('#search').oninput=e=>{query=e.target.value;renderResults();};
 $('#rows').onclick=openCombatUpgrade;
 $('#rerun-combat').onclick=()=>{scheduleSimulation(true);renderResults();};
 $('thead').onclick=e=>{const button=e.target.closest('[data-sort]');if(!button)return;const key=button.dataset.sort;sortDirection=key===sort&&sortDirection==='asc'?'desc':'asc';sort=key;renderResults();};
 renderGathering(language,{isActive:activeSection==='gather'});
 renderCrafting(language,{isActive:activeSection==='craft'});
 renderEnhancement(language);
 bindResultSettings('combat',()=>{
  const {simulationHours,hotSetting}=defaults().manual;
  Object.assign(state.manual,{simulationHours,hotSetting});
  save();render();
 },renderResults);
 mountItemPrices(language);
 mountScriptDialog(language);
 mountAppreciation(language);
 mountWorkUpgrade();
 renderMastery(language);
 renderForecast(language,esc);
 if(activeSection==='dungeon')renderDungeon(language);
 if(activeSection==='admin')mountUsageDashboard($('#admin-section'),language);
 renderResults();
 if(activeSection==='boss-feed')renderBossFeed(language);
 setCharacterImportPage(activeSection);
 unmountScrollLayout=mountScrollLayout();
 for(const [id,open]of openDetails){const el=document.getElementById(id);if(el)el.open=open;}
}
function renderResults(){const openLevels=new Set([...document.querySelectorAll('#rows details.level-detail[open]')].map(el=>el.closest('tr').dataset.enemy));$('thead tr').innerHTML=enemyHeaders();scheduleSimulation();const r=calculate(state),stats=r.stats;
 $('#equipment-settings .character-outfit-effect').textContent=combatOutfitEffectsNote(r.player.equipment,language);
 const {heals,healing}=r.food;
 $('#combat-food-healing').textContent=language==='zh'
  ?`基础恢复 ${heals} 点生命值 · 实际恢复 ${healing} 点生命值`
  :`Base healing ${heals} HP · Actual healing ${healing} HP`;
 const card=(value,digits)=>formatCardNumber(value,language,digits);
 const dropBonus=configuredCombatDropBonus(r.player,r.state.manual.worldRarity);
 const cards=[['maxhit',card(stats.hit,0)],['minhit',card(stats.minHit,0)],['accuracy',card(stats.accuracy,0)],['evasion',card(stats.evasion,0)],
  ['hp',card(stats.hp,0)],['str',card(stats.strength,0)],['speed',`${card(stats.seconds)} <small>${t('second')}</small>`],
  ['dropBonus',formatPercent(dropBonus,language,{signed:true})],
  ['moveSpeed',formatPercent(stats.moveSpeed,language)]];
 $('#style-badge').textContent=t(stats.style);
 $('#stats').innerHTML=cards.map(([k,v])=>`<div class="stat ${k==='maxhit'?'primary':''}"><span>${t(k)}</span><strong>${v}</strong></div>`).join('');
 $('#issues').innerHTML=r.issues.length?`<div class="issue-box"><strong>${t('warnings')}</strong>${r.issues.map(i=>`<p>${t(i.slot)}: ${i.kind==='level'?`${t('levelIssue')} ${t(i.skill)} ${i.level}`:t(i.kind==='style'?'styleIssue':i.kind==='twoHanded'?'twoHanded':'missing')}</p>`).join('')}</div>`:'';
 const q=query.trim().toLocaleLowerCase();let rows=r.rows.filter(m=>(!q||`${m.name} ${dict[m.name]||''}`.toLocaleLowerCase().includes(q)));
 rows=sortEnemies(rows,sort,sortDirection,m=>sort==='movingRatio'?(hourly.get(m.key)?.elapsedTicks?hourly.get(m.key).extraTicks/hourly.get(m.key).elapsedTicks:null):simulationSortKeys.has(sort)?valuedResult(hourly.get(m.key))?.[sort]:m[sort]);
 $('#rows').innerHTML=rows.length?rows.map(m=>`<tr data-enemy="${esc(m.key)}"><td class="column-highlight">${levelCell(m,openLevels.has(m.key))}</td>${combatResultCells(m)}</tr>`).join(''):`<tr><td colspan="${visibleEnemyColumns().length}" class="empty-results">${t('emptyResults')}</td></tr>`;
}

Object.assign(copy.zh,{combatMethodNote:'击杀次数、攻击次数、额外耗时、经验及食物消耗来自<strong class="simulation-caveat">原始模拟</strong>；金币和各类掉落为基于本次模拟机会的<strong class="simulation-caveat">数学期望</strong>；食物成本按模拟消耗、药剂成本按所选时长计算，收入与利润结合物品价格推算。',movingShare:'额外耗时',killsHour:'击杀次数/天',xpHour:'经验/天',coinsHour:'金币/天',normalHour:'普通掉落/天',rareHour:'稀有掉落/天',extraHour:'额外掉落/天',totalIncomeHour:'收入/天',profitHour:'利润/天',foodHour:'消耗品/天',simulating:'正在逐刻模拟',simulationError:'战斗模拟失败，请刷新重试',deathTrials:'死亡试验',actions:'操作'});
Object.assign(copy.en,{combatMethodNote:'Kills, attack attempts, extra time, XP and food consumption come from the <strong class="simulation-caveat">original simulation</strong>; coins and all drops are <strong class="simulation-caveat">mathematical expectations</strong> based on the opportunities in this run. Food cost uses simulated consumption; potion cost uses the selected duration. Income and profit are derived using item prices.',movingShare:'Extra time',killsHour:'Kills/day',xpHour:'XP/day',coinsHour:'Coins/day',normalHour:'Normal drops/day',rareHour:'Rare drops/day',extraHour:'Extra drops/day',totalIncomeHour:'Income/day',profitHour:'Profit/day',foodHour:'Consumables/day',simulating:'Simulating combat ticks',simulationError:'Combat simulation failed; refresh to retry',deathTrials:'Trials ending in death',actions:'Actions'});
let simulationSignature='',simulationWorker=null,simulationTimer=null,simulationError=false,hourly=new Map(),simulationNow=null,simulationSeed=null;
function stopSimulation(){
 clearTimeout(simulationTimer);
 simulationTimer=null;
 simulationWorker?.terminate();
 simulationWorker=null;
}
function scheduleSimulation(force=false){
 const signature=JSON.stringify({...state,upgradeXp:undefined,manual:{...state.manual,vendorValues:undefined,valuationMode:undefined}});
 if(force||signature!==simulationSignature){
  stopSimulation();
  simulationSignature=signature;hourly=new Map();simulationError=false;simulationNow=null;simulationSeed=null;
 }
 if(activeSection!=='combat')return;
 simulationNow??=Date.now();
 const monsters=selectedEnemies(state.manual.enemySelection).monsters;
 if(simulationTimer===null&&simulationWorker===null&&!simulationError&&hourly.size<monsters.length){
  simulationTimer=setTimeout(()=>{
   simulationTimer=null;
   try{
    simulationSeed??=randomSimulationSeed();
    const simulationState=JSON.parse(signature);
    const worker=new Worker(new URL('./simulation-worker.js',import.meta.url),{type:'module'});
    simulationWorker=worker;
    worker.onmessage=({data})=>{
     if(worker!==simulationWorker)return;
     if(data.error)simulationError=data.error;
     if(data.result)hourly.set(data.result.key,data.result);
     if(data.done||data.error)stopSimulation();
     renderResults();
    };
    worker.onerror=()=>{
     if(worker!==simulationWorker)return;
     simulationError=true;stopSimulation();renderResults();
    };
    worker.postMessage({state:simulationState,enemySelection:simulationState.manual.enemySelection,now:simulationNow,seed:simulationSeed,completedEnemies:[...hourly.keys()]});
   }catch(error){simulationError=String(error?.message??error);stopSimulation();renderResults();}
  },180);
 }
 const hotPanel=$('#combat-hot-schedule');
 if(hotPanel){try{hotPanel.innerHTML=state.manual.hotSetting==='current'?simulationHotMarkup(simulationNow,state.manual.simulationHours,language,esc,'combat',undefined,state.gear.earring):state.manual.hotSetting==='game'?'<p class="micro">'+(language==='zh'?'沿用游戏内置预测的热门加成规则。':'Uses the hot bonus rules of the in-game predictor.')+'</p>':'';}catch(error){hotPanel.textContent=(language==='zh'?'预测失败：':'Forecast failed: ')+(error.message==='invalidTime'?(language==='zh'?'设备时间无效或早于游戏时间纪元。':'Invalid device time or time before the game epoch.'):String(error.message||error));}}
 const status=$('#simulation-status');
 if(status){
  status.hidden=!simulationError&&hourly.size===monsters.length;
  status.textContent=status.hidden?'':simulationError?t('simulationError')+' · '+simulationError:t('simulating')+' · '+hourly.size+'/'+monsters.length+' · '+state.manual.simulationHours+'h · '+(language==='zh'?'自动选择仓库 · 食物充足':'Automatic depot · plentiful food')+' · '+(state.manual.hotSetting==='current'?(language==='zh'?'按当前时间':'Current-time hot bonuses'):state.manual.hotSetting==='game'?(language==='zh'?'沿用游戏设置':'Game hot settings'):(language==='zh'?'不计入热门':'Hot bonuses excluded'));
 }

}
const formatDailyDropQuantity=n=>formatDropQuantity(rewardAmount(n,'day',state.manual.simulationHours),language);
const formatRate=(n,metric='count')=>{if(n===null)return language==='zh'?'未完整定价':'Incomplete pricing';const value=rewardAmount(n,'day',state.manual.simulationHours);if(['xp','coins'].includes(metric)){const compact=compactNumber(value);if(compact!==null)return compact;}const digits=['xp','coins','attempts'].includes(metric)?0:1;return value.toLocaleString(language==='zh'?'zh-CN':'en',{minimumFractionDigits:digits,maximumFractionDigits:digits});};
function lootDetails(items,drop=false){return Object.entries(items).sort((a,b)=>b[1]-a[1]).map(([id,qty])=>{const tier=game.itemTier(Number(id)),base=game.item(game.baseItemId(Number(id)));const p=pageValuation('combat',getSnapshot())(id,drop?'drops':'consumables');const note=game.isPet(Number(id))?'':' '+(p.fallback?'<span title="'+(language==='zh'?'部分物品缺价，按 0 估值':'Some items are missing prices and valued at zero')+'">⚠</span> ':'')+formatUnitPrice(p.price,language);return '<div class="loot-line"><span>'+esc(name(base.name))+(tier?' · '+t('rarity')[tier]:'')+note+'</span><span>'+(drop?formatDailyDropQuantity(qty):formatRate(qty))+'</span></div>';}).join('');}

function depotCell(monster){
 const result=hourly.get(monster.key);
 if(!result)return simulationError?'!':'…';
 if(result.homeBank===null)return '—';
 if(game.world.siteById.get(result.homeBank)?.look==='depths-chest')return language==='zh'?'地牢储物箱':'Dungeon storage chest';
 return (language==='zh'?'仓库 ':'Depot ')+result.homeBank;
}
function levelCell(monster,open=false){
 const fields=[['health',monster.hp],['damage',monster.max],['chance',(monster.chance*100).toFixed(2)+'%'],['enemyDamage',monster.enemyMax??'—'],['enemyChance',monster.enemyChance===null?'—':(monster.enemyChance*100).toFixed(2)+'%']];
 return `<details id="enemy-level-${esc(monster.key)}" class="reward-detail level-detail"${open?' open':''}><summary><span class="enemy-name"><span><strong>${esc(name(monster.name))}</strong><small>${esc(t('level'))} ${monster.level}</small></span></span></summary><div>${fields.map(([label,value])=>`<div class="loot-line"><span>${esc(t(label))}</span><span>${esc(value)}</span></div>`).join('')}</div></details>`;
}
function valuedResult(result){try{const snapshot=getSnapshot(),price=pageValuation('combat',snapshot);return valueCombatRewards(result,snapshot,{rewards:id=>price(id,'drops'),consumables:id=>price(id,'consumables')});}catch(error){return result?{...result,normalValue:null,rareValue:null,extraValue:null,totalIncome:null,profit:null,foodCost:null,potionCost:null,consumableCost:null,valuationError:error.message}:result;}}
function priceWarning(missing){return missing?.length?'<span title="'+(language==='zh'?'部分物品缺价，按 0 估值':'Some items are missing prices and valued at zero')+'" aria-label="'+(language==='zh'?'缺价':'Unset price')+'">⚠</span> ':'';}
function canCalculateCombatUpgrade(result){
 return !!result&&!result.deaths&&!result.endedEarly&&result.elapsedTicks===result.durationTicks&&!result.valuationError;
}
function combatResultCells(monster){
 const result=valuedResult(hourly.get(monster.key));
 return hourlyCells(monster,result)+workUpgradeCell(monster.key,(zh,en)=>language==='zh'?zh:en,canCalculateCombatUpgrade(result));
}
function openCombatUpgrade(event){
 const button=event.target.closest('[data-work-upgrade]:enabled');
 if(!button)return;
 const key=button.dataset.workUpgrade;
 const result=valuedResult(hourly.get(key));
 if(!canCalculateCombatUpgrade(result))return;
 const materials={...result.foodItems};
 for(const [id,quantity] of Object.entries(result.potionItems))materials[id]=(materials[id]??0)+quantity;
 openWorkUpgrade(button,{
  page:'combat',language,name:button.closest('tr').querySelector('.enemy-name strong').textContent,
  skillOptions:skills.map(skill=>({label:t(skill),level:state.levels[skill],xp:state.upgradeXp[skill],gain:result.bySkill[skill]??0})),
  selectedSkill:skills.indexOf(state.style),
  result:{completed:result.kills,elapsedTicks:result.durationTicks,cost:result.consumableCost,profit:result.profit},
  materials,missingPrices:result.profitMissingPrices.length>0,
  itemLabel:id=>`${name(game.item(game.baseItemId(id)).name)} · ${t('rarity')[game.itemTier(id)]}`,
 });
}
function hourlyCells(monster,r=valuedResult(hourly.get(monster.key))){
 if(!r){
  const placeholder=simulationError?'!':'…';
  return visibleEnemyColumns().slice(1,-1).map(([,key])=>{
   const highlighted=['xp','totalIncome','profit'].includes(key)?' column-highlight':'';
   const body=key==='movingRatio'
    ?'<details class="reward-detail"><summary>'+placeholder+'</summary><div>'+esc(t('depot')+': '+depotCell(monster))+'</div></details>'
    :placeholder;
   return '<td class="hourly-muted'+highlighted+'">'+body+'</td>';
  }).join('');
 }
 const detail=(value,body,metric='count',missing=[])=>'<details class="reward-detail"><summary>'+priceWarning(missing)+formatRate(value,metric)+'</summary><div>'+body+'</div></details>';
 const runNote=timingDetails(r,language,language==='zh'?'战斗耗时':'Combat time')+'<br>'+esc(t('depot')+': '+depotCell(monster))+'<br>'+esc((language==='zh'?'补给次数：':'Restocks: ')+r.restocks);

 const xp=Object.entries(r.bySkill).map(([skill,value])=>t(skill)+': '+formatRate(value,'xp')).join('<br>');
 const stopNote=r.valuationError?(language==='zh'?'价格估值溢出，无法可靠计算':'Price valuation overflow; cannot calculate reliably'):r.deaths?(language==='zh'?'阵亡，已停止':'Died; stopped'):r.endedEarly?(language==='zh'?'路线提前结束':'Route ended early'):'';
 return [
  '<td class="column-highlight">'+detail(r.xp,xp||'0','xp')+'</td>',
  '<td class="column-highlight">'+priceWarning(r.missingPrices)+formatRate(r.totalIncome,'coins')+'</td>',
  '<td class="column-highlight">'+priceWarning(r.profitMissingPrices)+formatRate(r.profit,'coins')+'</td>',
  '<td><details class="reward-detail"><summary>'+(r.elapsedTicks?formatOneDecimal(r.extraTicks/r.elapsedTicks*100,language)+'%':'—')+'</summary><div>'+runNote+'</div></details>'+(stopNote?'<small class="death-note">'+stopNote+'</small>':'')+'</td>',
  '<td>'+detail(r.kills,(language==='zh'?'攻击次数/天：':'Attack attempts/day: ')+formatRate(r.attacks,'attempts'),'attempts')+'</td>',
  '<td>'+formatRate(r.coins,'coins')+'</td>',
  '<td>'+detail(r.normalValue,lootDetails(r.normalItems,true)||'0','coins',r.normalMissingPrices)+'</td>',
  '<td>'+detail(r.rareValue,lootDetails(r.rareItems,true)||'0','coins',r.rareMissingPrices)+'</td>',
  '<td>'+detail(r.extraValue,lootDetails(r.extraItems??{},true)||'0','coins',r.extraMissingPrices)+'</td>',
  '<td>'+detail(r.consumableCost,(language==='zh'?'食物成本：':'Food cost: ')+priceWarning(r.foodMissingPrices)+formatRate(r.foodCost,'coins')+'<br>'+(lootDetails(r.foodItems??{})||'0.0')+'<br>'+(language==='zh'?'药剂成本：':'Potion cost: ')+priceWarning(r.potionMissingPrices)+formatRate(r.potionCost,'coins')+'<br>'+(lootDetails(r.potionItems??{})||'0.0'),'coins',r.consumableMissingPrices)+'</td>',
 ].join('');
}
function updateImportStatus(){
 const button=$('#import-character'),status=$('#import-status');if(!button||!status)return;
 button.disabled=importBusy;
 renderCharacterImportStatus(status,language,importStatus,importBusy,{warnings:importWarningText(language,importStatus?.warnings)});
}
function applyCharacterImport(configuration){
 const result=importCharacter(state,configuration);
 state=result.state;save();importStatus={...result,capturedAt:configuration.capturedAt};
 return {...importStatus,saveOK};
}
function runCharacterImport(){return combatUpdater.read();}
const combatUpdater=registerCharacterUpdates('combat',{
 busy:()=>importBusy,revision:()=>JSON.stringify(state),
 onBusy:value=>{importBusy=value;updateImportStatus();},
 apply:snapshot=>{const result=applyCharacterImport(snapshot);render();return result.saveOK;},
 onError:error=>{importStatus={error:error.message};updateImportStatus();},
});
render();
setInterval(()=>{updateForecast(esc);refreshCharacterSnapshotTime();},1000);
probeCharacter().catch(()=>{});
startUsageReporting(()=>requestCharacter('read'));

subscribe(change=>{if(change.prices||change.market)renderResults();});

startAutomaticPriceImport(()=>language);
