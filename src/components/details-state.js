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
