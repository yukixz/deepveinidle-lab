import { gameIcons } from '../core/images.js';
import { iconIndex, iconSide } from '../core/game-icon-index.js';

export function gameIcon(key) {
  const index = iconIndex[key];
  if (!Number.isInteger(index)) return '';
  const step = 100 / (iconSide - 1);
  const x = (index % iconSide) * step;
  const y = Math.floor(index / iconSide) * step;
  return `<span class="game-icon" aria-hidden="true" style="background-image:url('${gameIcons}');background-size:${iconSide * 100}%;background-position:${x}% ${y}%"></span>`;
}

// Reserve horizontal space only. The text keeps its original line box.
export function inlineIcon(key, size) {
  const icon = gameIcon(key);
  return icon ? `<i class="inline-icon" style="--icon-size:${size}px" aria-hidden="true">${icon}</i>` : '';
}

export function itemIcon(id, size = 16) {
  return inlineIcon('item-' + id, size);
}
