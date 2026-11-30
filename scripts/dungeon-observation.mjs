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
     if(event.path!=='alchemist'&&event.did!=='wasted')member.effective++;
    }else if(event.kind==='partyGave'){
     members[event.from].foodGiven+=event.n;
    }
   }
  },
  alchemy(before,after){
   if(after>before&&alchemist!==undefined)members[alchemist].effective++;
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
  ['if(!e.members.some(Ze)){F1(e,n,a,!1);return}',
   'if(!e.members.some(Ze)){observe.fail("allFightersDown",r.level);F1(e,n,a,!1);return}'],
  ['if(++r.fightTicks>nk){F1(e,n,a,!1);return}',
   'if(++r.fightTicks>nk){observe.fail("fightTimeout",r.level,R.fight.name,e.foeHp);F1(e,n,a,!1);return}'],
  ['_.p.hp<=0&&(_.down=!0,a.push({kind:"partyMemberDown",id:_.id}))',
   '_.p.hp<=0&&(_.down=!0,observe.down(r.level,_.id,_.p.eatAt>0&&e1(_.p)===null),a.push({kind:"partyMemberDown",id:_.id}))'],
  ['e.members.some(Ze)||F1(e,n,a,!1)}function S7',
   'e.members.some(Ze)||(observe.fail("allFightersDown",r.level,R.fight.name,e.foeHp),F1(e,n,a,!1))}function S7'],
  ['sg(e.p,t,n===null?1:n.heal,o,a);let r=!1',
   'sg(e.p,t,n===null?1:n.heal,o,a);observe.food(e.id,t,s);let r=!1'],
  ['$9(e,c.path,h)?(s.push({kind:"campBurst"',
   '$9(e,c.path,h)?(m!==void 0&&observe.alchemy(m,h),s.push({kind:"campBurst"'],
  ['function P7(e,t,n,a,o,i){','function P7(e,t,n,a,o,i,batchSeed){'],
  ['w7(l,s,a,o),l.run.seed=F7(i);const c=[];for(let u=a+1;l.over===null&&u<a+2e6;u++)c.length=0,I7(l,s,u,c);return l',
   `w7(l,s,a,o);
const nativeSeed=F7(i);
l.run.seed=batchSeed===0?nativeSeed:U(nativeSeed,batchSeed,H7);
observe.permanent(l.members,tk(l.members),D1(l.members));
const c=[];
let u=a+1;
for(;l.over===null&&u<a+2e6;u++){
 c.length=0;I7(l,s,u,c);
 if(c.length)observe.events(c);
}
if(l.over===null){
 const run=l.run,step=run.open?.[0]?.step;
 const foe=step===undefined?null:lo(run.level,run.seed)[step];
 observe.fail("simulationLimit",run.level,foe?O2(run.level,foe,run.foeMult).fight.name:null,foe?l.foeHp:null);
}
observe.finish(l,(l.over?.tick??u-1)-a);
return l`],
  ['function*N7(e,t,n,a,o,i){let s=Y2();for(let r=0;r<i;r++){const l=P7(e,t,n,a,o,r);if(!l)return;s=B7(s,l),yield s}}',
   `function*N7(e,t,n,a,o,i,report,batchSeed){
 let s=Y2();
 for(let r=0;r<i;r++){
  observe=report;report.begin();
  let l;
  try{l=P7(e,t,n,a,o,r,batchSeed);}finally{observe=null;}
  if(!l)return;
  s=B7(s,l);yield s;
 }
}`],
  ['async function G7(e){let t=0;for(const n of N7(e.members,z7,e.level,e.tick,e.camp,e.runs)){if(e.job!==xn)return;t=n.runs,self.postMessage({job:e.job,tally:n,done:n.runs>=e.runs}),await new Promise(a=>setTimeout(a,0))}e.job===xn&&t===0&&self.postMessage({job:e.job,tally:Y2(),done:!0})}',
   `async function G7(e){
 const report=createDungeonObservation(e.members),largeBatch=e.runs>100;
 let lastMessage=-Infinity,lastYield=Date.now(),lastTally=null;
 for(const tally of N7(e.members,z7,e.level,e.tick,e.camp,e.runs,report,e.seed??0)){
  if(e.job!==xn)return;
  lastTally=tally;
  const done=tally.runs>=e.runs,now=Date.now();
  if(!largeBatch||done||now-lastMessage>=100){
   self.postMessage({job:e.job,tally,observation:report.result(),done});
   lastMessage=now;
  }
  if(done)return;
  if(!largeBatch||now-lastYield>=16){
   await new Promise(resolve=>setTimeout(resolve,0));
   if(e.job!==xn)return;
   lastYield=Date.now();
  }
 }
 if(e.job===xn)self.postMessage({job:e.job,tally:lastTally??Y2(),observation:lastTally?report.result():undefined,done:true});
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
