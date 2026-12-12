function formatValue(value, language, options) {
  if (!Number.isFinite(value)) return '—';
  return (value === 0 ? 0 : value).toLocaleString(language === 'zh' ? 'zh-CN' : 'en', options);
}

export function formatCardNumber(value, language, digits = 2, signed = false) {
  return formatValue(value, language, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: signed ? 'exceptZero' : 'auto',
  });
}

export function formatPercent(value, language, { signed = false } = {}) {
  const absolute = Math.abs(value);
  const precision =
    absolute > 0 && absolute < 0.1
      ? { minimumSignificantDigits: 2, maximumSignificantDigits: 2 }
      : { maximumFractionDigits: 0 };
  return formatValue(value, language, {
    style: 'percent',
    useGrouping: false,
    signDisplay: signed ? 'exceptZero' : 'auto',
    ...precision,
  });
}

export function formatOneDecimal(value, language) {
  return value.toLocaleString(language === 'zh' ? 'zh-CN' : 'en', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export function formatDropQuantity(value, language) {
  if (value === 0) return '0';
  if (value > 0 && value < 0.1) return '1/' + formatCardNumber(1 / value, language, 0);
  return formatCardNumber(value, language, value >= 10 ? 0 : 2);
}

export function bonusPercent(bonus, language) {
  const percent = formatPercent(bonus, language);
  return Number.isFinite(bonus) && bonus >= 0 ? '+' + percent : percent;
}

export function formatUnitPrice(value, language) {
  return (
    compactNumber(value) ??
    value.toLocaleString(language === 'zh' ? 'zh-CN' : 'en', { maximumFractionDigits: 0 })
  );
}

// Return null below the threshold so callers retain their existing precision.
export function compactNumber(value) {
  const absolute = Math.abs(value);
  if (absolute < 1000) return null;
  const units = [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ];
  let index = units.findIndex(([scale]) => absolute >= scale);
  // Promote a rounded 1000K to 1M, and likewise for the larger units.
  if (index > 0 && Number((absolute / units[index][0]).toFixed(2)) >= 1000) index--;
  const [scale, suffix] = units[index];
  return (value / scale).toFixed(2) + suffix;
}

export function formatYuan(cents) {
  return '¥' + (cents / 100).toFixed(2);
}
