async function openSettings(page, id, kind) {
  const toggle = page.locator(`#${id}-${kind}-title`);
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
}
export const openSimulationSettings = (page, id) => openSettings(page, id, 'simulation');
export const openPriceSettings = (page, id) => openSettings(page, id, 'prices');
