import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {pages,json,browserPath} from './release-common.mjs';
import {game,preset} from '../src/model.js';
import {priceDefaults} from '../src/item-prices.js';
import {verifyDungeonChinese,verifyDungeonEmptyResults,verifyDungeonLifecycle,verifyDungeonPartyImport} from './release-dungeon-browser.mjs';
import {analyticsMode,configureAnalytics} from './release-analytics.mjs';

export async function verifyBrowser(base,version,directory,{analytics='live'}={}){
 analyticsMode(analytics);
 const executablePath=await browserPath(),browser=await chromium.launch({headless:true,executablePath});
 const results={base,version,browser:browser.version(),executablePath,cases:[],errors:[],combat:[]};
 const context=await browser.newContext();results.analytics=await configureAnalytics(context,analytics);
 await context.route(new URL('/api/usage',base).href,route=>route.fulfill({status:204}));
 const statsUrl=new URL('/api/usage-stats',base);
 await context.route(url=>url.origin===statsUrl.origin&&url.pathname===statsUrl.pathname,route=>{
  assert.equal(route.request().headers().authorization,'Bearer usage-test-key');
  const params=new URL(route.request().url()).searchParams;
  if(params.get('name')==='Missing')return route.fulfill({json:{rows:[],next:null}});
  if(params.get('before'))return route.fulfill({json:{rows:[{date:'2026-11-22',sessions:1}],next:null}});
  if(params.has('name'))return route.fulfill({json:{rows:[{date:'2026-11-25',sessions:2}],next:'2026-11-25'}});
  return route.fulfill({json:{date:'2026-11-25',today_users:1,today_sessions:2,week_users:3,week_sessions:4,month_users:5,month_sessions:6}});
 });
 const page=await context.newPage();
 page.setDefaultTimeout(20000);
 page.on('pageerror',e=>results.errors.push({type:'pageerror',message:e.message}));
 page.on('console',m=>{if(['error','warning'].includes(m.type()))results.errors.push({type:m.type(),message:m.text()});});
 const state=preset('ranged');state.manual.simulationHours=1;
 const prices=priceDefaults();prices.preferences.autoImport=false;
 await context.addInitScript(({state,prices})=>{localStorage.setItem('dvi-simulator-v1',JSON.stringify({language:'zh',state}));localStorage.setItem('dvi-item-prices-v1',JSON.stringify(prices));},{state,prices});
 const screenshots=path.join(directory,'screenshots');await fs.mkdir(screenshots,{recursive:true});
 const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 try{
  const routingPage=await context.newPage();
  await routingPage.setViewportSize({width:390,height:900});
  try{
   const home=await routingPage.goto(new URL('/?unused=1#anchor',base).href);
   assert.equal(home.status(),200);
   assert.equal(routingPage.url(),new URL('/combat?unused=1#anchor',base).href);
   await routingPage.locator('#combat-section').waitFor({state:'visible'});
   await routingPage.locator('#search').fill('route-state');
   assert.equal(await routingPage.locator('.brand-home').getAttribute('href'),'/combat');
   await routingPage.locator('#gather-nav').click();
   await routingPage.locator('#gather-section').waitFor({state:'visible'});
   await routingPage.locator('.brand-home').click();
   assert.equal(routingPage.url(),new URL('/combat',base).href);
   assert.equal(await routingPage.locator('#search').inputValue(),'route-state');
   await routingPage.goBack();
   await routingPage.locator('#gather-section').waitFor({state:'visible'});
   await routingPage.goForward();
   await routingPage.locator('#combat-section').waitFor({state:'visible'});
   assert.equal(await routingPage.locator('#search').inputValue(),'route-state');

   const missing='/release-unknown-page/nested/?unused=1#anchor';
   const response=await routingPage.goto(new URL(missing,base).href);
   assert.equal(response.status(),404);
   assert.equal(routingPage.url(),new URL(missing,base).href);
   await routingPage.getByRole('heading',{name:'404 · 页面未找到'}).waitFor({state:'visible'});
   assert.ok(await routingPage.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
   await routingPage.keyboard.press('Tab');
   const recovery=routingPage.getByRole('link',{name:/返回实验室首页/});
   assert.ok(await recovery.evaluate(link=>link===document.activeElement));
   await routingPage.keyboard.press('Enter');
   await routingPage.locator('#combat-section').waitFor({state:'visible'});
   assert.equal(routingPage.url(),new URL('/combat',base).href);

   const historyPath='/release-unknown-history?unused=1#anchor',historyUrl=new URL(historyPath,base).href;
   await routingPage.evaluate(path=>{
    history.pushState(null,'',path);
    history.pushState(null,'','/combat');
   },historyPath);
   const historyResponse=routingPage.waitForResponse(response=>response.url()===historyUrl.split('#')[0]&&response.request().isNavigationRequest());
   await routingPage.goBack();
   assert.equal((await historyResponse).status(),404);
   await routingPage.getByRole('heading',{name:'404 · 页面未找到'}).waitFor({state:'visible'});
   assert.equal(routingPage.url(),historyUrl);
   await routingPage.goForward();
   await routingPage.locator('#combat-section').waitFor({state:'visible'});
   results.routing={home:true,navigation:true,notFound:true,history:true};
  }finally{await routingPage.close();}
  await page.goto(new URL('/combat',base).href,{waitUntil:'networkidle'});
  for(const width of [1280,390])for(const language of ['zh','en']){
   await page.setViewportSize({width,height:900});await page.selectOption('#language',language);
   for(const id of pages){
    if(['debug','dungeon','usage'].includes(id)){await page.goto(new URL('/'+id,base).href,{waitUntil:'networkidle'});await page.selectOption('#language',language);}
    else await page.locator(`#${id}-nav`).click();
    await page.locator(`#${id}-section`).waitFor({state:'visible'});
    if(id==='boss-feed')await page.locator('#boss-feed-comparison-title').waitFor();
    if(id==='debug'){
     await page.locator('#debug-export-config').waitFor();
     assert.equal(await page.locator('#debug-section input[type=file]').count(),0);
    }
    if(id==='dungeon'){
     assert.equal(await page.locator('.section-nav a[href="/dungeon"]').count(),0);
     await verifyDungeonEmptyResults(page,language);
     if(width===1280&&language==='zh')assert.equal(await page.locator('#dungeon-runs').inputValue(),'100');
     assert.equal(await page.locator('[data-dungeon-member]').count(),5);
     if(language==='zh')await verifyDungeonChinese(page);
     await page.locator('[data-dungeon-member="3"]').click();
     assert.equal(await page.locator('[data-dungeon-field="path"] option[value="smith"]').evaluate(option=>option.disabled),true);
     await page.selectOption('[data-dungeon-field="path"]','alchemist');
     assert.equal(await page.locator('[data-dungeon-gear="gear.flask.id"]').count(),1);
     await page.selectOption('[data-dungeon-field="path"]','quartermaster');
     await page.fill('[data-dungeon-field="runs"]','10');
     await page.locator('#dungeon-start').click();
     await page.locator('#dungeon-outcome .stat').first().waitFor();
     await page.waitForFunction(()=>document.querySelector('#dungeon-progress-text').textContent.includes('10 / 10'));
     assert.equal(await page.locator('#dungeon-outcome .stat').count(),3);
     assert.equal(await page.locator('.dungeon-observation-table').count(),3);
     assert.equal(await page.getByRole('table',{name:language==='zh'?'战斗贡献':'Fighter contributions'}).locator('tbody tr').count(),3);
     assert.equal(await page.getByRole('table',{name:language==='zh'?'后勤贡献':'Skiller contributions'}).locator('tbody tr').count(),2);
     await page.getByText(language==='zh'?'战斗成员全倒':'All fighters down',{exact:true}).first().waitFor();
     if(language==='zh')assert.doesNotMatch(await page.locator('#dungeon-outcome').innerText(),/[A-Za-z]/);
    }
    if(id==='usage'){
     assert.equal(await page.locator('.section-nav a[href="/usage"]').count(),0);
     await page.locator('#usage-token').fill('usage-test-key');
     await page.locator('#usage-login button').click();
     await page.locator('#usage-data').waitFor();
     assert.deepEqual(await page.locator('#usage-data [data-count]').allTextContents(),['1','2','3','4','5','6']);
     await page.locator('#usage-name').fill('Alice');
     await page.locator('#usage-search button').click();
     await page.locator('#usage-more').click();
     await page.locator('#usage-table tbody tr').nth(1).waitFor();
     assert.equal(await page.locator('#usage-table tbody tr').count(),2);
    }
    await settle();
    assert.equal(new URL(page.url()).pathname,'/'+id,'Navigation did not preserve path');
    assert.equal(await page.locator('.beta').textContent(),version,'UI version mismatch');
    assert.equal(await page.locator('html').getAttribute('lang'),language==='zh'?'zh-CN':'en','Language mismatch');
    const layout=await page.evaluate(id=>{
     const root=document.documentElement,section=document.getElementById(id+'-section');
     const left=section.querySelector('[data-scroll-column$="-config"]'),right=section.querySelector('[data-scroll-column$="-information"]');
     const build=section.querySelector('.character-build');
     let characterLayout=null;
     if(build&&['combat','gather','craft'].includes(id)){
      const rect=selector=>section.querySelector(selector).getBoundingClientRect();
      const panel=build.getBoundingClientRect();
      const simulation=rect('.simulation-config'),results=rect('.results');
      const leftBounds=left.getBoundingClientRect();
      characterLayout={
       ordered:rect('.stats').bottom<=panel.top&&panel.bottom<=rect('.enemies').top,
       fillsResults:Math.abs(panel.left-results.left)<1&&Math.abs(panel.width-build.parentElement.clientWidth)<1,
       sidebar:leftBounds.right<=results.left&&Math.abs(leftBounds.top-results.top)<1,
       stacked:results.top>=leftBounds.bottom&&Math.abs(leftBounds.right-panel.right)<1&&Math.abs(results.left-panel.left)<1,
       connectionAbove:rect('.script-connection').bottom<=simulation.top&&left.querySelectorAll('[data-script-connection]').length===1,
       fixedPanels:[build,...left.children].every(element=>!element.matches('details')&&!element.querySelector(':scope > summary')),
       importOrder:rect('.character-build .character-update-options').right<rect('.character-import-action').left,
       resetOnRight:Math.abs(rect('.character-build-reset').right-rect('.character-build-heading').right)<1,
       equipment:build.querySelectorAll('.character-equipment .gear-row').length,
       pairs:[...build.querySelectorAll('.character-skill')].every(pair=>pair.querySelector('button').getBoundingClientRect().right<pair.querySelector('input').getBoundingClientRect().left)
      };
     }
     return {width:root.scrollWidth,viewport:innerWidth,split:document.getElementById('app').classList.contains('split-scroll'),bodyHeight:root.scrollHeight,height:innerHeight,leftOverflow:left?getComputedStyle(left).overflowY:null,rightOverflow:right?getComputedStyle(right).overflowY:null,rightBelow:left&&right?right.getBoundingClientRect().top>=left.getBoundingClientRect().bottom-1:null,footerInRight:right?right.contains(document.querySelector('.project-footer')):false,characterLayout};
    },id);
    assert.ok(layout.width<=width,`${id} ${language} ${width}: horizontal overflow`);
    const configured=['combat','gather','craft','boss-feed','enhance','mastery','dungeon'].includes(id);
    if(configured&&width>740){assert.equal(layout.split,true);assert.equal(layout.leftOverflow,'auto');assert.equal(layout.rightOverflow,'auto');assert.equal(layout.footerInRight,true);assert.ok(layout.bodyHeight<=layout.height+1,'Desktop body should not scroll');}
    else if(configured){assert.notEqual(layout.leftOverflow,'auto');assert.notEqual(layout.rightOverflow,'auto');assert.equal(layout.rightBelow,true,'Mobile columns overlap');}
    else assert.equal(layout.split,false,`${id} should use normal scrolling`);
    if(['combat','gather','craft'].includes(id)){
     const build=layout.characterLayout;
     assert.ok(build.ordered&&build.fillsResults&&build.connectionAbove&&build.fixedPanels&&build.importOrder&&build.resetOnRight&&build.pairs,`${id}: character configuration alignment`);
     assert.ok(width>740?build.sidebar:build.stacked,`${id}: simulation configuration placement`);
     assert.equal(build.equipment,{combat:9,gather:11,craft:10}[id]);
    }
    if(configured&&width>740){
     const left=page.locator(`[data-scroll-column="${id}-config"]`),right=page.locator(`[data-scroll-column="${id}-information"]`);
     await left.locator('details').evaluateAll(es=>es.forEach(e=>e.open=true));await settle();
     await left.evaluate(e=>e.scrollTop=0);await right.evaluate(e=>e.scrollTop=0);
     const scrollable=await left.evaluate(e=>e.scrollHeight>e.clientHeight);
     await left.focus();
     if(scrollable)await left.evaluate(e=>{e.dataset.releaseKeyEnded='false';e.addEventListener('scrollend',()=>{e.dataset.releaseKeyEnded='true';},{once:true});});
     await page.keyboard.press('PageDown');
     if(scrollable){await page.waitForFunction(id=>document.querySelector(`[data-scroll-column="${id}-config"]`).dataset.releaseKeyEnded==='true',id);await left.evaluate(e=>{delete e.dataset.releaseKeyEnded;});}
     if(scrollable)await page.waitForFunction(id=>document.querySelector(`[data-scroll-column="${id}-config"]`).scrollTop>0,id);
     assert.equal(await right.evaluate(e=>e.scrollTop),0,'Left keyboard scroll affected right column');
     await left.evaluate(e=>e.scrollTop=e.scrollHeight);await left.hover();await page.mouse.wheel(0,1000);await settle();
     assert.equal(await right.evaluate(e=>e.scrollTop),0,'Wheel boundary affected right column');assert.equal(await page.evaluate(()=>scrollY),0,'Wheel boundary moved desktop body');
     await right.hover();await right.focus();
     // Import status can add a line after End. Retry only for changed geometry.
     let atBottom=false;
     for(let attempt=0;attempt<3&&!atBottom;attempt++){
      const size=await right.evaluate(e=>({height:e.scrollHeight,client:e.clientHeight}));
      const needsScroll=await right.evaluate(e=>Math.abs(e.scrollTop-Math.max(0,e.scrollHeight-e.clientHeight))>1);
      if(needsScroll)await right.evaluate(e=>{e.dataset.releaseKeyEnded='false';e.addEventListener('scrollend',()=>{e.dataset.releaseKeyEnded='true';},{once:true});});
      await page.keyboard.press('End');
      if(needsScroll){await page.waitForFunction(id=>document.querySelector(`[data-scroll-column="${id}-information"]`).dataset.releaseKeyEnded==='true',id);await right.evaluate(e=>{delete e.dataset.releaseKeyEnded;});}
      await page.waitForFunction(({id,size})=>{const e=document.querySelector(`[data-scroll-column="${id}-information"]`);return Math.abs(e.scrollTop-Math.max(0,e.scrollHeight-e.clientHeight))<=1||e.scrollHeight!==size.height||e.clientHeight!==size.client;},{id,size});
      atBottom=await right.evaluate(e=>Math.abs(e.scrollTop-Math.max(0,e.scrollHeight-e.clientHeight))<=1);
     }
     assert.ok(atBottom,`${id}: keyboard End did not reach the column bottom`);
     assert.ok(await page.locator('.project-footer').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight+1),'Footer is not reachable');
     // Switching away/back and redrawing language must retain column positions.
     const requestedTop=await right.evaluate(e=>{
      const target=Math.min(120,(e.scrollHeight-e.clientHeight)/2);
      e.dataset.releaseScrollEnded=String(Math.abs(e.scrollTop-target)<=1);
      e.addEventListener('scrollend',()=>{e.dataset.releaseScrollEnded='true';},{once:true});
      e.scrollTop=target;return target;
     });
     // Wait for the native input animation to end, not a transient target crossing.
     await page.waitForFunction(({id,target})=>{const e=document.querySelector(`[data-scroll-column="${id}-information"]`);return e.dataset.releaseScrollEnded==='true'&&Math.abs(e.scrollTop-target)<=1;},{id,target:requestedTop});
     await right.evaluate(e=>{delete e.dataset.releaseScrollEnded;});await settle();
     const before=await right.evaluate(e=>e.scrollTop);const other=id==='combat'?'enhance':'combat';
     await page.locator(`#${other}-nav`).click();
     if(id==='dungeon')await page.goBack();else await page.locator(`#${id}-nav`).click();
     await settle();
     assert.ok(Math.abs(await right.evaluate(e=>e.scrollTop)-before)<=1,`Page switch lost scroll position: ${id}, before ${before}, after ${await right.evaluate(e=>e.scrollTop)}`);
     await page.selectOption('#language',language==='zh'?'en':'zh');await page.selectOption('#language',language);await settle();
     assert.ok(Math.abs(await right.evaluate(e=>e.scrollTop)-before)<=1,'Language redraw lost scroll position');
    }
    const screenshot=`${id}-${language}-${width}.png`;await page.screenshot({path:path.join(screenshots,screenshot),fullPage:true});
    results.cases.push({page:id,language,width,status:'passed',layout,screenshot:'screenshots/'+screenshot});
   }
   await page.locator('#combat-nav').click();
   assert.equal(await page.locator('#world-bosses').count(),0);
   await page.waitForFunction(count=>document.querySelectorAll('#rows tr[data-enemy]').length===count&&document.querySelector('#simulation-status').hidden&&!document.querySelector('#rows .pending'),game.monsters.length,{timeout:180000});
   const failed=await page.locator('#rows').innerText();assert.ok(!/Simulation failed|模拟失败/.test(failed),'Combat row failed');
   assert.equal(await page.locator('#rows tr[data-enemy]').count(),game.monsters.length);
   results.combat.push({language,width,targets:game.monsters.length,status:'passed'});
  }
  await verifyDungeonLifecycle(page,base);
  results.dungeonLifecycle='passed';
  await verifyDungeonPartyImport(page,base);
  results.dungeonPartyImport='passed';
  await page.goto(new URL('/usage/',base).href,{waitUntil:'networkidle'});
  assert.equal(new URL(page.url()).pathname,'/usage/');
  assert.ok(await page.locator('#usage-data').isHidden());
  await page.locator('#usage-token').fill('usage-test-key');
  await page.locator('#usage-login button').click();
  await page.locator('#usage-name').fill('Missing');
  await page.locator('#usage-search button').click();
  await page.locator('#usage-empty').waitFor();
  await page.locator('#usage-lock').click();
  assert.ok(await page.locator('#usage-data').isHidden());
  assert.equal(results.cases.length,pages.length*4);assert.deepEqual(results.errors,[],'Browser warnings/errors');
  return {cases:results.cases.length,routing:results.routing,combatTargets:game.monsters.length,browser:results.browser,executablePath,analytics:results.analytics};
 }catch(error){results.failure=error.message;results.failureLayout=await page.evaluate(()=>({active:document.activeElement?.outerHTML.slice(0,300),columns:[...document.querySelectorAll('[data-scroll-column]')].filter(e=>!e.closest('[hidden]')).map(e=>({column:e.dataset.scrollColumn,top:e.scrollTop,height:e.scrollHeight,client:e.clientHeight}))})).catch(()=>null);await page.screenshot({path:path.join(directory,'browser-failure.png'),fullPage:true}).catch(e=>results.errors.push({type:'screenshot',message:e.message}));throw error;}
 finally{await json(path.join(directory,'browser.json'),results);await browser.close();}
}
