import test from 'node:test';
import assert from 'node:assert/strict';
import {importCharacter} from '../src/character-import.js';
import {craftingDefaults,importCrafting,normalizeCrafting} from '../src/crafting-model.js';
import {gatheringDefaults,importGathering,normalizeGathering} from '../src/gathering-model.js';
import {enhancementDefaults,importEnhancement} from '../src/enhancement.js';
import {masteryDefaults,importMastery} from '../src/mastery.js';
import {game,normalize,preset,selectStyle} from '../src/model.js';

const snapshot=()=>({version:2,capturedAt:Date.now(),player:{
 lastTick:0,equipment:{weapon:null},skills:{enhancing:0},house:{},houseFurniture:{},
 collections:{},forgeLog:{},masteryGrant:1000,
 masteryPage:1,masteries:{xp:2,enhance:3},masteryAway:{2:{xp:7,enhance:8}},
 masterySkills:{melee:2,ranged:1,magic:2,mining:2,smithing:2,enhancing:2},
}});

test('combat imports the active page for all weapons and keeps manual changes across styles',()=>{
 const data=snapshot();
 const weapon=skill=>game.equipment.find(item=>item.slot==='weapon'&&item[skill]).itemId;
 for(const [id,style]of [[null,'melee'],[weapon('ranged'),'ranged'],[weapon('magic'),'magic'],[999999999,'melee']]){
  data.player.equipment.weapon=id;
  const {state}=importCharacter(preset('ranged'),data);
  assert.equal(state.style,style);
  assert.equal(state.masteries.xp,2);
  const ranged=selectStyle(state,'ranged');
  ranged.masteries.xp=13;
  const reloaded=normalize(JSON.parse(JSON.stringify(ranged)));
  assert.equal(selectStyle(selectStyle(reloaded,'magic'),'melee').masteries.xp,13);
 }
});

test('work, enhancement and planning import the active page regardless of game bindings',()=>{
 const data=snapshot();
 for(const [skill,defaults,importConfig]of [
  ['mining',gatheringDefaults,importGathering],['fishing',gatheringDefaults,importGathering],
  ['smithing',craftingDefaults,importCrafting],['cooking',craftingDefaults,importCrafting],
 ]){
  assert.equal(importConfig({...defaults(),skill},data).state.masteries.xp,2);
 }
 assert.equal(importEnhancement(enhancementDefaults(),data).state.mastery,3);
 const plan=masteryDefaults();plan.planned=true;plan.target.xp=9;
 const {state}=importMastery(plan,data);
 assert.equal(state.current.xp,2);
 assert.equal(state.target.xp,9);

 Object.assign(data.player,{masteryPage:2,masteries:{xp:7,enhance:8},masteryAway:{1:{xp:2,enhance:3}}});
 assert.equal(importGathering({...gatheringDefaults(),skill:'fishing'},data).state.masteries.xp,7);
 assert.equal(importEnhancement(enhancementDefaults(),data).state.mastery,8);
 delete data.player.masterySkills;
 delete data.player.masteryAway;
 assert.equal(importCrafting(craftingDefaults(),data).state.masteries.xp,7);
});

test('invalid active ranks retain each page’s existing handling',()=>{
 const data=snapshot(),gather=gatheringDefaults();
 gather.masteries.xp=11;
 data.player.masteries={xp:game.masteryRankLimit+1,enhance:-1};
 const combat=importCharacter(preset('ranged'),data);
 assert.equal(combat.state.masteries.xp,0);
 assert.ok(combat.warnings.includes('masteries: masteries.xp'));
 const result=importGathering(gather,data);
 assert.equal(result.state.masteries.xp,11);
 assert.ok(result.warnings.includes('masteries.xp'));
 assert.throws(()=>importEnhancement(enhancementDefaults(),data),/invalidSnapshot/);
});

test('legacy saves retain the displayed ranks and discard the skill profiles',()=>{
 for(const [raw,normalizeConfig,nextSkill]of [
  [preset('ranged'),normalize,'magic'],
  [gatheringDefaults(),normalizeGathering,'fishing'],
  [craftingDefaults(),normalizeCrafting,'smithing'],
 ]){
  raw.masteries.xp=12;
  raw.masteriesBySkill={[raw.skill??raw.style]:{xp:12},[nextSkill]:{xp:45}};
  const state=normalizeConfig(JSON.parse(JSON.stringify(raw)));
  assert.equal(state.masteriesBySkill,undefined);
  const switched=state.skill?normalizeConfig({...state,skill:nextSkill}):selectStyle(state,nextSkill);
  assert.equal(switched.masteries.xp,12);
 }
});
