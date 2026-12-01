import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../src/upstream.js';
import {createDungeonJob,normalizeDungeon} from '../src/dungeon-model.js';
import {importDungeonParty} from '../src/dungeon-import.js';
import {captureHarness,flushCapture as flush} from './helpers/capture-harness.mjs';
import {dungeonPartyFixture} from './helpers/dungeon-party.mjs';

const partyKey='dvi-dungeon-party-v1',roleKey='dvi-character-snapshot-v2';
const url='wss://deepveinidle.com/ws';

test('party frames preserve full raw members and cards, and remain isolated from ordinary role capture',async()=>{
 const {player,group,cards}=dungeonPartyFixture();
 const h=captureHarness(),socket=new h.page.WebSocket(url);
 socket.receive([{t:'welcome',you:player}],100);
 await flush();
 socket.receive([{t:'depthsGroup',v:group.value},{t:'depthsSim',cards:cards.value}],101);
 await flush();
 const saved=h.storage.get(partyKey);
 assert.deepEqual(saved.group.value,group.value);
 assert.deepEqual(saved.cards.value,cards.value);
 assert.deepEqual(saved.groupAtCards,saved.group);
 assert.deepEqual(saved.player,player);
 assert.equal(h.writes.filter(write=>write.key===roleKey).length,1);
 assert.equal(h.storage.get(roleKey).group,undefined);
 assert.equal(saved.group.tick,101);

 const next=new h.page.WebSocket(url);
 next.receive([{t:'welcome',you:{...player,id:99}}]);
 socket.receive([{t:'depthsSim',cards:cards.value}]);
 await flush();
 assert.equal(h.storage.get(partyKey).closed,true);
 assert.equal(h.storage.get(roleKey).player.id,99);
 assert.throws(()=>importDungeonParty(normalizeDungeon(),h.storage.get(partyKey)),/noDungeonParty/);
});

test('separate group messages retain the card association and closing clears only the matching session',async()=>{
 const {player,group,cards}=dungeonPartyFixture();
 const h=captureHarness(),socket=new h.page.WebSocket(url);
 socket.receive([{t:'welcome',you:player},{t:'depthsGroup',v:group.value}],100);
 socket.receive([{t:'depthsSim',cards:cards.value}],101);
 const changed={...group.value,level:11};
 socket.receive([{t:'depthsGroup',v:changed}],102);
 await flush();
 const saved=h.storage.get(partyKey);
 assert.deepEqual(saved.group.value,changed);
 assert.deepEqual(saved.groupAtCards.value,group.value);
 assert.throws(()=>importDungeonParty(normalizeDungeon(),saved),/incompleteDungeonParty/);
 h.storage.set(partyKey,{session:'another tab'});
 socket.dispatchEvent(new Event('close'));
 await flush();
 assert.deepEqual(h.storage.get(partyKey),{session:'another tab'});
});

test('dungeon import maps chosen equipment, mastery, supplies and unlimited consumables into editable slots',()=>{
 const current=normalizeDungeon({zone:2,runs:25});
 const state=importDungeonParty(current,dungeonPartyFixture());
 assert.equal(state.zone,2);
 assert.equal(state.runs,25);
 const names=['Own fighter','<远程 & 盟友>','队友三','铁匠','VeryLongCharacterNameForNarrowView'];
 assert.deepEqual(state.members.map(({name})=>name),names);
 assert.deepEqual(normalizeDungeon(JSON.parse(JSON.stringify(state))).members.map(({name})=>name),names);
 assert.ok(normalizeDungeon().members.every(({name})=>name===undefined));
 assert.deepEqual(state.members.map(member=>member.path??member.role),['front','back','back','smith','quartermaster']);
 const [own,ally,second,smith,chef]=state.members;
 assert.equal(own.build.levels.melee,70);
 assert.deepEqual(own.build.gear.weapon,{id:110,tier:2,plus:4});
 assert.equal(own.build.masteries.hp,8);
 assert.equal(own.build.eatAt,75);
 assert.equal(own.build.meals,2);
 assert.equal(own.build.brews.warrior,2);
 assert.equal(own.supply[1],3);
 assert.equal(own.supply[2],-1);
 assert.equal(own.dust,'sunder');
 assert.equal(ally.build.gear.weapon.id,110);
 assert.equal(ally.food,null);
 assert.equal(second.build.brews.haste,2);
 assert.equal(second.build.house.post,5);
 assert.equal(second.build.manual.perks.pockets,2);
 assert.equal(smith.build.levels.smithing,90);
 assert.equal(chef.build.gear.pan.id,360);
 assert.equal(JSON.stringify(state).includes('test-party-code'),false);
 const {members}=createDungeonJob(state);
 assert.equal(members[0].p.bank[game.withRarity(222,2)],10000);
 assert.equal(members[0].p.bank[game.withRarity(64,2)],10000);
 assert.equal(members[2].p.bank[game.withRarity(227,2)],10000);
 assert.deepEqual(members[2].p.brews,{});

 const noStock=dungeonPartyFixture();
 noStock.player.depths.food={foodItemId:game.withRarity(64,3),eatAt:.75};
 noStock.player.depths.dust='sunder';
 const picks=noStock.group.value.members[1].picks;
 noStock.player.depths.supplies=[picks.supply];
 noStock.group.value.members[1].picks={...picks,food:null,supply:null,dust:null};
 noStock.groupAtCards=structuredClone(noStock.group);
 const [configured]=importDungeonParty(current,noStock).members;
 assert.deepEqual(configured.food,{id:64,tier:3});
 assert.equal(configured.supply[1],3);
 assert.equal(configured.dust,'sunder');
});

test('retains 1232 food thresholds through party import, storage and Worker input',()=>{
 const current=normalizeDungeon(),snapshot=dungeonPartyFixture();
 const own=snapshot.group.value.members.find(({id})=>id===snapshot.player.id);
 const ally=snapshot.group.value.members.find(({id})=>id===13);
 own.picks.eatAt=.75;
 snapshot.player.depths.food={eatAt:.55,foodItemId:64};
 ally.picks.eatAt=.9;
 snapshot.groupAtCards=structuredClone(snapshot.group);
 const restored=normalizeDungeon(JSON.parse(JSON.stringify(importDungeonParty(current,snapshot))));
 assert.equal(restored.members[0].build.eatAt,55);
 assert.equal(restored.members[2].build.eatAt,90);
 const {members}=createDungeonJob(restored);
 assert.equal(members[0].p.depths.food.eatAt,.55);
 assert.equal(members[2].p.depths.food.eatAt,.9);

 snapshot.player.depths.food.eatAt=0;
 assert.equal(importDungeonParty(current,snapshot).members[0].food,null);
});

test('imports the local skiller mastery page and matching route data from 1232 cards',()=>{
 const snapshot=dungeonPartyFixture();
 const own=snapshot.group.value.members.find(({id})=>id===snapshot.player.id);
 const smith=snapshot.group.value.members.find(({id})=>id===15);
 Object.assign(own,{role:'camp',picks:{food:null}});
 Object.assign(smith,{role:'front'});
 const fighter=snapshot.cards.value.find(({id})=>id===15);
 fighter.card={levels:[40,30,20,40,50],gear:{weapon:110}};
 const ally=snapshot.cards.value.find(({id})=>id===14);
 ally.card.path='smith';
 ally.card.camp={gather:86,make:93};
 ally.paths={quartermaster:{gather:84,make:91},thief:{gather:0,make:99}};
 Object.assign(snapshot.player,{
  ironman:true,depthsSkillerPagePick:'depths3',masteryDepthsMore:{depths3:{craft:16,rare:8}}
 });
 snapshot.player.depths.campPath='alchemist';
 snapshot.player.skills.woodcutting=game.levelXp(88);
 snapshot.groupAtCards=structuredClone(snapshot.group);
 const state=importDungeonParty(normalizeDungeon(),snapshot);
 const {members}=state;
 assert.equal(members[3].path,'alchemist');
 assert.deepEqual(members[3].build.masteries,{craft:16,rare:8});
 assert.equal(members[4].build.levels.fishing,84);
 assert.equal(members[4].build.levels.cooking,91);
 assert.equal(members[4].build.levels.thieving,1);
 members[3].path='carpenter';
 members[4].path='smith';
 const job=createDungeonJob(normalizeDungeon(JSON.parse(JSON.stringify(state))));
 assert.equal(game.level(job.members[3].p.skills.woodcutting),88);
 assert.equal(game.level(job.members[4].p.skills.smithing),93);
});

test('hidden members, missing cards and invalid lineups reject without modifying the current state',()=>{
 const current=normalizeDungeon(),before=structuredClone(current);
 for(const [modify,error] of [
  [data=>{data.group.value.members[0].hidden=true;},/hiddenDungeonMember/],
  [data=>{data.cards.value[0].card={hidden:true};},/hiddenDungeonMember/],
  [data=>{data.cards.value.pop();},/incompleteDungeonParty/],
  [data=>{data.group.value.members.pop();},/wrongDungeonLineup/],
  [data=>{data.group.value.members[0].picks.food=64;},/incompleteDungeonParty/]
 ]){
  const data=dungeonPartyFixture();
  modify(data);
  assert.throws(()=>importDungeonParty(current,data),error);
  assert.deepEqual(current,before);
 }
});
