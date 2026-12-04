import {selectLanguage} from '../tests/helpers/sidebar.mjs';
import assert from 'node:assert/strict';
import {tickMs,unfinishedGear,withRarity} from '../src/upstream.js';
import {dungeonPartyFixture} from '../tests/helpers/dungeon-party.mjs';

export async function verifyDungeonChinese(page){
 const panel=page.locator('#dungeon-section');
 const field=key=>panel.locator(`[data-dungeon-field="${key}"]`);
 const eyebrow=panel.locator('.page-heading .eyebrow[lang="en"]');
 assert.equal(await eyebrow.textContent(),'DUNGEON');
 const assertChinese=async scenario=>{
  const untranslated=await panel.evaluate(root=>{
   const content=root.cloneNode(true);
   content.querySelector('.project-footer')?.remove();
   content.querySelector('.page-heading .eyebrow[lang="en"]')?.remove();
   const strings=[content.textContent,...[...content.querySelectorAll('[aria-label],[title]')].flatMap(el=>[el.getAttribute('aria-label'),el.getAttribute('title')])];
   return strings.flatMap(value=>value?.match(/[A-Za-z]+(?:[ -][A-Za-z]+)*/g)??[]);
  });
  assert.deepEqual(untranslated,[],`Untranslated Chinese dungeon text: ${scenario}`);
 };
 await panel.locator('[data-dungeon-member="0"]').click();
 const partyBuffs=panel.locator('#dungeon-party-buffs');
 const rarityLabel=partyBuffs.getByText('世界增益稀有发现 (%)',{exact:true});
 const xpNote=partyBuffs.getByText('暂不计入地牢经验及升级加成',{exact:false});
 assert.equal(await rarityLabel.isVisible(),false);
 assert.equal(await xpNote.isVisible(),false);
 const summary=partyBuffs.locator('summary');
 assert.equal(await summary.textContent(),'全队增益');
 await summary.click();
 await rarityLabel.waitFor();
 await xpNote.waitFor();
 await summary.click();
 await rarityLabel.waitFor({state:'hidden'});
 await xpNote.waitFor({state:'hidden'});
 assert.equal(await panel.locator('[data-dungeon-gear="gear.weapon.id"]').getAttribute('aria-label'),'武器');
 assert.equal(await panel.locator('[data-dungeon-gear="gear.ring.id"]').getAttribute('aria-label'),'戒指');
 const initialZone=await field('zone').inputValue();
 for(const style of ['melee','ranged','magic']){
  await panel.locator(`[data-dungeon-style="${style}"]`).click();
  for(const zone of ['1','2','3']){
   await field('zone').selectOption(zone);
   await assertChinese(`${style}, dungeon ${zone}`);
  }
 }
 await field('zone').selectOption(initialZone);
 await panel.locator('[data-dungeon-style="melee"]').click();
 await panel.locator('[data-dungeon-member="3"]').click();
 for(const path of ['quartermaster','carpenter','herbalist','thief','alchemist']){
  await field('path').selectOption(path);
  await assertChinese(path);
 }
 await field('path').selectOption('quartermaster');
 await panel.locator('[data-dungeon-member="4"]').click();
 await assertChinese('smith');
 for(const index of [0,4]){
  await panel.locator(`[data-dungeon-member="${index}"]`).click();
  const lastField=panel.locator(`#dungeon-member-${index}-food .character-field-grid > :last-child input`);
  assert.equal(await lastField.getAttribute('data-dungeon-field'),'foodKeepFree');
 }
}

export async function verifyDungeonEmptyResults(page,language){
 const warning=page.locator('.issue-box[role="alert"]:has(+ #dungeon-settings)');
 await warning.waitFor({state:'visible'});
 assert.equal(await warning.locator('strong').textContent(),language==='zh'
  ?'地牢模拟仍在开发中'
  :'Dungeon simulation is still in development');
 assert.ok((await warning.textContent()).includes(language==='zh'
  ?'模拟使用的参数可能与游戏内的实际情况不一致，结果仅供参考。'
  :'Simulation inputs may differ from actual in-game conditions. Use the results as a guide.'));
 const results=page.locator('#dungeon-outcome');
 assert.deepEqual(await results.locator('.stat span').allTextContents(),language==='zh'
  ?['通关率','总时间','平均通关时间','每小时通关次数','每人每次宝箱','每人每小时宝箱','每人每次遗物','每人每小时遗物']
  :['Clear chance','Total time','Average clear time','Clears per hour','Chests per player per run','Chests per player per hour','Relics per player per run','Relics per player per hour']);
 assert.deepEqual(await results.locator('.stat strong').allTextContents(),Array(8).fill('—'));
 const resultCards=results.locator('.dungeon-stats');
 assert.equal(await resultCards.locator('.stat.primary span').textContent(),language==='zh'?'通关率':'Clear chance');
 const layout=await resultCards.evaluate(grid=>({
  width:grid.clientWidth,
  columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,
  fits:[...grid.children].every(card=>card.scrollWidth<=card.clientWidth)
 }));
 assert.equal(layout.columns,layout.width>=720?8:layout.width>=360?4:2);
 assert.ok(layout.fits,'Dungeon result labels should fit inside their cards');
 const costs=page.locator('#dungeon-costs');
 assert.deepEqual(await costs.locator('.stat span').allTextContents(),language==='zh'
  ?['全队总成本','全队每小时成本']
  :['Total team cost','Team cost per hour']);
 assert.deepEqual(await costs.locator('.stat strong').allTextContents(),['—','—']);
 const costTitle=language==='zh'?'逐角色成本':'Cost by character';
 assert.equal(await costs.getByRole('heading',{level:3,name:costTitle}).isVisible(),true);
 const costTable=costs.getByRole('table',{name:costTitle});
 assert.deepEqual(await costTable.locator('thead th').allTextContents(),language==='zh'
  ?['角色','入场费','食物','地牢补给','药剂','小计','每小时成本']
  :['Character','Entry fees','Food','Dungeon supplies','Potions','Subtotal','Cost per hour']);
 const emptyCost=costTable.locator('tbody td.empty-results');
 assert.equal(await emptyCost.getAttribute('colspan'),'7');
 assert.equal(await emptyCost.textContent(),language==='zh'?'暂无可估算的模拟样本。':'No simulation samples to estimate yet.');
 const gaps=await results.evaluate(el=>{
  const simulation=document.getElementById('dungeon-settings').getBoundingClientRect();
  const result=el.parentElement.getBoundingClientRect();
  const costs=el.parentElement.nextElementSibling.getBoundingClientRect();
  return [result.top-simulation.bottom,costs.top-result.bottom];
 });
 assert.ok(gaps[0]>0&&Math.abs(gaps[0]-gaps[1])<1,'Dungeon panels should have the same visible spacing');
 const priceAligned=await page.locator('#dungeon-prices-title').evaluate(button=>{
  const title=document.getElementById('dungeon-cost-title').getBoundingClientRect();
  const heading=button.closest('.result-panel-heading');
  const bounds=heading.getBoundingClientRect();
  const control=button.getBoundingClientRect();
  return control.left>=title.right&&control.top<title.bottom&&control.bottom>title.top
   &&Math.abs(bounds.right-control.right-parseFloat(getComputedStyle(heading).paddingRight))<1;
 });
 assert.equal(priceAligned,true,'Item prices should share the heading row and align to its right edge');
 const tables=results.locator('.dungeon-observation-table');
 assert.equal(await tables.count(),3);
 assert.deepEqual(await tables.nth(0).locator('thead th').allTextContents(),language==='zh'
  ?['角色','秒伤','总伤害','承受伤害','食物消耗','补给消耗']
  :['Character','DPS','Damage dealt','Damage taken','Food used','Supplies used']);
 assert.deepEqual(await tables.nth(1).locator('thead th').allTextContents(),language==='zh'
  ?['角色','后勤路线','产出次数','有效次数','加成生效时间','转交食物']
  :['Character','Camp path','Rolls','Effective','Buff uptime','Food given']);
 assert.equal(await tables.nth(2).locator('thead th').count(),5);
 const message=language==='zh'?'暂无模拟结果':'No simulation results yet';
 assert.deepEqual(await tables.locator('tbody td.empty-results').allTextContents(),[message,message,message]);
}

export async function verifyDungeonLifecycle(page,base){
 await page.addInitScript(()=>{
  const native=crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues=target=>{
   if(!(target instanceof Uint32Array)||target.length!==1)return native(target);
   const number=Number(sessionStorage.getItem('dungeon-test-seed-draw')??1000)+1;
   sessionStorage.setItem('dungeon-test-seed-draw',String(number));
   target[0]=number;
   return target;
  };
 });
 await page.goto(new URL('/dungeon/',base).href,{waitUntil:'networkidle'});
 await selectLanguage(page,'en');
 const member=index=>page.locator(`[data-dungeon-member="${index}"]`);
 const field=key=>page.locator(`[data-dungeon-field="${key}"]`);
 const partyBuffs=page.locator('#dungeon-party-buffs');
 const worldRarity=partyBuffs.getByRole('spinbutton',{name:'World buff rare finds (%)',exact:true});
 const perks=page.locator('#dungeon-character-panel details[id$="-perks"]');
 const collapsed=page.locator('#dungeon-character-panel details[id^="dungeon-member-"]:not([open])');
 assert.equal(await collapsed.count(),0);
 assert.equal(await partyBuffs.getAttribute('open'),null);
 await partyBuffs.locator('summary').press('Enter');
 await perks.locator('summary').press('Enter');
 await member(1).click();
 assert.equal(await collapsed.count(),0);
 await member(0).click();
 assert.equal(await perks.getAttribute('open'),null);
 assert.equal(await worldRarity.inputValue(),'0');
 await worldRarity.fill('50.25');
 for(const invalid of ['','-1','10000001']){
  await worldRarity.fill(invalid);
  await worldRarity.press('Tab');
  assert.equal(await worldRarity.inputValue(),'50.25');
 }
 const start=page.locator('#dungeon-start'),stop=page.locator('#dungeon-stop');
 const status=page.locator('#dungeon-progress-text'),cards=page.locator('#dungeon-outcome .stat');
 const seed=page.locator('#dungeon-seed');
 const draws=()=>page.evaluate(()=>Number(sessionStorage.getItem('dungeon-test-seed-draw')??1000));
 const initialDraws=await draws();
 assert.equal(await seed.inputValue(),'');
 assert.equal(await start.isEnabled(),true);
 await seed.fill('42');
 await selectLanguage(page,'zh');
 await selectLanguage(page,'en');
 assert.equal(await worldRarity.isVisible(),true);
 assert.equal(await perks.getAttribute('open'),null);
 assert.equal(await seed.inputValue(),'42');
 const threshold=field('build.eatAt');
 assert.deepEqual(await threshold.evaluate(input=>[input.type,input.min,input.max,input.step]),['number','20','90','5']);
 await field('food.id').selectOption('0');
 assert.equal(await threshold.isDisabled(),true);
 await field('build.fed').check();
 await field('build.rooted').check();
 assert.ok(await field('build.fed').isChecked());
 assert.ok(await field('build.rooted').isChecked());
 await field('food.id').selectOption('64');
 assert.equal(await field('foodMaxTier').getAttribute('disabled'),null);
 await field('foodMaxTier').selectOption('3');
 await field('foodKeepFree').fill('2');
 for(const id of [1,2,3])await field(`zonePotion.${id}`).selectOption('1');
 await threshold.fill('50');
 await threshold.press('ArrowUp');
 assert.equal(await threshold.inputValue(),'55');
 for(const value of ['','53','95']){
  await threshold.fill(value);
  await threshold.press('Tab');
  assert.equal(await threshold.inputValue(),'55');
 }
 const gear=key=>page.locator(`[data-dungeon-gear="gear.${key}"]`);
 await gear('body.id').selectOption('919');
 assert.equal(await start.isDisabled(),true);
 await page.locator('#dungeon-equipment-error').getByText(/Fighter 1.*Melee level 99/).waitFor();
 await gear('body.tier').selectOption('4');
 await gear('body.plus').fill('10');
 await gear('body.relics').fill('2200');
 await gear('body.relics').fill('0');
 assert.equal(await gear('body.id').inputValue(),'919');
 await gear('body.relics').press('Tab');
 assert.equal(await gear('body.id').inputValue(),'919');
 assert.equal(await gear('body.tier').inputValue(),'4');
 assert.equal(await gear('body.plus').inputValue(),'10');
 assert.equal(await gear('body.relics').inputValue(),'1');
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('dvi-dungeon-v1')).members[0].build.gear.body),
  {id:919,tier:4,plus:10,relics:1});
 await gear('body.id').selectOption(String(unfinishedGear(919).from));
 assert.equal(await gear('body.relics').count(),0);
 await field('build.levels.melee').fill('51');
 await field('build.masteries.hp').fill('12');
 await page.locator('[data-dungeon-style="ranged"]').click();
 assert.equal(await field('build.masteries.hp').inputValue(),'12');
 await member(1).click();
 assert.equal(await field('build.levels.melee').inputValue(),'1');
 await member(3).click();
 assert.equal(await collapsed.count(),0);
 assert.equal(await field('build.fed').count(),0);
 await field('build.levels.fishing').fill('47');
 await field('build.brews.hunter').selectOption('4');
 await field('build.blessing').selectOption('1');
 await field('dust').selectOption('sunder');
 assert.equal(await page.locator('#dungeon-member-3-supplies select').count(),1);
 await field('path').selectOption('herbalist');
 await field('build.levels.farming').fill('33');
 await field('path').selectOption('quartermaster');
 assert.equal(await field('build.levels.fishing').inputValue(),'47');

 await page.reload({waitUntil:'networkidle'});
 assert.equal(new URL(page.url()).pathname,'/dungeon/');
 assert.equal(await collapsed.count(),0);
 await selectLanguage(page,'en');
 assert.equal(await partyBuffs.getAttribute('open'),null);
 await partyBuffs.locator('summary').click();
 assert.equal(await worldRarity.inputValue(),'50.25');
 assert.equal(await threshold.inputValue(),'55');
 assert.ok(await field('build.fed').isChecked());
 assert.ok(await field('build.rooted').isChecked());
 assert.equal(await field('foodMaxTier').inputValue(),'3');
 assert.equal(await field('foodKeepFree').inputValue(),'2');
 for(const id of [1,2,3])assert.equal(await field(`zonePotion.${id}`).inputValue(),'1');
 assert.equal(await seed.inputValue(),'');
 assert.equal(await draws(),initialDraws);
 assert.equal(await start.isEnabled(),true);
 assert.equal(await page.locator('#dungeon-seed-error').isVisible(),false);
 await seed.fill('invalid');
 assert.equal(await start.isDisabled(),true);
 assert.equal(await page.locator('#dungeon-seed-error').isVisible(),true);
 await seed.fill('4294967296');
 assert.equal(await start.isDisabled(),true);
 await seed.fill('42');
 assert.equal(await start.isEnabled(),true);
 const runs=field('runs');
 for(const invalid of ['', '0', '2.5', '10001']){
  await runs.fill(invalid);
  assert.equal(await start.isDisabled(),true);
  assert.equal(await page.locator('#dungeon-runs-error').isVisible(),true);
 }
 await runs.fill('1');
 assert.equal(await start.isEnabled(),true);
 assert.equal(await field('build.levels.melee').inputValue(),'51');
 await member(3).click();
 assert.equal(await field('build.levels.fishing').inputValue(),'47');
 assert.equal(await field('build.brews.hunter').inputValue(),'4');
 assert.equal(await field('build.blessing').inputValue(),'1');
 assert.equal(await field('dust').inputValue(),'sunder');
 await page.locator('#dungeon-reset').click();
 assert.equal(await worldRarity.inputValue(),'50.25');
 assert.equal(await field('build.levels.fishing').inputValue(),'1');
 assert.equal(await field('dust').inputValue(),'');
 await member(0).click();
 assert.equal(await field('build.levels.melee').inputValue(),'51');

 await page.evaluate(()=>{
  const Native=window.Worker;
  window.dungeonJobs=[];
  window.Worker=class {
   constructor(url,...args){
    if(!String(url).includes('/src/dungeon-observed-worker.js'))return new Native(url,...args);
    window.dungeonJobs.push(this);
   }
   postMessage(input){this.input=input;}
   terminate(){this.stopped=true;}
  };
  window.finishDungeonSample=(index,runs,done,clearTicks=0,{chests=0,observation}={})=>{
   const task=window.dungeonJobs[index];
   const cleared=clearTicks?2:0;
   task.onmessage({data:{job:task.input.job,tally:{runs,cleared,wipes:{1:runs-cleared},chests,seats:runs*5,clearTicks,cycleTicks:runs*2000},observation,done}});
  };
 });
 await field('runs').fill('10');
 await start.click();
 assert.equal(await page.evaluate(()=>window.dungeonJobs[0].input.seed),42);
 assert.equal(await page.evaluate(()=>window.dungeonJobs[0].input.windows[0].rarityMult),1.5025);
 assert.equal(await page.evaluate(()=>window.dungeonJobs[0].input.members[0].p.depths.food.eatAt),.55);
 assert.equal(await page.evaluate(()=>window.dungeonJobs[0].input.members[0].p.brews.fed),Number.MAX_SAFE_INTEGER);
 await verifyDungeonEmptyResults(page,'en');
 await page.evaluate(()=>window.finishDungeonSample(0,2,false));
 assert.match(await status.textContent(),/2 \/ 10/);
 await stop.click();
 assert.match(await status.textContent(),/Stopped.*2 \/ 10/);
 await page.evaluate(()=>window.finishDungeonSample(0,10,true));
 assert.match(await status.textContent(),/Stopped.*2 \/ 10/);
 assert.equal(await cards.count(),8);
 await cards.getByText('No clears',{exact:true}).waitFor();
 assert.equal(await cards.filter({hasText:'Clears per hour'}).locator('strong').textContent(),'0.0');
 assert.match(await cards.first().locator('strong').textContent(),/^0% \(±\d+ pp\)$/);
 await worldRarity.fill('62');
 await page.locator('#dungeon-outcome').getByText('These results use the previous configuration.').waitFor();
 await start.click();
 await page.evaluate(()=>window.dungeonJobs[1].onerror());
 assert.match(await status.textContent(),/simulation failed/i);
 await start.click();
 await page.evaluate(()=>window.finishDungeonSample(2,0,true));
 assert.match(await status.textContent(),/could not admit/i);
 await start.click();
 await page.evaluate(()=>window.finishDungeonSample(3,1,false));
 await field('build.levels.melee').fill('53');
 assert.match(await status.textContent(),/Stopped.*1 \/ 10/);
 assert.deepEqual(await page.evaluate(()=>window.dungeonJobs.map(task=>task.stopped)),[true,true,true,true]);
 await start.click();
 await page.evaluate(ticks=>window.finishDungeonSample(4,4,false,ticks),Math.round(60600/tickMs));
 await cards.getByText('30.30 s',{exact:true}).waitFor();
 await page.evaluate(({ticks,fightTicks,shark,brew})=>window.finishDungeonSample(4,10,true,ticks,{chests:25,observation:{
  elapsedTicks:19000,relics:100,consumables:{64:2,[shark]:7,912:1,[brew]:1,971:1},fightTicks,
  members:{
   1:{dealt:100,taken:20,foodUsed:8,meals:10,supplyUsed:0,supplyTriggers:3,entryFee:250000,consumables:{64:2,912:1,[brew]:1},brewTicks:{[brew]:3000}},
   2:{dealt:0,taken:0,foodUsed:0,meals:0,supplyUsed:0,supplyTriggers:0,entryFee:250000,consumables:{}},
   3:{dealt:0,taken:0,foodUsed:0,meals:0,supplyUsed:0,supplyTriggers:0,entryFee:250000,consumables:{}},
   4:{rolls:4,effective:3,activeTicks:fightTicks/2,foodGiven:7,entryFee:250000,consumables:{[shark]:7,971:1}},
   5:{rolls:0,effective:0,activeTicks:0,foodGiven:0,entryFee:250000,consumables:{}}
  },
  failures:[{reason:'allFightersDown',level:1,foe:null,count:8,firstDownCounts:{1:5,3:3}}]
 }}),{ticks:Math.round(239400/tickMs),fightTicks:20000/tickMs,shark:withRarity(67,4),brew:withRarity(222,2)});
 await cards.getByText('2 min 0 s',{exact:true}).waitFor();
 assert.deepEqual((await cards.locator('strong').allTextContents()).slice(1),['200 min 0 s','2 min 0 s','0.6','0.50','1.5','2.00','6.0']);
 const fighters=page.getByRole('table',{name:'Fighter contributions'});
 const skillers=page.getByRole('table',{name:'Skiller contributions'});
 assert.deepEqual((await fighters.locator('tbody tr').first().locator('td').allTextContents()).slice(-2),['8 (-2)','0 (-3)']);
 assert.deepEqual((await skillers.locator('tbody tr').first().locator('td').allTextContents()).slice(-3),['3 (75%)','10 s (50%)','7']);
 const failures=page.getByRole('table',{name:'Failure reasons'});
 assert.equal(await failures.getByRole('columnheader',{name:'First down count'}).count(),1);
 assert.deepEqual((await failures.locator('tbody td').last().innerText()).split('\n'),['Fighter 1: 5','Fighter 2: 0','Fighter 3: 3']);
 const costs=page.locator('#dungeon-costs');
 const priceToggle=page.locator('#dungeon-prices-title');
 const pricePanel=page.locator('#dungeon-prices-panel');
 const costTable=costs.locator('.dungeon-cost-table');
 const costRows=costTable.locator('tbody tr');
 const categoryCell=(row,category)=>costRows.nth(row).locator(`[data-cost-category="${category}"]`);
 const foodCell=categoryCell(0,'food');
 const food=foodCell.locator('small');
 assert.equal(await costRows.count(),5);
 assert.deepEqual(await costRows.locator('td:last-child').allTextContents(),Array(5).fill('75.00K'));
 assert.deepEqual(await costTable.locator('thead th').allTextContents(),['Character','Entry fees','Food','Dungeon supplies','Potions','Subtotal','Cost per hour']);
 const campFood=categoryCell(3,'food');
 const samples=[foodCell,categoryCell(0,'supply'),categoryCell(0,'potion'),campFood];
 for(const cell of samples){
  assert.match(await cell.locator('summary').textContent(),/⚠.*—/);
  assert.equal(await cell.locator('.dungeon-cost-item').isVisible(),false);
  await cell.locator('summary').press('Enter');
  assert.equal(await cell.locator('.dungeon-cost-item').isVisible(),true);
 }
 assert.equal(await categoryCell(4,'food').textContent(),'—');
 assert.deepEqual(await food.allTextContents(),['2 × — = —']);
 assert.equal(await campFood.locator('small').textContent(),'7 × — = —');
 const labels=category=>costRows.first().locator(`[data-cost-category="${category}"] .dungeon-cost-item span`);
 assert.deepEqual(await labels('food').allTextContents(),['Cooked tuna · Normal']);
 assert.deepEqual(await labels('supply').allTextContents(),['Bone ward']);
 assert.deepEqual(await labels('potion').allTextContents(),["Warrior's tonic · Rare"]);
 assert.equal(await costRows.first().locator('[data-cost-category="potion"] small').textContent(),'Est. 0.50 × — = —');
 assert.equal(await costRows.first().locator('[data-cost-category="supply"] small').textContent(),'1 × — = —');
 await selectLanguage(page,'zh');
 assert.deepEqual(await labels('food').allTextContents(),['熟金枪鱼 · 普通']);
 assert.equal(await campFood.locator('.dungeon-cost-item span').textContent(),'熟鲨鱼 · 传说');
 assert.deepEqual(await labels('supply').allTextContents(),['骨护药剂']);
 assert.deepEqual(await labels('potion').allTextContents(),['战士补剂 · 稀有']);
 assert.equal(await costRows.first().locator('[data-cost-category="potion"] small').textContent(),'估算 0.50 × — = —');
 await selectLanguage(page,'en');
 assert.equal(await costRows.nth(3).locator('[data-cost-category="supply"] small').textContent(),'1 × — = —');
 assert.equal(await food.first().textContent(),'2 × — = —');
 assert.equal(await costs.locator('.stat strong').first().textContent(),'1.25M');
 await priceToggle.click();
 await pricePanel.getByRole('combobox',{name:'Consumables'}).selectOption('none');
 assert.equal(await food.first().textContent(),'2 × 0 = 0');
 await pricePanel.getByRole('button',{name:'Reset settings'}).click();
 assert.equal(await food.first().textContent(),'2 × — = —');
 await page.evaluate(async()=>{
  const {setPrice}=await import('/src/price-service.js');
  setPrice(64,10.4);
 });
 assert.equal(await costs.locator('.stat strong').first().textContent(),'1.25M');
 assert.equal(await food.first().textContent(),'2 × 10 = 21');
 await page.evaluate(async()=>{
  const {setPrice}=await import('/src/price-service.js');
  setPrice(64,1250);
 });
 assert.equal(await food.first().textContent(),'2 × 1.25K = 2.50K');
 assert.equal(await costRows.first().locator('td').last().textContent(),'75.75K');
 assert.equal(await costRows.first().locator('td').first().textContent(),'250.00K');
 assert.equal(await costs.locator('.stat strong').first().textContent(),'1.25M');
 await page.evaluate(async()=>{
  const {setPrice}=await import('/src/price-service.js');
  setPrice(64,0);
 });
 assert.equal(await food.first().textContent(),'2 × 0 = 0');
 assert.equal(await foodCell.locator('summary').textContent(),'0');
 await pricePanel.getByRole('combobox',{name:'Consumables'}).press('Escape');
 assert.equal(await pricePanel.isVisible(),false);
 assert.equal(await priceToggle.evaluate(el=>el===document.activeElement),true);
 const collapsedCampFood=campFood.locator('details:not([open]) summary');
 if(await collapsedCampFood.count())await collapsedCampFood.click();
 await campFood.locator('small').waitFor({state:'visible'});
 await page.evaluate(async id=>{
  const {setPrice}=await import('/src/price-service.js');
  setPrice(id,300);
 },withRarity(67,4));
 assert.equal(await campFood.locator('summary').textContent(),'2.10K');
 assert.equal(await campFood.locator('small').innerText(),'7 × 300 = 2.10K');
 assert.equal(await costRows.nth(3).locator('td').last().textContent(),'75.63K');
 assert.equal(await page.evaluate(()=>window.dungeonJobs.length),5);
 await start.click();
 await page.evaluate(ticks=>window.finishDungeonSample(5,10,true,ticks),Math.round(246600/tickMs));
 await selectLanguage(page,'zh');
 await cards.getByText('2分3秒',{exact:true}).waitFor();
 await seed.fill('43');
 await page.locator('#dungeon-outcome').getByText('结果来自修改前的配置。',{exact:true}).waitFor();
 assert.equal(await draws(),initialDraws);
 await seed.fill('');
 assert.equal(await start.isEnabled(),true);
 await start.click();
 const generated=String(initialDraws+1);
 assert.equal(await seed.inputValue(),generated);
 assert.equal(await page.evaluate(()=>window.dungeonJobs[6].input.seed),Number(generated));
 await stop.click();
 await start.click();
 assert.equal(await page.evaluate(()=>window.dungeonJobs[7].input.seed),Number(generated));
 assert.equal(await draws(),Number(generated));
 await stop.click();
 await runs.fill('10000');
 await start.click();
 assert.equal(await page.evaluate(()=>window.dungeonJobs[8].input.runs),10000);
 await stop.click();
 assert.equal(await page.evaluate(()=>Object.hasOwn(JSON.parse(localStorage.getItem('dvi-dungeon-v1')),'seed')),false);
}

export async function verifyDungeonPartyImport(page,base){
 const fixture=dungeonPartyFixture();
 const capturedAt=Date.now()-61000;
 fixture.cards.receivedAt=capturedAt;
 fixture.group.receivedAt=capturedAt-2000;
 await page.addInitScript(party=>{
  window.dungeonPartyFixture=party;
  document.addEventListener('dvi-character-request',event=>{
   const {id,action}=JSON.parse(event.detail);
   const reply={id,source:'dvi-character-script',version:'2.4'};
   if(action==='probe'){
    reply.ready=true;
    if(!sessionStorage.getItem('olderDungeonScript'))reply.dungeonPartyVersion=1;
   }else if(window.importStorageError)reply.error='Script storage failed';
   else if(action==='readDungeonParty')reply.party=window.dungeonPartyFixture;
   else if(action==='read')reply.snapshot={version:0};
   else return;
   document.dispatchEvent(new CustomEvent('dvi-character-response',{detail:JSON.stringify(reply)}));
  });
 },fixture);
 await page.goto(new URL('/dungeon/',base).href,{waitUntil:'networkidle'});
 const field=key=>page.locator(`[data-dungeon-field="${key}"]`);
 const button=page.locator('#dungeon-import'),status=page.locator('#dungeon-import-status');
 const complete=()=>status.getByText(/^Imported · Snapshot:/).waitFor();
 const review=page.locator('#dungeon-import-review');
 const marked=key=>field(key).getAttribute('data-dungeon-unread');
 await selectLanguage(page,'en');
 assert.equal(await review.isVisible(),false);
 assert.equal(await page.locator('#dungeon-section .character-update-options').count(),0);
 assert.equal(await page.locator('#dungeon-section .character-import-action').count(),1);
 await field('zone').selectOption('2');
 await field('runs').fill('25');
 await page.locator('#dungeon-party-buffs summary').click();
 const worldRarity=page.getByRole('spinbutton',{name:'World buff rare finds (%)',exact:true});
 await worldRarity.fill('50.25');
 await button.click();
 await complete();
 assert.equal(await worldRarity.inputValue(),'50.25');
 assert.equal(await status.getAttribute('data-import-captured-at'),String(capturedAt));
 const firstAge=await status.textContent();
 await page.waitForFunction(age=>document.getElementById('dungeon-import-status').textContent!==age,firstAge);
 await selectLanguage(page,'zh');
 await status.getByText(/^已导入 · 快照时间：/).waitFor();
 await selectLanguage(page,'en');
 assert.equal(await status.getAttribute('data-import-problem'),null);
 const names=['Own fighter','<远程 & 盟友>','队友三','铁匠','VeryLongCharacterNameForNarrowView'];
 assert.deepEqual(await page.locator('[data-dungeon-member]').allTextContents(),names);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 assert.equal(await field('build.levels.melee').inputValue(),'70');
 assert.equal(await field('zone').inputValue(),'2');
 assert.equal(await field('runs').inputValue(),'25');
 assert.equal(await marked('supply.2'),'supply.2');
 await field('zone').selectOption('1');
 assert.equal(await marked('supply.1'),null);
 await field('zone').selectOption('2');
 const saved=()=>page.evaluate(()=>localStorage.getItem('dvi-dungeon-v1'));
 const imported=await saved();
 assert.ok(!imported.includes('test-party-code'));
 await page.locator('[data-dungeon-member="3"]').click();
 assert.equal(await field('build.levels.smithing').inputValue(),'90');
 assert.equal(await field('path').inputValue(),'smith');
 const forge='build.house.forge';
 assert.equal(await field(forge).inputValue(),'0');
 assert.equal(await marked(forge),forge);
 assert.equal(await field(forge).evaluate(el=>getComputedStyle(el).borderTopColor),'rgb(239, 145, 136)');
 assert.equal(await marked('build.house.shrine'),null);
 assert.equal(await page.locator('[data-dungeon-member="3"]').getAttribute('data-dungeon-review-pending'),'');
 await field('path').selectOption('herbalist');
 assert.equal(await marked('build.house.herbrack'),'build.house.herbrack');
 assert.equal(await marked('build.levels.herblore'),'build.levels.herblore');
 assert.equal(await field(forge).count(),0);
 await field('path').selectOption('smith');
 await selectLanguage(page,'zh');
 assert.match(await review.textContent(),/红色标记表示游戏数据未提供可用配置/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 await selectLanguage(page,'en');
 await page.locator('#dungeon-start').click();
 await page.getByText('Complete · 25 / 25',{exact:true}).waitFor();
 const contributions=page.getByRole('table',{name:'Fighter contributions'});
 await contributions.getByRole('rowheader',{name:'Own fighter',exact:true}).waitFor();
 await page.locator(`[data-dungeon-confirm="${forge}"]`).click();
 assert.equal(await field(forge).inputValue(),'0');
 assert.equal(await marked(forge),null);
 assert.equal(await field(forge).evaluate(el=>document.activeElement===el),true);
 const smithTab=page.locator('[data-dungeon-member="3"]');
 await page.locator('[data-dungeon-confirm="build.perks.quick"]').click();
 assert.equal(await smithTab.getAttribute('data-dungeon-review-pending'),'');
 for(const field of ['foodKeepFree','build.brews.hunter','build.blessing','dust']){
  await page.locator(`[data-dungeon-confirm="${field}"]`).click();
 }
 assert.equal(await smithTab.getAttribute('data-dungeon-review-pending'),null);
 assert.equal(await page.getByText('These results use the previous configuration.').count(),0);
 await page.evaluate(()=>{window.dungeonPartyFixture.player.name='Replacement fighter';});
 await button.click();
 await complete();
 assert.equal(await marked(forge),forge);
 await field(forge).fill('12');
 assert.equal(await marked(forge),null);
 assert.equal(await field(forge).inputValue(),'12');
 await page.locator('#dungeon-outcome').getByText('These results use the previous configuration.').waitFor();
 await contributions.getByRole('rowheader',{name:'Own fighter',exact:true}).waitFor();
 assert.equal(await contributions.getByRole('rowheader',{name:'Replacement fighter',exact:true}).count(),0);
 await page.evaluate(()=>{window.dungeonPartyFixture.player.name='Own fighter';});
 await button.click();
 await complete();

 await page.evaluate(()=>{
  const snapshot=window.dungeonPartyFixture;
  snapshot.group.value.members=snapshot.group.value.members.filter(({id})=>id!==15);
  const {card}=snapshot.cards.value.find(({id})=>id===13);
  card.hidden=true;
  card.levels[0]=72;
  snapshot.player.skills.melee=0;
 });
 await button.click();
 await status.getByText('A party member has hidden their equipment from the party.').waitFor();
 const partialNotice=await status.textContent();
 assert.match(partialNotice,/Imported the available party settings/);
 assert.match(partialNotice,/Party data is incomplete or has changed/);
 assert.match(partialNotice,/The party needs three fighters and two skillers on different paths/);
 assert.doesNotMatch(partialNotice,/\r|\n/);
 assert.equal(await status.getAttribute('data-import-problem'),null);
 const warning=status.locator('.import-warning[data-import-problem]');
 assert.equal(await warning.count(),1);
 assert.equal(await warning.evaluate(el=>getComputedStyle(el).color),'rgb(228, 179, 108)');
 const partial=await saved();
 const {members}=JSON.parse(partial);
 assert.equal(members[0].build.levels.melee,1);
 assert.equal(members[2].build.levels.melee,72);
 assert.equal(members[2].build.gear.weapon.id,110);
 assert.ok(members[2].missing.includes('build.gear.weapon.id'));
 assert.deepEqual(members[3],JSON.parse(imported).members[3]);

 await page.reload({waitUntil:'networkidle'});
 await selectLanguage(page,'en');
 assert.equal(await field('build.levels.melee').inputValue(),'1');
 assert.equal(await saved(),partial);
 await button.click();
 await complete();
 assert.equal(await saved(),imported);
 assert.equal(await status.locator('.import-warning').count(),0);
 assert.equal(await field('build.levels.melee').inputValue(),'70');
 assert.deepEqual(await page.locator('[data-dungeon-member]').allTextContents(),names);
 await page.evaluate(()=>{window.dungeonPartyFixture.cards.receivedAt=0;});
 await button.click();
 await complete();
 assert.equal(await status.getAttribute('data-import-captured-at'),String(fixture.group.receivedAt));
 await page.evaluate(()=>{window.dungeonPartyFixture.group.receivedAt=0;});
 await button.click();
 await status.getByText('Imported.',{exact:true}).waitFor();
 assert.equal(await status.getAttribute('data-import-captured-at'),null);
 const sharedMessages={
  invalid:{en:'Incompatible game data. Existing settings were kept.',zh:'游戏数据格式不兼容，已有配置保留。'},
  bridge:{en:'Import failed. Open “Import script” in the menu.',zh:'导入失败，请查看菜单中的「导入脚本」。'}
 };
 const checkSharedMessage=async (locator,kind)=>{
  await locator.getByText(sharedMessages[kind].en,{exact:true}).waitFor();
  assert.equal(await locator.getAttribute('data-import-problem'),'');
  await selectLanguage(page,'zh');
  await locator.getByText(sharedMessages[kind].zh,{exact:true}).waitFor();
  await selectLanguage(page,'en');
 };
 await page.evaluate(()=>{window.dungeonPartyFixture.version=0;});
 await button.click();
 await checkSharedMessage(status,'invalid');
 await page.evaluate(()=>{window.dungeonPartyFixture.version=1;window.importStorageError=true;});
 await button.click();
 await checkSharedMessage(status,'bridge');
 await page.evaluate(()=>{window.importStorageError=false;});
 await page.locator('[data-dungeon-member="3"]').click();
 assert.equal(await marked(forge),forge);
 await page.locator('[data-dungeon-member="0"]').click();
 await page.evaluate(()=>{
  window.dungeonPartyFixture.player.skills.melee=0;
  const write=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){
   if(key==='dvi-dungeon-v1')throw new DOMException('Quota exceeded','QuotaExceededError');
   return write.call(this,key,value);
  };
 });
 await button.click();
 await status.getByText('Browser storage is unavailable. Your current configuration was kept.').waitFor();
 assert.equal(await field('build.levels.melee').inputValue(),'70');
 assert.equal(await saved(),imported);

 await page.evaluate(()=>sessionStorage.setItem('olderDungeonScript','1'));
 await page.reload({waitUntil:'networkidle'});
 await selectLanguage(page,'en');
 await button.click();
 await status.getByText('Update the Lab Assistant and refresh the game and the Lab.').waitFor();
 assert.equal(await saved(),imported);
 await page.locator('#dungeon-reset').click();
 assert.deepEqual(await page.locator('[data-dungeon-member]').allTextContents(),['Fighter 1',...names.slice(1)]);
 assert.equal(await page.locator('[data-dungeon-member="0"]').getAttribute('data-dungeon-review-pending'),null);
 assert.equal(await page.locator('[data-dungeon-member="3"]').getAttribute('data-dungeon-review-pending'),'');
 await page.locator('#dungeon-reset-all').click();
 const defaultNames=['Fighter 1','Fighter 2','Fighter 3','Skiller 1','Skiller 2'];
 assert.deepEqual(await page.locator('[data-dungeon-member]').allTextContents(),defaultNames);
 assert.equal(await page.locator('[data-dungeon-review-pending]').count(),0);
 await page.reload({waitUntil:'networkidle'});
 await selectLanguage(page,'en');
 assert.deepEqual(await page.locator('[data-dungeon-member]').allTextContents(),defaultNames);

 await page.goto(new URL('/combat',base).href,{waitUntil:'networkidle'});
 const combatButton=page.locator('#import-character'),combatStatus=page.locator('#import-status');
 await selectLanguage(page,'en');
 await combatButton.click();
 await checkSharedMessage(combatStatus,'invalid');
 await page.evaluate(()=>{window.importStorageError=true;});
 await combatButton.click();
 await checkSharedMessage(combatStatus,'bridge');
}
