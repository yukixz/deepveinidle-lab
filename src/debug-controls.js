import {pageHeading} from './page-heading.js';
import {requestCharacter,importStatusText,characterStorageFailureText} from './import-controls.js';
import {importCharacter} from './character-import.js';
import {preset} from './model.js';

const dungeonDebugKey='dvi-debug-dungeon';
let status=null,busy=false;

export function readDungeonDebug(){
 try{
  const saved=localStorage.getItem(dungeonDebugKey);
  if(saved==='true')return true;
  if(saved===null||saved==='false')return false;
 }catch{}
 return null;
}

export function renderDebug(language,{refresh}){
 const host=document.getElementById('debug-content'),zh=language==='zh';
 const text=(cn,en)=>zh?cn:en;
 const savedDungeonDebug=readDungeonDebug();
 let dungeonDebug=savedDungeonDebug===true;
 host.innerHTML=`${pageHeading('debug',language)}
 <section class="panel config" aria-labelledby="debug-options-title">
  <h2 id="debug-options-title">${text('调试选项','Debug options')}</h2>
  <label class="check"><input id="debug-dungeon" type="checkbox" aria-describedby="debug-dungeon-note" ${dungeonDebug?'checked':''}>
   <span>${text('地牢调试功能','Dungeon debugging')}</span></label>
  <p id="debug-dungeon-note" class="micro">${text('启用后在地牢页显示「收益估算」面板。','Show the Profit estimate panel on the Dungeon page.')}</p>
  <p id="debug-options-status" class="micro import-status" role="status"></p>
 </section>
 <section class="panel config" aria-labelledby="debug-export-title"><h2 id="debug-export-title">${text('导出为文件','Export to file')}</h2><p class="micro">${text('角色配置导出使用普通角色脚本，无需打开战斗预测。','Configuration export uses the regular character script and does not require combat predictions.')}</p><div class="import-actions"><button id="debug-export-config" class="secondary">${text('导出角色配置','Export character configuration')}</button></div><p id="debug-export-status" role="status" class="micro import-status"></p></section>`;
 const dungeonCheckbox=host.querySelector('#debug-dungeon');
 const optionsStatus=host.querySelector('#debug-options-status');
 optionsStatus.textContent=savedDungeonDebug===null?text('无法读取调试设置，已使用默认值。','Debug settings could not be read. The default is shown.'):'';
 dungeonCheckbox.onchange=()=>{
  try{
   localStorage.setItem(dungeonDebugKey,String(dungeonCheckbox.checked));
   dungeonDebug=dungeonCheckbox.checked;
   optionsStatus.textContent='';
  }catch{
   dungeonCheckbox.checked=dungeonDebug;
   optionsStatus.textContent=characterStorageFailureText(language);
  }
 };
 host.querySelector('#debug-export-config').disabled=busy;
 host.querySelector('#debug-export-status').textContent=busy?text('正在处理…','Processing…'):status?.exported?text('角色配置文件已生成并开始下载。','Character configuration file generated; download started.'):importStatusText(language,status);
 host.querySelector('#debug-export-config').onclick=async()=>{
  if(busy)return;busy=true;renderDebug(language,{refresh});
  try{
   const response=await requestCharacter('read');
   if(response.version!=='2.4')throw Error('scriptOutdated');
   if(!response.snapshot)throw Error('noSnapshot');
   const data=response.snapshot;
   importCharacter(preset('ranged'),data);
   const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download=`dvi-character-config-${data.capturedAt}.json`;document.body.append(link);
   try{link.click();status={exported:true};}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  }catch(error){status={error:error.message};}finally{busy=false;refresh();}
 };
}
