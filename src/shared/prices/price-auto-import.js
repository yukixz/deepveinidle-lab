import { importAutomatically } from './price-service.js';

const updateErrors = {
  marketNetworkFailed: ['物品价格更新失败 · 网络异常', 'Item price update failed · Network error'],
  marketTimeout: ['物品价格更新失败 · 请求超时', 'Item price update failed · Request timed out'],
  marketHttpFailed: ['物品价格更新失败 · 接口异常', 'Item price update failed · API error'],
  marketStale: ['物品价格未更新 · 服务器数据较旧', 'Item prices unchanged · Older server data'],
  invalidMarketData: ['物品价格更新失败 · 数据异常', 'Item price update failed · Invalid data'],
  noMarketData: ['物品价格未更新 · 暂无报价', 'Item prices unchanged · No quotes available'],
  priceAutoImportStorageFailed: [
    '物品价格未更新 · 本地存储异常',
    'Item prices unchanged · Local storage error',
  ],
  priceReadFailed: ['物品价格未更新 · 本地存储异常', 'Item prices unchanged · Local storage error'],
  priceSaveFailed: ['物品价格已更新 · 未能保存', 'Item prices updated · Could not save'],
};

export function startAutomaticPriceImport(getLanguage) {
  let busy = false;
  const trigger = async () => {
    if (busy) return;
    busy = true;
    try {
      await notifyAutomaticPriceImport(getLanguage);
    } finally {
      busy = false;
    }
  };
  window.addEventListener('focus', trigger);
  return trigger();
}

async function notifyAutomaticPriceImport(getLanguage) {
  let result, error;
  try {
    result = await importAutomatically();
  } catch (cause) {
    error = cause.message;
  }
  if (!result && !error) return;
  const zh = getLanguage() === 'zh';
  document.getElementById('price-auto-notice')?.click();
  const notification = document.createElement('div');
  notification.id = 'price-auto-notice';
  notification.className = 'price-auto-notice';
  const message = document.createElement('span');
  message.setAttribute('role', error ? 'alert' : 'status');
  message.textContent = error
    ? (updateErrors[error]?.[zh ? 0 : 1] ??
      (zh ? `物品价格更新失败 · ${error}` : `Item price update failed · ${error}`))
    : zh
      ? '物品价格已更新'
      : 'Item prices updated';
  notification.setAttribute('role', 'button');
  notification.tabIndex = 0;
  notification.setAttribute('aria-label', message.textContent + ' ' + (zh ? '点击关闭' : 'Click to dismiss'));
  const timeout = setTimeout(() => notification.remove(), 5000);
  const dismiss = () => {
    clearTimeout(timeout);
    notification.remove();
  };
  notification.onclick = dismiss;
  notification.onkeydown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      dismiss();
    }
  };
  notification.append(message);
  document.body.append(notification);
}
