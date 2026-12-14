import { escapeHtml } from '../utils/html.js';

// attributes 由调用方提供已转义的数值框属性。
export function percentageField(label, attributes, className = 'number-field') {
  const name = escapeHtml(label);
  return `<label class="${className}"><span>${name}</span><span class="percentage-input"><input type="number" ${attributes} aria-label="${name} (%)"></span></label>`;
}

export function bonusPercentageField(label, attribute, value) {
  return percentageField(label, `${attribute} min="0" max="10000000" step="0.1" value="${value}"`);
}
