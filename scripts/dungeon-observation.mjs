// This function is embedded in the generated Worker. Keep dependencies local.
export function createDungeonObservation(entries){
 const members=Object.fromEntries(entries.map(({p})=>[p.id,{
  dealt:0,taken:0,meals:0,foodUsed:0,foodGiven:0,rolls:0,effective:0,permanent:0
 }]));
 const alchemist=entries.find(({p})=>p.depths.campPath==='alchemist')?.p.id;
 const failures=new Map();
 let fightTicks=0,elapsedTicks=0,sample;
 return {
  begin(){
   sample={failure:null,downByLevel:new Map()};
  },
  permanent(party,bonuses,elixir){
   for(const {id,camp} of party){
    if(camp)members[id].permanent=camp.path==='alchemist'?elixir-1:(bonuses[camp.path]??0);
   }
  },
  food(id,events,start){
   const member=members[id];
   for(let i=start;i<events.length;i++){
    const event=events[i];
    if(event.kind!=='ate')continue;
    member.meals++;
    if(!event.kept)member.foodUsed++;
   }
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
    }else if(event.kind==='partyGave'){
     members[event.from].foodGiven+=event.n;
    }
   }
  },
  down(level,id,noFood){
   const details=sample.downByLevel.get(level)??{firstDown:id,noFood:[]};
   if(noFood)details.noFood.push(id);
   sample.downByLevel.set(level,details);
  },
  fail(reason,level,foe=null,foeHp=null){
   sample.failure={reason,level,foe,foeHp};
  },
  finish(run,ticks){
   elapsedTicks+=ticks;
   fightTicks+=run.tally?.fought??0;
   for(const [id,member] of Object.entries(members)){
    member.dealt+=run.tally?.dealt[id]??0;
    member.taken+=run.tally?.taken[id]??0;
   }
   if(!sample.failure)return;
   const {reason,level,foe,foeHp}=sample.failure;
   const details=sample.downByLevel.get(level);
   const key=JSON.stringify([reason,level,foe]);
   failures.set(key,{reason,level,foe,count:(failures.get(key)?.count??0)+1,latest:{
    foeHp,firstDown:details?.firstDown??null,noFood:details?.noFood??[]
   }});
  },
  result(){
   return {members,fightTicks,elapsedTicks,failures:[...failures.values()]};
  }
 };
}

export function instrumentDungeonWorker(source){
 // Source digest is checked by extract.mjs. Each insertion must match one exact site.
 const hooks=[
  ['"use strict";','"use strict";let observe;'],
  ['if(!e.members.some(Xt)){Ma(e,n,o,!1);return}',
   'if(!e.members.some(Xt)){observe.fail("allFightersDown",a.level);Ma(e,n,o,!1);return}'],
  ['if(++a.fightTicks>ca){Ma(e,n,o,!1);return}',
   'if(++a.fightTicks>ca){observe.fail("fightTimeout",a.level,I.fight.name,e.foeHp);Ma(e,n,o,!1);return}'],
  ['A.p.hp<=0&&(A.down=!0,o.push({kind:"partyMemberDown",id:A.id}))',
   'A.p.hp<=0&&(A.down=!0,observe.down(a.level,A.id,A.p.eatAt>0&&mt(A.p)===null),o.push({kind:"partyMemberDown",id:A.id}))'],
  ['e.members.some(Xt)||Ma(e,n,o,!1)}function XL',
   'e.members.some(Xt)||(observe.fail("allFightersDown",a.level,I.fight.name,e.foeHp),Ma(e,n,o,!1))}function XL'],
  ['Js(e.p,t,n===null?1:n.heal,i,o);let a=!1',
   'Js(e.p,t,n===null?1:n.heal,i,o);observe.food(e.id,t,r);let a=!1'],
  ['function fC(e,t,n,o,i,s){','function fC(e,t,n,o,i,s,batchSeed){'],
  ['YL(l,r,o,i),l.run.seed=hC(s);const c=[];for(let u=o+1;l.over===null&&u<o+2e6;u++)c.length=0,VL(l,r,u,c);return l',
   `YL(l,r,o,i);
const nativeSeed=hC(s);
l.run.seed=batchSeed===0?nativeSeed:G(nativeSeed,batchSeed,uC);
observe.permanent(l.members,Nq(l.members),da(l.members));
const c=[];
let u=o+1;
for(;l.over===null&&u<o+2e6;u++){
 c.length=0;VL(l,r,u,c);
 if(c.length)observe.events(c);
}
if(l.over===null){
 const run=l.run,step=run.open?.[0]?.step;
 const foe=step===undefined?null:Ti(run.level,run.seed)[step];
 observe.fail("simulationLimit",run.level,foe?Di(run.level,foe,run.foeMult).fight.name:null,foe?l.foeHp:null);
 // The native cycle tally requires an end tick even at the simulation limit.
 l.over={cleared:false,tick:u-1};
}
observe.finish(l,(l.over?.tick??u-1)-o);
return l`],
  ['function*gC(e,t,n,o,i,s){let r=X4();for(let a=0;a<s;a++){const l=fC(e,t,n,o,i,a);if(!l)return;r=mC(r,l),yield r}}',
   `function*gC(e,t,n,o,i,s,report,batchSeed){
 let r=X4();
 for(let a=0;a<s;a++){
  observe=report;report.begin();
  let l;
  try{l=fC(e,t,n,o,i,a,batchSeed);}finally{observe=null;}
  if(!l)return;
  r=mC(r,l);yield r;
 }
}`],
  ['async function bC(e){let t=0;for(const n of gC(e.members,kC,e.level,e.tick,e.camp,e.runs)){if(e.job!==Yi)return;t=n.runs,self.postMessage({job:e.job,tally:n,done:n.runs>=e.runs}),await new Promise(o=>setTimeout(o,0))}e.job===Yi&&t===0&&self.postMessage({job:e.job,tally:X4(),done:!0})}',
   `async function bC(e){
 const report=createDungeonObservation(e.members),largeBatch=e.runs>100;
 let lastMessage=-Infinity,lastYield=Date.now(),lastTally=null;
 for(const tally of gC(e.members,kC,e.level,e.tick,e.camp,e.runs,report,e.seed??0)){
  if(e.job!==Yi)return;
  lastTally=tally;
  const done=tally.runs>=e.runs,now=Date.now();
  if(!largeBatch||done||now-lastMessage>=100){
   self.postMessage({job:e.job,tally,observation:report.result(),done});
   lastMessage=now;
  }
  if(done)return;
  if(!largeBatch||now-lastYield>=16){
   await new Promise(resolve=>setTimeout(resolve,0));
   if(e.job!==Yi)return;
   lastYield=Date.now();
  }
 }
 if(e.job===Yi)self.postMessage({job:e.job,tally:lastTally??X4(),observation:lastTally?report.result():undefined,done:true});
}`]
 ];
 let worker=source;
 for(const [from,to] of hooks){
  const offset=worker.indexOf(from);
  if(offset<0||worker.indexOf(from,offset+from.length)>=0)throw Error('Dungeon Worker observation site changed: '+from.slice(0,70));
  worker=worker.slice(0,offset)+to+worker.slice(offset+from.length);
 }
 return '// GENERATED from the reviewed dungeon Worker. Do not edit.\n'+createDungeonObservation.toString()+'\n'+worker;
}
