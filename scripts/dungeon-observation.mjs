// This function is embedded in the generated Worker. Keep dependencies local.
export function createDungeonObservation(entries){
 const members=Object.fromEntries(entries.map(({p})=>[p.id,{
  attempts:0,hits:0,dealt:0,taken:0,meals:0,foodUsed:0,supplyTriggers:0,supplyUsed:0,foodGiven:0,rolls:0,effective:0,activeTicks:0,entryFee:0,consumables:{},brewTicks:{},elapsedTicks:0
 }]));
 const campByPath=Object.fromEntries(entries.filter(({p})=>p.depths.campPath)
  .map(({p})=>[p.depths.campPath,members[p.id]]));
 const alchemist=entries.find(({p})=>p.depths.campPath==='alchemist')?.p.id;
 const failures=new Map(),consumables={},levelTicks=[];
 function consume(memberId,itemId,qty=1){
  if(qty)sample.costs.push([memberId,itemId,qty]);
 }
 let fightTicks=0,elapsedTicks=0,relics=0,sample;
 return {
  swing(id,damage){
   const member=members[id];
   member.attempts++;
   if(damage>0)member.hits++;
  },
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
  fail(reason,level){
   sample.failure={reason,level};
  },
  finish(run,ticks,earnedRelics){
   if(run.over?.cleared){
    let start=run.run.start;
    for(const [index,end] of [...(run.run.lvAt??[]),run.over.tick].entries()){
     levelTicks[index]=(levelTicks[index]??0)+(end-start);
     start=end;
    }
   }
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
   const {reason,level}=sample.failure;
   const firstDown=sample.firstDownByLevel.get(level);
   const key=JSON.stringify([reason,level]);
   const failure=failures.get(key)??{reason,level,count:0,firstDownCounts:{}};
   failure.count++;
   if(firstDown!==undefined)failure.firstDownCounts[firstDown]=(failure.firstDownCounts[firstDown]??0)+1;
   failures.set(key,failure);
  },
  result(){
   return {members,levelTicks,fightTicks,elapsedTicks,relics,consumables,failures:[...failures.values()]};
  }
 };
}

export function instrumentDungeonWorker(source){
 // Source digest is checked by extract.mjs. Each insertion must match one exact site.
 const hooks=[
  ['"use strict";','"use strict";let observe;'],
  // Native swung fires once per attack, including misses (zero damage).
  ['swung:(f,m,h)=>i?.swung?.(f,m,h)',
   'swung:(f,m,h)=>{observe.swing(f,m);return i?.swung?.(f,m,h)}'],
  ['if(!e.members.some(ln)){rl(e,n,o,!1);return}',
   'if(!e.members.some(ln)){observe.fail("allFightersDown",a.level);rl(e,n,o,!1);return}'],
  ['if(++a.fightTicks>ja){rl(e,n,o,!1);return}',
   'if(++a.fightTicks>ja){observe.fail("fightTimeout",a.level);rl(e,n,o,!1);return}'],
  [',e.camp&&(J4()?!d.held:d.fought)&&RL(e.camp);const c=e.sigFx?.broken;d.fought&&c&&--c.left<=0&&(e.sigFx.broken=null);const u=e.run;(a||u!==null&&e.over===null&&jt(u))&&r.fought++',
   `;
// The native timer replaces the running list on expiry. Capture the list before it advances.
const running=e.camp?.running;
e.camp&&(J4()?!d.held:d.fought)&&RL(e.camp);const c=e.sigFx?.broken;d.fought&&c&&--c.left<=0&&(e.sigFx.broken=null);const u=e.run;
if(a||u!==null&&e.over===null&&jt(u)){r.fought++;if(running?.length)observe.coverage(running);}`],
  ['A.p.hp<=0&&(A.down=!0,o.push({kind:"partyMemberDown",id:A.id}))',
   'A.p.hp<=0&&(A.down=!0,observe.down(a.level,A.id),o.push({kind:"partyMemberDown",id:A.id}))'],
  ['e.members.some(ln)||rl(e,n,o,!1)}function eH',
   'e.members.some(ln)||(observe.fail("allFightersDown",a.level),rl(e,n,o,!1))}function eH'],
  ['vr(e.p,t,n===null?1:n.heal,s,o);let a=!1',
   'vr(e.p,t,n===null?1:n.heal,s,o);observe.food(e.id,t,r,n===null?null:e.got);let a=!1'],
  // Passive eating can top up food through an event list local to the native tick.
  ['wo(l.p,d,1),qe(t.p,d,1),l.gave=',
   'const qty=wo(l.p,d,1);qe(t.p,d,1),observe.transferFood(l.id,d,qty),l.gave='],
  ['delete e.depths.charged,zd(e,Zn(o.level),"depthsFee");',
   'delete e.depths.charged;const fee=Zn(o.level);if(zd(e,fee,"depthsFee"))observe.entryFee(e.id,fee);'],
  ['K4(e,i),Yv(e,i,t),o.push(i)','K4(e,i),observe.drinkBrew(e.id,i),Yv(e,i,t),o.push(i)'],
  ['K4(e,s),e.brews[go]=t+gr(H(s)).ticks','K4(e,s),observe.consume(e.id,s),e.brews[go]=t+gr(H(s)).ticks'],
  ['wo(e,s.itemId,1),o|=s.bit','observe.consume(e.id,s.itemId,wo(e,s.itemId,1)),o|=s.bit'],
  ['c>0&&ie(hy^e.id^(e.run?.start??0),t.id,l.landed)<c||wo(t.p,d,Ue.perFire),l.fired++',
   'observe.signatureSupply(t.id,d,c>0&&ie(hy^e.id^(e.run?.start??0),t.id,l.landed)<c?0:wo(t.p,d,Ue.perFire)),l.fired++'],
  ['wo(o.p,yn[n],1),t.push(n)','observe.consume(o.id,yn[n],wo(o.p,yn[n],1)),t.push(n)'],
  ['function _H(e,t,n,o,s,i){','function _H(e,t,n,o,s,i,batchSeed){'],
  ['VD(l,r,o,s),l.run.seed=RH(i);const c=[];for(let u=o+1;l.over===null&&u<o+2e6;u++)c.length=0,JD(l,r,u,c);return l',
   `VD(l,r,o,s);
const nativeSeed=RH(i);
l.run.seed=batchSeed===0?nativeSeed:Z(nativeSeed,batchSeed,MH);
const c=[];
let u=o+1;
for(;l.over===null&&u<o+2e6;u++){
 c.length=0;JD(l,r,u,c);
 if(c.length)observe.events(c);
}
if(l.over===null){
 observe.fail("simulationLimit",l.run.level);
 // The native cycle tally requires an end tick even at the simulation limit.
 l.over={cleared:false,tick:u-1};
}
// Match the native chest tally's cleared levels and reuse the repeat-clear relic reward.
let relics=0;
for(const member of l.members){
 for(let level=l.run.from??l.level;level<=(member.upTo??0);level++)relics+=y9(level);
}
observe.finish(l,(l.over?.tick??u-1)-o,relics);
return l`],
  ['function*AH(e,t,n,o,s,i){let r=wy();for(let a=0;a<i;a++){const l=_H(e,t,n,o,s,a);if(!l)return;r=qH(r,l),yield r}}',
   `function*AH(e,t,n,o,s,i,report,batchSeed){
 let r=wy();
 for(let a=0;a<i;a++){
  observe=report;report.begin();
  let l;
  try{l=_H(e,t,n,o,s,a,batchSeed);}finally{observe=null;}
  if(!l)return;
  r=qH(r,l);yield r;
 }
}`],
  ['async function CH(e){let t=0;for(const n of AH(e.members,OH,e.level,e.tick,e.camp,e.runs)){if(e.job!==mi)return;t=n.runs,self.postMessage({job:e.job,tally:n,done:n.runs>=e.runs}),await new Promise(o=>setTimeout(o,0))}e.job===mi&&t===0&&self.postMessage({job:e.job,tally:wy(),done:!0})}',
   `async function CH(e){
 const report=createDungeonObservation(e.members),largeBatch=e.runs>100;
 const context=e.windows?.length?{...OH,windows:e.windows}:OH;
 let lastMessage=-Infinity,lastYield=Date.now(),lastTally=null;
 for(const tally of AH(e.members,context,e.level,e.tick,e.camp,e.runs,report,e.seed??0)){
  if(e.job!==mi)return;
  lastTally=tally;
  const done=tally.runs>=e.runs,now=Date.now();
  if(!largeBatch||done||now-lastMessage>=100){
   self.postMessage({job:e.job,tally,observation:report.result(),done});
   lastMessage=now;
  }
  if(done)return;
  if(!largeBatch||now-lastYield>=16){
   await new Promise(resolve=>setTimeout(resolve,0));
   if(e.job!==mi)return;
   lastYield=Date.now();
  }
 }
 if(e.job===mi)self.postMessage({job:e.job,tally:lastTally??wy(),observation:lastTally?report.result():undefined,done:true});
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
