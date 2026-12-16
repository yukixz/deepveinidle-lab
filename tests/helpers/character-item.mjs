export async function chooseItem(input, id, tier = 0) {
  await input.click();
  const list = input.locator('..').getByRole('listbox');
  const option = list.locator(`[data-item-id="${id}"][data-tier="${tier}"]`);
  await option.click({ timeout: 5000 });
}
