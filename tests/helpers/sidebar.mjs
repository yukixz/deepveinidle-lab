export async function openMenu(page) {
  const toggle = page.locator('#sidebar-toggle');
  if ((await toggle.isVisible()) && !(await page.locator('#sidebar-drawer').isVisible())) {
    await toggle.click();
    return true;
  }
  return false;
}

export async function clickMenu(page, selector) {
  await openMenu(page);
  await page.locator(selector).click();
}

export async function selectLanguage(page, language) {
  const opened = await openMenu(page);
  await page.locator('#language').selectOption(language);
  if (opened) await page.locator('#sidebar-close').click();
}
