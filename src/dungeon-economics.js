import * as game from './upstream.js';
export function dungeonCostCategory(id){
 const baseId=game.baseItemId(id);
 if(game.potions.some(({itemId})=>itemId===baseId))return 'potion';
 if(game.item(baseId).heals>0)return 'food';
 return 'supply';
}

export function dungeonCostEstimate(tally,observation,members,priceFor){
 if(!tally?.runs||!observation||!members.every((_,index)=>observation.members?.[index+1]?.consumables))return null;
 const hours=tally.cycleTicks*game.tickMs/3600000;
 const hourlyCost=cost=>hours>0?cost/hours:null;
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
  const total=entryFee+supplies;
  return {entryFee,items,supplies,total,hourly:hourlyCost(total),missing};
 });
 const entryFee=rows.reduce((sum,row)=>sum+row.entryFee,0);
 const supplies=rows.reduce((sum,row)=>sum+row.supplies,0);
 const total=entryFee+supplies;
 const hourly=hourlyCost(total);
 if([total,hourly??0].some(value=>!Number.isFinite(value)||value>Number.MAX_SAFE_INTEGER))throw Error('priceOverflow');
 return {rows,entryFee,supplies,total,hourly,missing:rows.some(row=>row.missing)};
}
