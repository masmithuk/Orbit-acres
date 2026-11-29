import { expect, test } from '@playwright/test';

test('smoke: play a short run, survive a wave, reload and continue', async ({ page }) => {
  await page.goto('/?seed=42');

  await page.getByTestId('new-run').click();
  await expect(page.getByTestId('hud-day')).toHaveText('Day 1');

  // Clear a wild tile next to the start area.
  const tile = page.locator('.tile[data-x="5"][data-y="6"]');
  const cashBefore = await cashNow(page);
  await tile.click();
  await expect(tile).toHaveClass(/selected/);
  await expect(page.getByTestId('tile-panel')).toBeVisible();
  await page.getByTestId('tile-panel').getByRole('button', { name: /^Clear land/ }).click();
  await expect(page.getByTestId('tile-panel')).toBeHidden();
  await expect(tile).not.toHaveClass(/selected/);
  await expect(tile).toHaveClass(/tile-cleared/);
  expect(await cashNow(page)).toBeLessThan(cashBefore);

  // Buy 1 spudroot seed.
  const seedRow = page.locator('.good', { hasText: 'Spudroot seed' });
  // Cancel leaves everything untouched; Confirm dispatches.
  const cashPreBuy = await cashNow(page);
  await page.getByTestId('buy-seed:spudroot').click();
  await expect(page.getByTestId('confirm-dialog')).toContainText(/^Buy 1 × .*Spudroot seed for [\d.]+\? Cash after: [\d.]+/);
  await page.getByTestId('cancel-buy').click();
  await expect(page.getByTestId('confirm-dialog')).toBeHidden();
  expect(await cashNow(page)).toBe(cashPreBuy);
  await expect(seedRow.locator('.good-name')).toHaveText(/×4/);
  await page.getByTestId('buy-seed:spudroot').click();
  await page.getByTestId('confirm-buy').click();
  // Orders now arrive after the supplier's delay (3 days); until then the silo is unchanged.
  await expect(seedRow.locator('.good-name')).toHaveText(/×4/);

  // Plant it.
  await tile.click();
  await page.getByTestId('tile-panel').getByRole('button', { name: /^Plant .*Spudroot/ }).click();
  await expect(tile).toHaveClass(/tile-plot/);

  // Fast-forward until ready, then harvest.
  await fastForwardUntil(page, () => tile.evaluate((el) => el.classList.contains('ready')));
  await expect(seedRow.locator('.good-name')).toHaveText(/×4/); // 3 left after planting + the delivered seed
  await tile.click();
  await page.getByTestId('tile-panel').getByRole('button', { name: 'Harvest' }).click();

  // Sell the harvest.
  const cropRow = page.locator('.good', { hasText: /Spudroot ×/ }).filter({ hasNotText: 'seed' });
  await expect(cropRow.getByRole('button', { name: /^Buy / })).toHaveCount(0); // produce is sell-only
  const cashPreSell = await cashNow(page);
  await cropRow.getByRole('button', { name: /^Sell / }).click(); // sells immediately, no confirm
  expect(await cashNow(page)).toBeGreaterThan(cashPreSell);

  // Fast-forward to the wave.
  await fastForwardUntil(page, () => page.getByTestId('battle-bar').isVisible());
  await expect(page.getByTestId('battle-bar')).toBeVisible();
  await page.getByTestId('battle-speed').click(); // x2

  // Battle finishes -> results (repelled or lost, either is fine).
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('results-continue').click();

  await expect(page.getByTestId('results')).toBeHidden();
  if ((await page.getByTestId('game-over').count()) > 0) return;

  const day = await page.getByTestId('hud-day').innerText();
  const cash = await cashNow(page);

  await page.reload();
  await page.getByTestId('continue').click();
  await expect(page.getByTestId('hud-day')).toHaveText(day);
  expect(await cashNow(page)).toBe(cash);
});

async function cashNow(page: import('@playwright/test').Page): Promise<number> {
  const txt = await page.getByTestId('hud-cash').innerText();
  return Number(txt.replace(/[^0-9.-]/g, ''));
}

async function fastForwardUntil(page: import('@playwright/test').Page, done: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 40; i++) {
    if (await done()) return;
    const ff = page.getByTestId('ff');
    if (await ff.isEnabled()) {
      const dayBefore = await page.getByTestId('hud-day').innerText();
      await ff.click();
      // Wait for the fast-forward to take effect: the day moves on or a battle starts.
      await expect
        .poll(async () => (await page.getByTestId('hud-day').innerText()) !== dayBefore || (await done()), { timeout: 10_000 })
        .toBe(true);
    }
  }
  throw new Error('fast-forward condition never met');
}
