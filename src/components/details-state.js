/** Keep one disclosure map per page. Detached nodes must not overwrite newer state. */
export function createDetailsState(defaultRoot) {
  const open = new Map();
  const elements = (root = defaultRoot) =>
    (typeof root === 'string' ? document.querySelector(root) : root)?.querySelectorAll('details[id]') ?? [];
  return {
    rememberDetails(root) {
      for (const el of elements(root)) open.set(el.id, el.open);
    },
    restoreDetails(root) {
      for (const el of elements(root)) {
        if (open.has(el.id)) el.open = open.get(el.id);
        el.ontoggle = () => {
          if (el.isConnected) open.set(el.id, el.open);
        };
      }
    },
  };
}

/** Capture the current result table before replacing its rows or parent panel. */
export function rememberTableView(selector) {
  const current = () => document.querySelector(selector)?.closest('.table-scroll');
  const table = current();
  if (!table) return () => {};
  const { scrollLeft, scrollTop } = table;
  const active = table.contains(document.activeElement) ? document.activeElement : null;
  const detailId = active?.closest('details.reward-detail')?.id;
  const route = active?.dataset.expand;
  return () => {
    const next = current();
    if (!next) return;
    next.scrollLeft = scrollLeft;
    next.scrollTop = scrollTop;
    const focus = detailId
      ? document.getElementById(detailId)?.querySelector('summary')
      : route
        ? next.querySelector(`[data-expand="${window.CSS.escape(route)}"]`)
        : null;
    focus?.focus({ preventScroll: true });
  };
}
