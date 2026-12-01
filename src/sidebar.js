const compactSidebar = '(max-width: 1000px)';
const sections = ['combat','gather','craft','enhance','mastery','boss-feed','forecast'];
const icons = {
 combat:'M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6m-3 3 4 4m-1 1 2-2M13.5 9.5 20 3h1v3l-6.5 6.5M5 14l5 5m-2.5-2.5L4 20m-1-1 2 2',
 gather:'m4 20 9-9M3 19l2 2m4-13 7 7m-4-10a12 12 0 0 1 9 9m-9-9-3 3m12 6-3 3-2-2',
 craft:'m13 10-9 9a1.4 1.4 0 0 0 2 2l9-9m-4-4 5 5 4-4-5-5-4 4Zm-4-2 3-3h4l2 2m1 8 3 3 2-2-3-3',
 enhance:'M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Zm0-14v8m-4-4h8',
 mastery:'M12 6c-2-2-5-3-9-2v14c4-1 7 0 9 2 2-2 5-3 9-2V4c-4-1-7 0-9 2Zm0 0v14',
 'boss-feed':'M4 8l4 3 4-6 4 6 4-3-2 10H6L4 8Zm2 13h12',
 forecast:'M3 7h18v14H3zM3 11h18M8 3v5m8-5v5m-9 8 2-2 2 2 3-3 3 3',
 script:'m8 8 3-3m2 8 3-3m-9 0 7 7m-6-1-4 4M8 11l5-5 5 5-5 5a3.5 3.5 0 0 1-5-5Z',
 prices:'M21 6c0 1.7-4 3-9 3S3 7.7 3 6s4-3 9-3 9 1.3 9 3ZM3 6v6c0 1.7 4 3 9 3s9-1.3 9-3V6M3 12v6c0 1.7 4 3 9 3s9-1.3 9-3v-6',
 support:'M12 20 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6l-8 8Z',
 language:'M3 5h12M9 3v2M5 5c1 5 4 8 8 10M13 5c-1 5-4 8-8 10M14 21l4-10 4 10M15.5 17h5',
 collapse:'m11 7-5 5 5 5m7-10-5 5 5 5',
 expand:'m6 7 5 5-5 5m7-10 5 5-5 5',
};
let collapsed=false;

export function sidebarIcon(name){
 return `<svg class="sidebar-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
}

export function sidebarCollapseButton(language){
 const zh=language==='zh';
 return `<button id="sidebar-collapse" class="sidebar-collapse" type="button" aria-controls="app-sidebar" data-collapse-label="${zh?'收起侧栏':'Collapse sidebar'}" data-expand-label="${zh?'展开侧栏':'Expand sidebar'}">${sidebarIcon('collapse')}${sidebarIcon('expand')}</button>`;
}

export function sidebarMarkup({language,activeSection,gameInviteUrl,translate,scriptButton}){
 const zh=language==='zh';
 const support=zh?'打赏一下':'Support';
 const prices=zh?'物品价格':'Global item prices';
 return `<aside id="app-sidebar" class="app-sidebar">
  <button id="sidebar-close" class="sidebar-close" type="button">${zh?'关闭菜单':'Close menu'}</button>
  <div class="brand">
   <a class="brand-home" href="/combat" title="${translate('title')}"><img class="brand-icon" src="/src/assets/lab.svg" alt="" width="40" height="40"><span class="sidebar-label">${translate('title')}</span></a>
   <a class="brand-game" href="${gameInviteUrl}" target="_blank" rel="noopener noreferrer">Deep Vein Idle</a>
   <span class="beta">${translate('beta')}</span>
  </div>
  <nav class="section-nav" aria-label="${translate('sections')}">
   ${sections.map(id=>`<a id="${id}-nav" href="/${id}" title="${translate(id)}" data-section="${id}" aria-controls="${id}-section" ${activeSection===id?'aria-current="page"':''}>${sidebarIcon(id)}<span class="sidebar-label">${translate(id)}</span></a>`).join('')}
  </nav>
  <div class="sidebar-status">
   ${scriptButton}
   <button id="sidebar-prices" class="sidebar-action" type="button" data-open-global-prices aria-haspopup="dialog" aria-controls="item-prices-dialog" title="${prices}">${sidebarIcon('prices')}<span class="sidebar-label">${prices}</span></button>
   <div class="sidebar-preferences">
    <button id="appreciation-open" class="sidebar-action" type="button" title="${support}" aria-haspopup="dialog" aria-controls="appreciation-dialog">${sidebarIcon('support')}<span class="sidebar-label">${support}</span></button>
    <span class="language-switch" title="Language / 语言">${sidebarIcon('language')}<select id="language" aria-label="Language / 语言"><option value="zh" ${zh?'selected':''}>简体中文</option><option value="en" ${zh?'':'selected'}>English</option></select></span>
   </div>
  </div>
 </aside>
 <dialog id="sidebar-drawer" aria-label="${zh?'菜单':'Menu'}"></dialog>`;
}

export function mountSidebar({open=false}={}){
 const app=document.getElementById('app');
 const sidebar=document.getElementById('app-sidebar');
 const drawer=document.getElementById('sidebar-drawer');
 const toggle=document.getElementById('sidebar-toggle');
 const collapse=document.getElementById('sidebar-collapse');
 const compact=matchMedia(compactSidebar);

 const paintCollapse=()=>{
  app.toggleAttribute('data-sidebar-collapsed',collapsed);
  const label=collapsed?collapse.dataset.expandLabel:collapse.dataset.collapseLabel;
  collapse.title=label;
  collapse.setAttribute('aria-label',label);
  collapse.setAttribute('aria-expanded',String(!collapsed));
 };
 collapse.onclick=()=>{
  collapsed=!collapsed;
  paintCollapse();
 };

 const sync=()=>{
  if(compact.matches)drawer.append(sidebar);
  else{
   if(drawer.open)drawer.close();
   drawer.before(sidebar);
  }
  toggle.setAttribute('aria-expanded',String(drawer.open));
 };
 const show=()=>{
  toggle.focus();
  drawer.showModal();
  toggle.setAttribute('aria-expanded','true');
 };
 const close=()=>{
  if(!drawer.open)return;
  drawer.close();
  toggle.setAttribute('aria-expanded','false');
 };
 toggle.onclick=show;
 document.getElementById('sidebar-close').onclick=close;
 drawer.addEventListener('click',event=>{if(event.target===drawer)close();});
 drawer.addEventListener('close',()=>toggle.setAttribute('aria-expanded',String(drawer.open)));
 sidebar.addEventListener('click',event=>{
  if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  if(event.target.closest('.brand-home, [data-section], .sidebar-action'))close();
 },{capture:true});
 compact.addEventListener('change',sync);
 paintCollapse();
 sync();
 if(open&&compact.matches)show();
 return ()=>compact.removeEventListener('change',sync);
}

export function focusSidebarTool(id){
 const trigger=document.getElementById(id);
 if(trigger?.getClientRects().length)trigger.focus();
 else document.getElementById('sidebar-toggle')?.focus();
}
