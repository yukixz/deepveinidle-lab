import { gameIcon } from './game-icon.js';
import { escapeHtml } from '../utils/html.js';

export function filterSearchOptions(options, query) {
  const term = query.trim().toLocaleLowerCase();
  return options.filter((option) => (option.search ?? option.label).toLocaleLowerCase().includes(term));
}
export function searchSelectMarkup(id, label) {
  return `<div class="search-select"><label for="${id}">${escapeHtml(label)}</label><input id="${id}" type="text" role="combobox" autocomplete="off" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-list"><div id="${id}-list" class="search-select-list" role="listbox" aria-label="${escapeHtml(label)}" hidden></div><span id="${id}-status" class="micro" role="status"></span></div>`;
}
function showSearchPopover(input, list) {
  const rect = input.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom;
  const above = below < 240 && rect.top > below;
  const width = Math.min(window.innerWidth - 16, Math.max(rect.width, 240));
  Object.assign(list.style, {
    width: width + 'px',
    left: Math.min(rect.left, window.innerWidth - width - 8) + 'px',
    maxHeight: Math.min(260, (above ? rect.top : below) - 8) + 'px',
    top: above ? 'auto' : rect.bottom + 'px',
    bottom: above ? window.innerHeight - rect.top + 'px' : 'auto',
  });
  list.showPopover();
}

export function bindSearchSelect({
  id,
  root = document,
  locateSelected = false,
  options,
  value,
  onSelect,
  emptyText,
  countText,
  selectedLabel: labelForValue,
}) {
  const input = root.getElementById(id),
    list = root.getElementById(`${id}-list`),
    status = root.getElementById(`${id}-status`);
  let matches = [],
    active = -1,
    opened = false;
  const selectedLabel = () =>
    labelForValue ? labelForValue(value) : (options.find((x) => x.value === value)?.label ?? '');
  const close = () => {
    opened = false;
    if (list.popover && list.matches(':popover-open')) list.hidePopover();
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    input.value = selectedLabel();
    if (!locateSelected) input.title = input.value;
    status.textContent = '';
  };
  const paint = () => {
    list.innerHTML = matches
      .map(
        (x, i) =>
          `<div id="${id}-option-${i}" role="option" title="${escapeHtml(x.label)}" aria-selected="${i === active}" data-search-index="${i}" ${x.tier == null ? '' : `data-tier="${x.tier}" data-item-id="${x.itemId}"`} class="search-select-option${i === active ? ' active' : ''}">${gameIcon(x.icon)}<span class="search-option-label">${escapeHtml(x.label)}</span></div>`,
      )
      .join('');
    status.textContent = matches.length ? countText(matches.length) : emptyText;
    if (!matches.length && list.popover) list.textContent = emptyText;
    if (active >= 0) {
      input.setAttribute('aria-activedescendant', `${id}-option-${active}`);
      if (!list.popover) {
        root.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' });
        return;
      }
      const row = list.children[active];
      if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
      else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
    } else input.removeAttribute('aria-activedescendant');
  };
  const open = (query) => {
    matches = locateSelected
      ? query.trim().split(/\s+/).reduce(filterSearchOptions, options)
      : filterSearchOptions(options, query);
    active = locateSelected && !query ? matches.findIndex((x) => x.value === value) : -1;
    if (list.popover) list.scrollTop = 0;
    list.hidden = false;
    if (list.popover && !opened) {
      showSearchPopover(input, list);
    }
    opened = true;
    input.setAttribute('aria-expanded', 'true');
    paint();
  };
  const choose = (index) => {
    const option = matches[index];
    if (!option) return;
    value = option.value;
    close();
    onSelect(value);
  };
  close();
  const openAll = () => {
    if (opened) return;
    input.value = '';
    if (!locateSelected) input.title = '';
    open('');
  };
  input.onfocus = locateSelected ? () => input.select() : openAll;
  input.onclick = openAll;
  input.oninput = () => open(input.value);
  input.onkeydown = (event) => {
    if (event.isComposing) return;
    if (locateSelected && !opened && event.key === 'Enter') {
      event.preventDefault();
      openAll();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openAll();
      if (matches.length) {
        active =
          active < 0
            ? event.key === 'ArrowDown'
              ? 0
              : matches.length - 1
            : (active + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
        paint();
      }
    } else if (event.key === 'Enter' && opened) {
      event.preventDefault();
      if (active >= 0) choose(active);
      else if (matches.length === 1) choose(0);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') close();
  };
  input.onblur = close;
  list.onmousedown = (event) => event.preventDefault();
  list.onclick = (event) => {
    const row = event.target.closest('[data-search-index]');
    if (row) choose(Number(row.dataset.searchIndex));
  };
  return {
    setOptions(next) {
      options = next;
      close();
    },
    setValue(next) {
      value = next;
      close();
    },
  };
}
