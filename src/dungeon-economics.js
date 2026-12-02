import * as game from './upstream.js';
import {valueItems} from './item-prices.js';
import {selectedUnitPrice} from './page-prices.js';

const lootByZone=new Map();

export function dungeonChestExpectation(zone){
 if(lootByZone.has(zone.id))return lootByZone.get(zone.id);
 const items={};
 let coins=0;
 for(const drop of game.dungeonChestLoot(zone,true)){
  if('coins' in drop){
   coins+=(drop.coins+(drop.upTo??drop.coins))/2*drop.chance;
   continue;
  }
  if(!('itemId' in drop)||game.isPet(drop.itemId))continue;
  const chance=drop.itemId===zone.quarterHeart
   ?drop.chance/(1-(1-drop.chance)**game.dungeonChestQuarterGuarantee):drop.chance;
  const qty=(drop.qty+(drop.upTo??drop.qty))/2*chance;
  if(drop.anyEarring||drop.itemId===game.packmasterCoatId){
   const bases=drop.anyEarring?Object.values(game.earringIds):[drop.itemId];
   for(const id of bases)game.dungeonChestGearRarity.forEach((probability,index)=>{
    items[game.withRarity(id,index+1)]=qty*probability/bases.length;
   });
  }else items[drop.itemId]=qty;
 }
 const result={coins,items};
 lootByZone.set(zone.id,result);
 return result;
}

export function dungeonEconomics(zone,tally,observation,campDrinks,snapshot){
 if(!tally?.cycleTicks||!observation)return null;
 const hours=tally.cycleTicks*game.tickMs/3600000;
 const priceFor=id=>{
  const price=selectedUnitPrice(snapshot,id,'avg7d');
  return price===null?{price:snapshot.getItem(id).vendorPrice??0,fallback:true}:{price,fallback:false};
 };
 const items={...observation.consumables};
 for(const id of campDrinks)items[id]=(items[id]??0)+observation.elapsedTicks/game.brewDurationTicks;
 const supplies=valueItems(items,snapshot,priceFor);
 const dungeonCost=(zone.fee*tally.seats+supplies.value)/hours;
 const key=game.dungeonChestKey(zone.id).itemId;
 const keys=valueItems({[key]:tally.chests},snapshot,priceFor);
 const openingCost=dungeonCost+keys.value/hours;
 let openingIncome=0,missingIncome=[];
 if(tally.chests){
  const {coins,items}=dungeonChestExpectation(zone);
  const loot=valueItems(items,snapshot,priceFor);
  openingIncome=(coins+loot.value)*tally.chests/hours;
  missingIncome=loot.missing;
 }
 const profit=openingIncome-openingCost;
 if([dungeonCost,openingCost,openingIncome,profit].some(value=>!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER))throw Error('priceOverflow');
 return {
  dungeonCost,openingCost,openingIncome,profit,
  missingCost:supplies.missing.length>0,
  missingOpening:supplies.missing.length+keys.missing.length>0,
  missingIncome:missingIncome.length>0
 };
}

export function dungeonCostCategory(id){
 const baseId=game.baseItemId(id);
 if(game.potions.some(({itemId})=>itemId===baseId))return 'potion';
 if(game.item(baseId).heals>0)return 'food';
 return 'supply';
}

export function dungeonCostEstimate(tally,observation,members,priceFor){
 if(!tally?.runs||!observation||!members.every((_,index)=>observation.members?.[index+1]?.consumables))return null;
 const rows=members.map(({campDrink},index)=>{
  const {entryFee,consumables,brewTicks={},elapsedTicks}=observation.members[index+1];
  const items=Object.entries(consumables).filter(([id])=>!Object.hasOwn(brewTicks,id))
   .map(([id,quantity])=>({id:Number(id),quantity,estimated:false}));
  const timed= {...brewTicks};
  if(campDrink&&elapsedTicks>0)timed[campDrink]=elapsedTicks;
  for(const [id,ticks] of Object.entries(timed)){
   if(ticks>0)items.push({id:Number(id),quantity:ticks/game.brewDurationTicks,estimated:true});
  }
  let supplies=0,missing=false;
  for(const item of items){
   const {price,fallback}=priceFor(item.id);
   item.price=fallback?null:price;
   item.amount=fallback?null:item.quantity*price;
   supplies+=item.amount??0;
   missing||=fallback;
  }
  return {entryFee,items,supplies,total:entryFee+supplies,missing};
 });
 const entryFee=rows.reduce((sum,row)=>sum+row.entryFee,0);
 const supplies=rows.reduce((sum,row)=>sum+row.supplies,0);
 const total=entryFee+supplies;
 const hourly=tally.cycleTicks>0?total/(tally.cycleTicks*game.tickMs/3600000):null;
 if([total,hourly??0].some(value=>!Number.isFinite(value)||value>Number.MAX_SAFE_INTEGER))throw Error('priceOverflow');
 return {rows,entryFee,supplies,total,hourly,missing:rows.some(row=>row.missing)};
}
