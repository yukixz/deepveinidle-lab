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
  ['if(!e.members.some(an)){ol(e,n,o,!1);return}',
   'if(!e.members.some(an)){observe.fail("allFightersDown",a.level);ol(e,n,o,!1);return}'],
  ['if(++a.fightTicks>Ba){ol(e,n,o,!1);return}',
   'if(++a.fightTicks>Ba){observe.fail("fightTimeout",a.level,w.fight.name);ol(e,n,o,!1);return}'],
  [',e.camp&&(P4()?!d.held:d.fought)&&oL(e.camp);const c=e.sigFx?.broken;d.fought&&c&&--c.left<=0&&(e.sigFx.broken=null);const u=e.run;(a||u!==null&&e.over===null&&Nt(u))&&r.fought++',
   `;
// The native timer replaces the running list on expiry. Capture the list before it advances.
const running=e.camp?.running;
e.camp&&(P4()?!d.held:d.fought)&&oL(e.camp);const c=e.sigFx?.broken;d.fought&&c&&--c.left<=0&&(e.sigFx.broken=null);const u=e.run;
if(a||u!==null&&e.over===null&&Nt(u)){r.fought++;if(running?.length)observe.coverage(running);}`],
  ['A.p.hp<=0&&(A.down=!0,o.push({kind:"partyMemberDown",id:A.id}))',
   'A.p.hp<=0&&(A.down=!0,observe.down(a.level,A.id),o.push({kind:"partyMemberDown",id:A.id}))'],
  ['e.members.some(an)||ol(e,n,o,!1)}function xD',
   'e.members.some(an)||(observe.fail("allFightersDown",a.level,w.fight.name),ol(e,n,o,!1))}function xD'],
  ['Ir(e.p,t,n===null?1:n.heal,s,o);let a=!1',
   'Ir(e.p,t,n===null?1:n.heal,s,o);observe.food(e.id,t,r,n===null?null:e.got);let a=!1'],
  // Passive eating can top up food through an event list local to the native tick.
  ['po(l.p,d,1),_e(t.p,d,1),l.gave=',
   'const qty=po(l.p,d,1);_e(t.p,d,1),observe.transferFood(l.id,d,qty),l.gave='],
  ['delete e.depths.charged,Dd(e,Kn(o.level),"depthsFee");',
   'delete e.depths.charged;const fee=Kn(o.level);if(Dd(e,fee,"depthsFee"))observe.entryFee(e.id,fee);'],
  ['A4(e,i),Lv(e,i,t),o.push(i)','A4(e,i),observe.drinkBrew(e.id,i),Lv(e,i,t),o.push(i)'],
  ['A4(e,s),e.brews[mo]=t+mr(H(s)).ticks','A4(e,s),observe.consume(e.id,s),e.brews[mo]=t+mr(H(s)).ticks'],
  ['po(e,s.itemId,1),o|=s.bit','observe.consume(e.id,s.itemId,po(e,s.itemId,1)),o|=s.bit'],
  ['c>0&&ie(V5^e.id^(e.run?.start??0),t.id,l.landed)<c||po(t.p,d,We.perFire),l.fired++',
   'observe.signatureSupply(t.id,d,c>0&&ie(V5^e.id^(e.run?.start??0),t.id,l.landed)<c?0:po(t.p,d,We.perFire)),l.fired++'],
  ['po(o.p,kn[n],1),t.push(n)','observe.consume(o.id,kn[n],po(o.p,kn[n],1)),t.push(n)'],
  ['function XD(e,t,n,o,s,i){','function XD(e,t,n,o,s,i,batchSeed){'],
  ['wD(l,r,o,s),l.run.seed=JD(i);const c=[];for(let u=o+1;l.over===null&&u<o+2e6;u++)c.length=0,ID(l,r,u,c);return l',
   `wD(l,r,o,s);
const nativeSeed=JD(i);
l.run.seed=batchSeed===0?nativeSeed:Z(nativeSeed,batchSeed,VD);
const c=[];
let u=o+1;
for(;l.over===null&&u<o+2e6;u++){
 c.length=0;ID(l,r,u,c);
 if(c.length)observe.events(c);
}
if(l.over===null){
 const run=l.run,step=run.open?.[0]?.step;
 const foe=step===undefined?null:Gs(run.level,run.seed)[step];
 observe.fail("simulationLimit",run.level,foe?ei(run.level,foe,run.foeMult).fight.name:null);
 // The native cycle tally requires an end tick even at the simulation limit.
 l.over={cleared:false,tick:u-1};
}
// Match the native chest tally's cleared levels and reuse the repeat-clear relic reward.
let relics=0;
for(const member of l.members){
 for(let level=l.run.from??l.level;level<=(member.upTo??0);level++)relics+=n9(level);
}
observe.finish(l,(l.over?.tick??u-1)-o,relics);
return l`],
  ['function*eH(e,t,n,o,s,i){let r=sy();for(let a=0;a<i;a++){const l=XD(e,t,n,o,s,a);if(!l)return;r=QD(r,l),yield r}}',
   `function*eH(e,t,n,o,s,i,report,batchSeed){
 let r=sy();
 for(let a=0;a<i;a++){
  observe=report;report.begin();
  let l;
  try{l=XD(e,t,n,o,s,a,batchSeed);}finally{observe=null;}
  if(!l)return;
  r=QD(r,l);yield r;
 }
}`],
  ['async function nH(e){let t=0;for(const n of eH(e.members,tH,e.level,e.tick,e.camp,e.runs)){if(e.job!==fi)return;t=n.runs,self.postMessage({job:e.job,tally:n,done:n.runs>=e.runs}),await new Promise(o=>setTimeout(o,0))}e.job===fi&&t===0&&self.postMessage({job:e.job,tally:sy(),done:!0})}',
   `async function nH(e){
 const report=createDungeonObservation(e.members),largeBatch=e.runs>100;
 const context=e.windows?.length?{...tH,windows:e.windows}:tH;
 let lastMessage=-Infinity,lastYield=Date.now(),lastTally=null;
 for(const tally of eH(e.members,context,e.level,e.tick,e.camp,e.runs,report,e.seed??0)){
  if(e.job!==fi)return;
  lastTally=tally;
  const done=tally.runs>=e.runs,now=Date.now();
  if(!largeBatch||done||now-lastMessage>=100){
   self.postMessage({job:e.job,tally,observation:report.result(),done});
   lastMessage=now;
  }
  if(done)return;
  if(!largeBatch||now-lastYield>=16){
   await new Promise(resolve=>setTimeout(resolve,0));
   if(e.job!==fi)return;
   lastYield=Date.now();
  }
 }
 if(e.job===fi)self.postMessage({job:e.job,tally:lastTally??sy(),observation:lastTally?report.result():undefined,done:true});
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
