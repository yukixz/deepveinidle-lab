import {dungeonFoeNames,tickMs} from './upstream.js';
import {escapeCharacterText as esc} from './character-build.js';

const permanentEffect={
 quartermaster:['食物恢复','Food healing'],smith:['最大伤害','Max hit'],
 carpenter:['双倍伤害几率','Double damage chance'],herbalist:['伤害','Damage'],
 thief:['怪物命中降低','Monster accuracy reduction'],alchemist:['药剂效果','Elixir strength']
};

export function dungeonObservationMarkup(observation,members,language){
 const zh=language==='zh',text=(cn,en)=>zh?cn:en;
 const integer=value=>value.toLocaleString(zh?'zh-CN':'en');
 const decimal=value=>value.toLocaleString(zh?'zh-CN':'en',{maximumFractionDigits:1});
 const ratio=(part,total,scale=1,suffix='')=>total?decimal(part*scale/total)+suffix:'—';
 const stats=observation?.members??{};
 const fightSeconds=(observation?.fightTicks??0)*tickMs/1000;
 const runMinutes=(observation?.elapsedTicks??0)*tickMs/60000;
 const empty=text('暂无模拟结果','No simulation results yet');
 const name=id=>members[id-1]?.label??'—';

 function table(title,headers,rows,emptyMessage=empty){
  const body=rows.length?rows.map(([label,...cells])=>`<tr><th scope="row">${label}</th>${cells.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')
   :`<tr><td class="empty-results" colspan="${headers.length}">${emptyMessage}</td></tr>`;
  return `<div class="table-scroll"><table class="dungeon-observation-table" aria-label="${title}">
   <thead><tr>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead>
   <tbody>${body}</tbody>
  </table></div>`;
 }

 const fighterRows=members.flatMap(({label,role},index)=>{
  if(role==='camp'||!stats[index+1])return [];
  const {dealt,taken,meals,foodUsed}=stats[index+1];
  return [[esc(label),ratio(dealt,fightSeconds),integer(dealt),integer(taken),integer(meals),integer(foodUsed)]];
 });
 const campRows=members.flatMap(({label,role,path,route},index)=>{
  if(role!=='camp'||!stats[index+1])return [];
  const {rolls,effective,foodGiven,permanent}=stats[index+1];
  const fixed=text(...permanentEffect[path]);
  return [[esc(label),esc(route),`${fixed} +${decimal(permanent*100)}%`,integer(rolls),integer(effective),
   ratio(effective,runMinutes),ratio(effective,rolls,100,'%'),integer(foodGiven)]];
 });
 const reasons={
  allFightersDown:text('战斗成员全倒','All fighters down'),
  fightTimeout:text('单场战斗超时','Fight timed out'),
  simulationLimit:text('达到模拟上限','Simulation limit reached')
 };
 const failedRows=[...(observation?.failures??[])].sort((a,b)=>b.count-a.count||a.level-b.level).map(failure=>{
  const {reason,level,foe,count,latest}=failure;
  const diagnostics=[
   latest.firstDown!==null?text(`最先倒下：${name(latest.firstDown)}`,`First down: ${name(latest.firstDown)}`):'',
   latest.noFood.length?text(`倒下时无可用食物：${latest.noFood.map(name).join('、')}`,`No usable food when downed: ${latest.noFood.map(name).join(', ')}`):'',
   latest.foeHp!==null?text(`怪物剩余生命：${integer(latest.foeHp)}`,`Foe HP remaining: ${integer(latest.foeHp)}`):''
  ].filter(Boolean).map(esc).join('<br>');
  const foeName=foe?(zh?(dungeonFoeNames[foe]??foe):foe):'—';
  return [reasons[reason],integer(count),integer(level),esc(foeName),diagnostics||'—'];
 });

 const fighterTitle=text('战斗贡献','Fighter contributions');
 const campTitle=text('后勤贡献','Skiller contributions');
 const failureTitle=text('失败原因','Failure reasons');
 return `<div class="dungeon-observation">
  <h3>${fighterTitle}</h3>
  ${table(fighterTitle,[text('角色','Character'),text('秒伤','DPS'),text('总伤害','Damage dealt'),text('承受伤害','Damage taken'),
   text('进食次数','Meals eaten'),text('消耗份数','Food used')],fighterRows)}
  <h3>${campTitle}</h3>
  ${table(campTitle,[text('角色','Character'),text('后勤路线','Camp path'),text('常驻加成','Permanent bonus'),
   text('产出次数','Rolls'),text('有效次数','Effective'),text('有效次数/分钟','Effective per min'),
   text('有效比例','Effective rate'),text('补给份数','Food given')],campRows)}
  ${observation&&members.some(({path})=>path==='alchemist')?`<p class="micro">${text('炼金师的有效次数按实际提高队友加成品质的次数统计。','Alchemist effectiveness counts increases in another skiller’s boost rarity.')}</p>`:''}
  <h3>${failureTitle}</h3>
  ${table(failureTitle,[text('原因','Reason'),text('次数','Runs'),text('层数','Level'),text('交战怪物','Foe'),
   text('最近一次的线索','Latest observations')],failedRows,observation?text('暂无失败记录','No failures recorded'):empty)}
 </div>`;
}
