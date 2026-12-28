// Keep scroll containers outside each page's replaceable result markup.
const pages = ['combat', 'gather', 'craft', 'alchemy', 'boss-feed', 'enhance', 'mastery', 'dungeon'];
const positions = new Map();
const columns = new Map();
export function rememberScrollLayout() {
  for (const [key, element] of columns)
    if (element.isConnected && !element.closest('[hidden]')) positions.set(key, element.scrollTop);
}
export function mountScrollLayout() {
  const app = document.getElementById('app');
  const workspace = app.querySelector('.app-workspace');
  const footer = workspace.querySelector('.project-footer');

  const sync = () => {
    for (const [key, element] of columns)
      if (!element.isConnected) {
        columns.delete(key);
      }
    const active = pages.find((id) => !document.getElementById(`${id}-section`).hidden);
    app.classList.toggle('single-scroll', Boolean(active));
    for (const id of pages) {
      const stack = document.getElementById(id === 'combat' ? 'combat-section' : `${id}-content`);
      const information = stack.firstElementChild;
      if (!information) continue;
      if (!information.dataset.scrollColumn) {
        const key = `${id}-information`;
        information.dataset.scrollColumn = key;
        information.tabIndex = 0;
        columns.set(key, information);
        information.addEventListener('scroll', () => {
          if (information.isConnected && !information.closest('[hidden]'))
            positions.set(key, information.scrollTop);
        });
        information.dataset.restoreScroll = String(positions.get(key) ?? 0);
      }
      if (id === active) {
        if (footer.parentElement !== information) information.append(footer);
        if (information.dataset.restoreScroll !== undefined) {
          information.scrollTop = Number(information.dataset.restoreScroll);
          delete information.dataset.restoreScroll;
        }
      }
    }
    if (!active && footer.parentElement !== workspace) workspace.append(footer);
  };
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(workspace, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden'],
  });
  return () => {
    rememberScrollLayout();
    observer.disconnect();
  };
}
