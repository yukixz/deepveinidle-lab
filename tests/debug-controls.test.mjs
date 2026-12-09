import test from 'node:test';
import assert from 'node:assert/strict';
import {preset} from '../src/model.js';
import {createScenario} from '../src/simulation.js';

test('debug configuration download preserves captured fields and reports errors',async t=>{
 const original={document:globalThis.document,CustomEvent:globalThis.CustomEvent};
 const originalURL={create:URL.createObjectURL,revoke:URL.revokeObjectURL};
 const originalStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
 t.after(()=>{if(originalStorage)Object.defineProperty(globalThis,'localStorage',originalStorage);else delete globalThis.localStorage;});
 const elements=new Map();
 const host={innerHTML:'',querySelector:id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id);}};
 let blob,download,clicked=false;
 class Document extends EventTarget{getElementById(){return host;}querySelectorAll(){return [];}body={append(){}};createElement(){return {click(){clicked=true;download=this.download;},remove(){}};}}
 globalThis.document=new Document();globalThis.CustomEvent=class extends Event{constructor(type,args){super(type);this.detail=args.detail;}};
 URL.createObjectURL=value=>{blob=value;return 'blob:test';};URL.revokeObjectURL=()=>{};
 const player=createScenario(preset('ranged')).player,capturedAt=Date.now();
 let source={version:2,capturedAt,player,worldBuffsVersion:1,worldTick:100,worldBuffs:[{fromTick:0,toTick:200,xpMult:1.3525,rarityMult:1.7075}]};
 document.addEventListener('dvi-character-request',event=>{const request=JSON.parse(event.detail);document.dispatchEvent(new CustomEvent('dvi-character-response',{detail:JSON.stringify({source:'dvi-character-script',id:request.id,version:'2.4',snapshot:source})}));});
 try{
  const {renderDebug}=await import('../src/debug-controls.js');
  let language='zh';
  const callbacks={refresh:()=>renderDebug(language,callbacks)};
  callbacks.refresh();assert.doesNotMatch(host.innerHTML,/character-import\.user\.js|type="file"|data-debug-import/);
  await host.querySelector('#debug-export-config').onclick();assert.ok(clicked);
  assert.equal(download,`dvi-character-config-${capturedAt}.json`);
  assert.deepEqual(JSON.parse(await blob.text()),JSON.parse(JSON.stringify(source)));
  language='en';callbacks.refresh();
  assert.match(host.innerHTML,/Export to file/);
  assert.doesNotMatch(host.innerHTML,/type="file"|data-debug-import/);
  source={version:2,capturedAt,player:null};clicked=false;await host.querySelector('#debug-export-config').onclick();assert.equal(clicked,false);
  assert.match(host.querySelector('#debug-export-status').textContent,/Incompatible/);
 }finally{URL.createObjectURL=originalURL.create;URL.revokeObjectURL=originalURL.revoke;for(const [key,value]of Object.entries(original)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});

test('dungeon debug checkbox defaults off, restores saved choices and reports storage failures',async t=>{
 const host={innerHTML:'',querySelector:selector=>elements.get(selector)};
 const checkbox={},status={};
 const elements=new Map([
  ['#debug-dungeon',checkbox],['#debug-options-status',status],
  ['#debug-export-config',{}],['#debug-export-status',{}]
 ]);
 const values=new Map();
 let readBlocked=false,writeBlocked=false;
 const globals={
  document:Object.assign(new EventTarget(),{getElementById:()=>host}),
  localStorage:{
   getItem(key){if(readBlocked)throw Error('read blocked');return values.get(key)??null;},
   setItem(key,value){if(writeBlocked)throw Error('write blocked');values.set(key,value);}
  }
 };
 for(const [key,value] of Object.entries(globals)){
  const original=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key];});
 }
 const {renderDebug}=await import('../src/debug-controls.js');
 const render=(language='zh')=>renderDebug(language,{refresh(){}});
 const checked=()=>{const [input]=host.innerHTML.match(/<input id="debug-dungeon"[^>]*>/);return /\bchecked\b/.test(input);};
 const toggle=value=>{checkbox.checked=value;checkbox.onchange();};
 render();
 assert.match(host.innerHTML,/调试选项[\s\S]*地牢调试功能[\s\S]*导出为文件/);
 assert.equal(checked(),false);
 assert.equal(status.textContent,'');
 toggle(true);
 render('en');
 assert.match(host.innerHTML,/Debug options[\s\S]*Dungeon debugging/);
 assert.equal(checked(),true);
 writeBlocked=true;
 toggle(false);
 assert.equal(checkbox.checked,true);
 assert.match(status.textContent,/cannot be saved/);
 render('en');
 assert.equal(checked(),true);
 writeBlocked=false;
 toggle(false);
 render();
 assert.equal(checked(),false);
 readBlocked=true;
 render();
 assert.equal(checked(),false);
 assert.match(status.textContent,/无法读取/);
});
