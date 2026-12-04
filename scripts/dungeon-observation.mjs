// This function is embedded in the generated Worker. Keep dependencies local.
export function createDungeonObservation(entries){
 const members=Object.fromEntries(entries.map(({p})=>[p.id,{
  dealt:0,taken:0,meals:0,foodUsed:0,supplyTriggers:0,supplyUsed:0,foodGiven:0,rolls:0,effective:0,activeTicks:0,entryFee:0,consumables:{},brewTicks:{},elapsedTicks:0
 }]));
 const campByPath=Object.fromEntries(entries.filter(({p})=>p.depths.campPath)
  .map(({p})=>[p.depths.campPath,members[p.id]]));
 const alchemist=entries.find(({p})=>p.depths.campPath==='alchemist')?.p.id;
 const failures=new Map(),consumables={};
 function consume(memberId,itemId,qty=1){
  if(qty)sample.costs.push([memberId,itemId,qty]);
 }
 let fightTicks=0,elapsedTicks=0,relics=0,sample;
 return {
  begin(){
   sample={failure:null,firstDownByLevel:new Map(),costs:[],brews:[]};
  },
  consume,
  drinkBrew(id,itemId){
   consume(id,itemId);
   sample.brews.push([id,itemId]);
  },
  entryFee(id,fee){sample.costs.push([id,null,fee]);},
  coverage(running){
   for(const effect of running)campByPath[effect.path].activeTicks++;
  },
  food(id,events,start,received){
   const member=members[id];
   for(let i=start;i<events.length;i++){
    const event=events[i];
    if(event.kind!=='ate')continue;
    member.meals++;
    if(!event.kept){
     member.foodUsed++;
     if(!(received?.[event.itemId]>0))consume(id,event.itemId);
    }
   }
  },
  signatureSupply(id,itemId,qty){
   const member=members[id];
   member.supplyTriggers++;
   member.supplyUsed+=qty;
   consume(id,itemId,qty);
  },
  transferFood(id,itemId,qty){
   members[id].foodGiven+=qty;
   consume(id,itemId,qty);
  },
  events(events){
   for(const event of events){
    if(event.kind==='campMade'){
     const member=members[event.id];
     member.rolls++;
     if(event.path!=='alchemist'&&event.did!=='wasted'){
      member.effective++;
      if(event.from!==undefined&&event.r>event.from&&alchemist!==undefined)members[alchemist].effective++;
     }
    }
   }
  },
  down(level,id){
   if(!sample.firstDownByLevel.has(level))sample.firstDownByLevel.set(level,id);
  },
  fail(reason,level,foe=null){
   sample.failure={reason,level,foe};
  },
  finish(run,ticks,earnedRelics){
   relics+=earnedRelics;
   for(const [id,itemId,qty] of sample.costs){
    const member=members[id];
    if(itemId===null)member.entryFee+=qty;
    else{
     member.consumables[itemId]=(member.consumables[itemId]??0)+qty;
     consumables[itemId]=(consumables[itemId]??0)+qty;
    }
   }
   for(const [id,itemId] of sample.brews){
    const {brewTicks}=members[id];
    brewTicks[itemId]=(brewTicks[itemId]??0)+ticks;
   }
   for(const {id} of run.members??[])members[id].elapsedTicks+=ticks;
   elapsedTicks+=ticks;
   fightTicks+=run.tally?.fought??0;
   for(const [id,member] of Object.entries(members)){
    member.dealt+=run.tally?.dealt[id]??0;
    member.taken+=run.tally?.taken[id]??0;
   }
   if(!sample.failure)return;
   const {reason,level,foe}=sample.failure;
   const firstDown=sample.firstDownByLevel.get(level);
   const key=JSON.stringify([reason,level,foe]);
   const failure=failures.get(key)??{reason,level,foe,count:0,firstDownCounts:{}};
   failure.count++;
   if(firstDown!==undefined)failure.firstDownCounts[firstDown]=(failure.firstDownCounts[firstDown]??0)+1;
   failures.set(key,failure);
  },
  result(){
   return {members,fightTicks,elapsedTicks,relics,consumables,failures:[...failures.values()]};
  }
 };
}

export function instrumentDungeonWorker(source){
 // Source digest is checked by extract.mjs. Each insertion must match one exact site.
 const hooks=[
  ['"use strict";','"use strict";let observe;'],
  ['if(!e.members.some(on)){Ga(e,n,o,!1);return}',
   'if(!e.members.some(on)){observe.fail("allFightersDown",a.level);Ga(e,n,o,!1);return}'],
  ['if(++a.fightTicks>xa){Ga(e,n,o,!1);return}',
   'if(++a.fightTicks>xa){observe.fail("fightTimeout",a.level,I.fight.name);Ga(e,n,o,!1);return}'],
  [',e.camp&&(e4()?!d.held:d.fought)&&tO(e.camp);const c=e.sigFx?.broken;d.fought&&c&&--c.left<=0&&(e.sigFx.broken=null);const u=e.run;(a||u!==null&&e.over===null&&Ft(u))&&r.fought++',
   `;
// tO replaces the running list on expiry, so use the list before advancing timers.
const running=e.camp?.running;
e.camp&&(e4()?!d.held:d.fought)&&tO(e.camp);const c=e.sigFx?.broken;d.fought&&c&&--c.left<=0&&(e.sigFx.broken=null);const u=e.run;
if(a||u!==null&&e.over===null&&Ft(u)){r.fought++;if(running?.length)observe.coverage(running);}`],
  ['A.p.hp<=0&&(A.down=!0,o.push({kind:"partyMemberDown",id:A.id}))',
   'A.p.hp<=0&&(A.down=!0,observe.down(a.level,A.id),o.push({kind:"partyMemberDown",id:A.id}))'],
  ['e.members.some(on)||Ga(e,n,o,!1)}function bF',
   'e.members.some(on)||(observe.fail("allFightersDown",a.level,I.fight.name),Ga(e,n,o,!1))}function bF'],
  ['cr(e.p,t,n===null?1:n.heal,i,o);let a=!1',
   'cr(e.p,t,n===null?1:n.heal,i,o);observe.food(e.id,t,r,n===null?null:e.got);let a=!1'],
  // Passive eating can top up food through an event list local to the native tick.
  ['ko(l.p,d,1),Me(t.p,d,1),l.gave=',
   'const qty=ko(l.p,d,1);Me(t.p,d,1),observe.transferFood(l.id,d,qty),l.gave='],
  ['delete e.depths.charged,yd(e,jn(o.level),"depthsFee");',
   'delete e.depths.charged;const fee=jn(o.level);if(yd(e,fee,"depthsFee"))observe.entryFee(e.id,fee);'],
  ['Vk(e,s),fI(e,s,t),o.push(s)','Vk(e,s),observe.drinkBrew(e.id,s),fI(e,s,t),o.push(s)'],
  ['Vk(e,i),e.brews[uo]=t+or(H(i)).ticks','Vk(e,i),observe.consume(e.id,i),e.brews[uo]=t+or(H(i)).ticks'],
  ['ko(e,i.itemId,1),o|=i.bit','observe.consume(e.id,i.itemId,ko(e,i.itemId,1)),o|=i.bit'],
  ['c>0&&ie(J5^e.id^(e.run?.start??0),t.id,l.landed)<c||ko(t.p,d,Be.perFire),l.fired++',
   'observe.signatureSupply(t.id,d,c>0&&ie(J5^e.id^(e.run?.start??0),t.id,l.landed)<c?0:ko(t.p,d,Be.perFire)),l.fired++'],
  ['ko(o.p,un[n],1),t.push(n)','observe.consume(o.id,un[n],ko(o.p,un[n],1)),t.push(n)'],
  ['function UF(e,t,n,o,i,s){','function UF(e,t,n,o,i,s,batchSeed){'],
  ['hF(l,r,o,i),l.run.seed=zF(s);const c=[];for(let u=o+1;l.over===null&&u<o+2e6;u++)c.length=0,mF(l,r,u,c);return l',
   `hF(l,r,o,i);
const nativeSeed=zF(s);
l.run.seed=batchSeed===0?nativeSeed:W(nativeSeed,batchSeed,WF);
const c=[];
let u=o+1;
for(;l.over===null&&u<o+2e6;u++){
 c.length=0;mF(l,r,u,c);
 if(c.length)observe.events(c);
}
if(l.over===null){
 const run=l.run,step=run.open?.[0]?.step;
 const foe=step===undefined?null:Di(run.level,run.seed)[step];
 observe.fail("simulationLimit",run.level,foe?Vi(run.level,foe,run.foeMult).fight.name:null);
 // The native cycle tally requires an end tick even at the simulation limit.
 l.over={cleared:false,tick:u-1};
}
// Match the native chest tally's cleared levels and reuse the repeat-clear relic reward.
let relics=0;
for(const member of l.members){
 for(let level=l.run.from??l.level;level<=(member.upTo??0);level++)relics+=t9(level);
}
observe.finish(l,(l.over?.tick??u-1)-o,relics);
return l`],
  ['function*ZF(e,t,n,o,i,s){let r=ob();for(let a=0;a<s;a++){const l=UF(e,t,n,o,i,a);if(!l)return;r=KF(r,l),yield r}}',
   `function*ZF(e,t,n,o,i,s,report,batchSeed){
 let r=ob();
 for(let a=0;a<s;a++){
  observe=report;report.begin();
  let l;
  try{l=UF(e,t,n,o,i,a,batchSeed);}finally{observe=null;}
  if(!l)return;
  r=KF(r,l);yield r;
 }
}`],
  ['async function VF(e){let t=0;for(const n of ZF(e.members,YF,e.level,e.tick,e.camp,e.runs)){if(e.job!==as)return;t=n.runs,self.postMessage({job:e.job,tally:n,done:n.runs>=e.runs}),await new Promise(o=>setTimeout(o,0))}e.job===as&&t===0&&self.postMessage({job:e.job,tally:ob(),done:!0})}',
   `async function VF(e){
 const report=createDungeonObservation(e.members),largeBatch=e.runs>100;
 const context=e.windows?.length?{...YF,windows:e.windows}:YF;
 let lastMessage=-Infinity,lastYield=Date.now(),lastTally=null;
 for(const tally of ZF(e.members,context,e.level,e.tick,e.camp,e.runs,report,e.seed??0)){
  if(e.job!==as)return;
  lastTally=tally;
  const done=tally.runs>=e.runs,now=Date.now();
  if(!largeBatch||done||now-lastMessage>=100){
   self.postMessage({job:e.job,tally,observation:report.result(),done});
   lastMessage=now;
  }
  if(done)return;
  if(!largeBatch||now-lastYield>=16){
   await new Promise(resolve=>setTimeout(resolve,0));
   if(e.job!==as)return;
   lastYield=Date.now();
  }
 }
 if(e.job===as)self.postMessage({job:e.job,tally:lastTally??ob(),observation:lastTally?report.result():undefined,done:true});
}`]
 ];
 let worker=source;
 for(const [from,to] of hooks){
  const offset=worker.indexOf(from);
  if(offset<0||worker.indexOf(from,offset+from.length)>=0)throw Error('Dungeon Worker observation site changed: '+from.slice(0,70));
  worker=worker.slice(0,offset)+to+worker.slice(offset+from.length);
 }
 const observationSource=createDungeonObservation.toString().replaceAll('\r\n','\n');
 return '// GENERATED from the reviewed dungeon Worker. Do not edit.\n'+observationSource+'\n'+worker;
}
