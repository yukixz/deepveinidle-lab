import {escapeCharacterText as esc} from './character-build.js';
import {formatDropQuantity,formatUnitPrice} from './number-format.js';
import {baseItemId,packmasterCoatId} from './upstream.js';
import {isDungeonChestEarring} from './dungeon-economics.js';

export function dungeonItemLine(label,price,quantity,amount){
 return `<div class="dungeon-cost-item loot-line"><span>${label} <span class="dungeon-item-price">${price}</span></span><span>× ${quantity} = ${amount}</span></div>`;
}

export function dungeonProfitMarkup(chest,estimate,zoneLabel,language,itemLabel,detail){
 const text=(zh,en)=>language==='zh'?zh:en;
 const money=value=>value===null?'—':formatUnitPrice(value,language);
 const quantity=value=>formatDropQuantity(value,language);
 const warning=label=>`<span title="${label}" aria-label="${label}">⚠</span> `;
 const missing=text('缺价，金额仅含已定价项目','Missing prices. Amounts include priced items only.');
 const incomplete=text('利润估值不完整','Incomplete profit estimate');
 const priced=(value,hasMissing)=>(hasMissing?warning(missing):'')+money(value);
 const line=(label,value)=>`<div class="loot-line"><span>${label}</span><span>${value}</span></div>`;
 const itemLine=({id,quantity:count,price,amount})=>dungeonItemLine(
  (amount===null?warning(missing):'')+itemLabel(id),money(price),quantity(count),money(amount));
 const heading=text('全队收益','Team earnings');
 const columns=[text('收入/宝箱','Income/chest'),text('宝箱/天','Chests/day'),text('通层遗物/天','Clear relics/day'),
  text('成本/天','Cost/day'),text('收入/天','Income/day'),text('利润/天','Profit/day')];
 const chestRewards=text('开箱产出','Chest rewards'),pityReward=text('心脏保底','Guaranteed quarter heart');
 const other=[],earrings=[],coats=[];
 for(const item of chest.items){
  const group=isDungeonChestEarring(item.id)?earrings:baseItemId(item.id)===packmasterCoatId?coats:other;
  group.push(item);
 }
 const equipmentGroup=(key,label,drops)=>{
  if(!drops.length)return '';
  const subtotal=drops.reduce((sum,item)=>sum+(item.amount??0),0);
  return detail(`dungeon-income-${key}`,line(label,priced(subtotal,drops.some(item=>item.amount===null))),
   `<div class="activity-timing-breakdown">${drops.map(itemLine).join('')}</div>`);
 };
 const missingPity=chest.heartPity.amount===null;
 const incomePerChest=detail('dungeon-chest-income',priced(chest.income,chest.dropsMissing||missingPity),`<div class="activity-timing dungeon-income-details">
  ${line(chestRewards,priced(chest.dropIncome,chest.dropsMissing))}
  <div class="activity-timing-breakdown">
   ${line(text('开箱金币','Chest coins'),money(chest.coins))}
   ${other.map(itemLine).join('')}
   ${equipmentGroup('earrings',text('耳环','Earrings'),earrings)}
   ${equipmentGroup('coats',text('外套','Coats'),coats)}
  </div>
  ${line(pityReward,priced(chest.heartPity.amount,missingPity))}
  <div class="activity-timing-breakdown">${itemLine(chest.heartPity)}</div>
 </div>`);
 let dailyCells=`<td class="empty-results" colspan="${columns.length-1}">${text('暂无可估算的模拟样本。','No simulation samples to estimate yet.')}</td>`;
 if(estimate){
  const {entryFee,supplies,keys,relics,chests,chestIncome,heartPityIncome,chestMissing,pityMissing,cost,income,profit,costMissing,incomeMissing,supplyMissing}=estimate;
  const costBody=line(text('入场费','Entry fees'),money(entryFee))+
   line(text('物资成本','Supply cost'),priced(supplies,supplyMissing))+itemLine(keys);
  const relicsMissing=relics.amount===null;
  const relicCount=quantity(relics.quantity);
  const clearRelics=relics.quantity>0?detail('dungeon-clear-relics',
   (relicsMissing?warning(missing):'')+relicCount,itemLine(relics)):relicCount;
  const dailyIncomeBody=line(text('通层遗物','Clear relics'),priced(relics.amount,relicsMissing))+
   line(chestRewards,priced(chestIncome,chestMissing))+line(pityReward,priced(heartPityIncome,pityMissing));
  dailyCells=`<td>${quantity(chests)}</td><td>${clearRelics}</td>
   <td class="dungeon-daily-amount">${detail('dungeon-daily-cost',priced(cost,costMissing),costBody)}</td>
   <td class="dungeon-daily-amount">${detail('dungeon-daily-income',priced(income,incomeMissing),dailyIncomeBody)}</td>
   <td class="dungeon-daily-amount">${costMissing||incomeMissing?warning(incomplete):''}${money(profit)}</td>`;
 }
 return `<h3 id="dungeon-profit-table-title">${heading} · ${esc(zoneLabel)}</h3>
  <div class="table-scroll" id="dungeon-daily-scroll" tabindex="0" role="region" aria-labelledby="dungeon-profit-table-title">
  <table class="dungeon-profit-table" aria-labelledby="dungeon-profit-table-title">
   <thead><tr>${columns.map((label,index)=>`<th scope="col"${index>=3?' class="dungeon-daily-amount"':''}>${label}</th>`).join('')}</tr></thead>
   <tbody><tr><td>${incomePerChest}</td>${dailyCells}</tr></tbody>
  </table></div>
  <p class="table-note">${text('收入/宝箱直接按掉落表计算。每日开箱产出和心脏保底分别按单箱期望乘以预期宝箱数，假设打开全部宝箱。心脏保底按每 600 箱一份折算。',
   'Income per chest comes from the loot table. Daily chest rewards and the quarter-heart guarantee scale with the expected chest count. All chests are assumed opened, with one guaranteed quarter heart per 600 chests.')}</p>`;
}
