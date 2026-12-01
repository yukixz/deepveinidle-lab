// Keep scroll containers outside each page's replaceable result markup.
const pages=['combat','gather','craft','boss-feed','enhance','mastery','dungeon'];
const splitPages=new Set(['dungeon']);
const positions=new Map();
const columns=new Map();
export function rememberScrollLayout(){
 for(const [key,element]of columns)if(element.isConnected&&!element.closest('[hidden]'))positions.set(key,element.scrollTop);
}
export function mountScrollLayout(){
 const app=document.getElementById('app');
 const workspace=app.querySelector('.app-workspace');
 const footer=workspace.querySelector('.project-footer');

 const sync=()=>{
  for(const [key,element]of columns)if(!element.isConnected){columns.delete(key);}
  const active=pages.find(id=>!document.getElementById(`${id}-section`).hidden);
  app.classList.toggle('split-scroll',splitPages.has(active));
  app.classList.toggle('single-scroll',Boolean(active)&&!splitPages.has(active));
  for(const id of pages){
   const grid=document.getElementById(id==='combat'?'combat-section':`${id}-content`);
   const split=splitPages.has(id);
   if(!grid.firstElementChild||(split&&grid.children.length<2))continue;
   let information=grid.firstElementChild;
   if(split){
    information=grid.querySelector(':scope > .scroll-information, :scope > .results:has(> .character-build)');
    if(!information){
     information=document.createElement('div');information.className='scroll-information';
     grid.children[1].before(information);information.append(grid.children[2]);
    }
   }
   const pageColumns=split?[['config',grid.firstElementChild],['information',information]]:[['information',information]];
   for(const [side,element]of pageColumns){
    if(element.dataset.scrollColumn)continue;
    const key=`${id}-${side}`;element.dataset.scrollColumn=key;
    element.tabIndex=0;
    columns.set(key,element);
    element.addEventListener('scroll',()=>{if(element.isConnected&&!element.closest('[hidden]'))positions.set(key,element.scrollTop);});
    element.dataset.restoreScroll=String(positions.get(key)??0);
   }
   if(id===active){
    if(footer.parentElement!==information)information.append(footer);
    for(const [,element]of pageColumns){
     if(element.dataset.restoreScroll!==undefined){element.scrollTop=Number(element.dataset.restoreScroll);delete element.dataset.restoreScroll;}
    }
   }
  }
  if(!active&&footer.parentElement!==workspace)workspace.append(footer);
 };
 sync();
 const observer=new MutationObserver(sync);
 observer.observe(workspace,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
 return ()=>{
  rememberScrollLayout();
  observer.disconnect();
 };
}
