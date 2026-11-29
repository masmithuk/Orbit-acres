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
  // Typed amount from Core Worlds: focus + typed text survive re-renders; confirm uses the typed amount.
  await page.getByTestId('chip-seed:spudroot-core').click();
  const amt = page.getByTestId('amt-seed:spudroot');
  await amt.click();
  await amt.fill('25');
  await expect(page.getByTestId('buy-seed:spudroot')).toContainText('Buy 25 ·');
  await page.waitForTimeout(500);
  await expect(amt).toBeFocused();
  await expect(amt).toHaveValue('25');
  await page.getByTestId('buy-seed:spudroot').click();
  await expect(page.getByTestId('confirm-dialog')).toContainText(/^Buy 25 × .*Spudroot seed from Core Worlds/);
  await page.getByTestId('cancel-buy').click();
  await page.getByTestId('chip-seed:spudroot-orbital').click();
  await page.getByTestId('min-seed:spudroot').click();
  await expect(amt).toHaveValue('1');
  // Cancel leaves everything untouched; Confirm dispatches.
  const cashPreBuy = await cashNow(page);
  await page.getByTestId('buy-seed:spudroot').click();
  await expect(page.getByTestId('confirm-dialog')).toContainText(
    /^Buy 1 × .*Spudroot seed from Orbital Exchange for [\d.]+ — arrives day \d+ \(in 3 days\)\. Cash after: [\d.]+/,
  );
  await page.getByTestId('cancel-buy').click();
  await expect(page.getByTestId('confirm-dialog')).toBeHidden();
  expect(await cashNow(page)).toBe(cashPreBuy);
  await expect(seedRow.locator('.good-name')).toHaveText(/×4/);
  await page.getByTestId('buy-seed:spudroot').click();
  await page.getByTestId('confirm-buy').click();
  await expect(page.getByTestId('hud-transit')).toHaveText('📦 1 arriving');
  await expect(page.getByTestId('transit-row')).toContainText(/1 × .*Spudroot seed · Orbital Exchange · arrives day \d+/);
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

  // With no seeds held, an empty cleared tile explains why nothing can be planted.
  for (let left = 4; left > 0; left--) {
    await seedRow.getByTestId('sell-seed:spudroot').click();
  }
  await expect(seedRow.locator('.good-name')).toHaveText(/×0/);
  await expect(tile).toHaveClass(/tile-cleared/);
  await tile.click();
  await expect(page.getByTestId('panel-why')).toContainText('Buy seeds');
  await tile.click(); // tapping the selected tile again deselects it
  await expect(page.getByTestId('tile-panel')).toBeHidden();
  await expect(tile).not.toHaveClass(/selected/);

  // Kepler Depot: 1-day delivery of a turret kit, then build the turret from the panel.
  const kitRow = page.locator('.good', { hasText: 'Turret kit' });
  await expect(kitRow.locator('.good-name')).toHaveText(/×1/);
  await page.getByTestId('chip-turretKit-kepler').click();
  await page.getByTestId('buy-turretKit').click();
  await expect(page.getByTestId('confirm-dialog')).toContainText(/from Kepler Depot for [\d.]+ — arrives day \d+ \(in 1 day\)\. Cash after/);
  await page.getByTestId('confirm-buy').click();
  await expect(page.getByTestId('hud-transit')).toHaveText('📦 1 arriving');
  await expect(kitRow.locator('.good-name')).toHaveText(/×1/); // not delivered yet
  await fastForwardUntil(page, async () => (await page.getByTestId('hud-transit').count()) === 0);
  await expect(page.getByTestId('transit-empty')).toHaveText('Nothing on the way');
  await expect(kitRow.locator('.good-name')).toHaveText(/×2/);
  await tile.click();
  await page.getByTestId('tile-panel').getByRole('button', { name: /^Build .*turret/ }).click();
  await expect(tile).toHaveClass(/tile-structure/);
  await expect(kitRow.locator('.good-name')).toHaveText(/×1/);

  // A render while an amount input is focused must rebuild the market (fresh transit/prices) and keep focus + typed text.
  const amt2 = page.getByTestId('amt-seed:spudroot');
  await amt2.click();
  await amt2.fill('7');
  await page.locator('[data-testid=transit-row], [data-testid=transit-empty]').first().evaluate((e) => { (e as unknown as { __old: boolean }).__old = true; });
  const dayBefore = Number((await page.getByTestId('hud-day').innerText()).replace(/\D/g, ''));
  await page.getByTestId('ff').dispatchEvent('click'); // no blur: mimics iOS tap while the keyboard is up
  await expect.poll(async () => Number((await page.getByTestId('hud-day').innerText()).replace(/\D/g, '')) > dayBefore || (await page.getByTestId('battle-bar').isVisible())).toBe(true);
  await expect(page.locator('[data-testid=transit-row], [data-testid=transit-empty]').first()).not.toHaveJSProperty('__old', true);
  await expect(amt2).toHaveValue('7');
  await expect(amt2).toBeFocused();
  await page.getByTestId('min-seed:spudroot').click();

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
