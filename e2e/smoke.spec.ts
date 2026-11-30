import { expect, test } from '@playwright/test';

test('smoke: play a short run, survive a wave, reload and continue', async ({ page }) => {
  const errors: string[] = [];
  // Console errors, except the browser's own fetch of the (absent) favicon; other failed loads are checked by URL.
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto('/?seed=42');

  await page.getByTestId('new-run').click();
  await expect(page.getByTestId('hud-day')).toHaveText('Day 1');

  // The outer ring is the Landing zone: styled, explained, and offers no actions.
  const ringTile = page.locator('.tile[data-x="0"][data-y="6"]');
  await expect(ringTile).toHaveClass(/tile-landing/);
  await expect(page.getByTestId('map-legend')).toContainText('Landing zone — aliens land here');
  await ringTile.click();
  await expect(page.getByTestId('panel-why')).toHaveText('Landing zone — aliens land here');
  await expect(page.getByTestId('tile-panel').getByRole('button')).toHaveCount(0);
  await ringTile.click();
  await expect(page.getByTestId('tile-panel')).toBeHidden();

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

  // Next day until ready, then harvest.
  await nextDayUntil(page, () => tile.evaluate((el) => el.classList.contains('ready')));
  await expect(seedRow.locator('.good-name')).toHaveText(/×4/); // 3 left after planting + the delivered seed
  await tile.click();
  await page.getByTestId('tile-panel').getByRole('button', { name: 'Harvest' }).click();

  // Sell the harvest.
  const cropRow = page.locator('.good', { hasText: /Spudroot ×/ }).filter({ hasNotText: 'seed' });
  await expect(cropRow.getByRole('button', { name: /^Buy / })).toHaveCount(1); // produce is buyable too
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
  await expect(kitRow.getByTestId('info-turretKit')).toContainText('range');
  await page.getByTestId('chip-turretKit-kepler').click();
  await page.getByTestId('buy-turretKit').click();
  await expect(page.getByTestId('confirm-stats')).toHaveText(/^Builds a turret · range \d+ · damage \d+/);
  await expect(page.getByTestId('confirm-dialog')).toContainText(/from Kepler Depot for [\d.]+ — arrives day \d+ \(in 1 day\)\. Cash after/);
  await page.getByTestId('confirm-buy').click();
  await expect(page.getByTestId('hud-transit')).toHaveText('📦 1 arriving');
  await expect(kitRow.locator('.good-name')).toHaveText(/×1/); // not delivered yet
  await nextDayUntil(page, async () => (await page.getByTestId('hud-transit').count()) === 0);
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
  await page.getByTestId('next-day').dispatchEvent('click'); // no blur: mimics iOS tap while the keyboard is up
  await expect.poll(async () => Number((await page.getByTestId('hud-day').innerText()).replace(/\D/g, '')) > dayBefore || (await page.getByTestId('battle-bar').isVisible())).toBe(true);
  await expect(page.locator('[data-testid=transit-row], [data-testid=transit-empty]').first()).not.toHaveJSProperty('__old', true);
  await expect(amt2).toHaveValue('7');
  await expect(amt2).toBeFocused();
  await page.getByTestId('min-seed:spudroot').click();

  // Next day until the wave.
  await nextDayUntil(page, () => page.getByTestId('battle-bar').isVisible());
  await expect(page.getByTestId('battle-bar')).toBeVisible();
  // Aliens are drawn by the overlay (sprites), not as tile glyphs.
  await expect(page.locator('.alien-sprite')).not.toHaveCount(0);
  await expect(page.getByTestId('farmer-sprite')).toHaveCount(1);
  await expect(page.locator('.tile', { hasText: /👾|🦇|🦀/ })).toHaveCount(0);
  await page.getByTestId('battle-pause').click();
  await expect(page.getByTestId('battle-pause')).toHaveText(/Play/);
  await page.getByTestId('battle-speed-4').click(); // resumes at x4

  // Battle finishes -> results (repelled or lost, either is fine).
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 30_000 });
  expect(errors).toEqual([]);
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

/** Presses Next day until `done()` holds (bounded). One press = one day, so the bound is generous. */
async function nextDayUntil(page: import('@playwright/test').Page, done: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 60; i++) {
    if (await done()) return;
    const next = page.getByTestId('next-day');
    if (await next.isEnabled()) {
      const dayBefore = await page.getByTestId('hud-day').innerText();
      await next.click();
      // The day moves on by one, or a battle starts.
      await expect
        .poll(async () => (await page.getByTestId('hud-day').innerText()) !== dayBefore || (await done()), { timeout: 10_000 })
        .toBe(true);
    }
  }
  throw new Error('next-day condition never met');
}

test('bulk: plant 3 tiles via select mode (drag), harvest all with preview, result shows amounts', async ({ page }) => {
  await page.goto('/?seed=42');
  await page.getByTestId('new-run').click();
  await expect(page.getByTestId('hud-day')).toHaveText('Day 1');

  await page.getByTestId('select-toggle').click();
  await expect(page.getByTestId('selection-count')).toHaveText('Select mode: tap or drag tiles');

  // Drag across three cleared tiles in row y=6.
  const centre = async (x: number, y: number) => {
    const box = await page.locator(`.tile[data-x="${x}"][data-y="${y}"]`).boundingBox();
    return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
  };
  const a = await centre(6, 6);
  const c = await centre(8, 6);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(c.x, c.y, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId('selection-count')).toHaveText('3 tiles selected');
  await expect(page.locator('.tile.picked')).toHaveCount(3);
  await page.locator('.tile[data-x="7"][data-y="6"]').click(); // tap toggles one off...
  await expect(page.getByTestId('selection-count')).toHaveText('2 tiles selected');
  await page.locator('.tile[data-x="7"][data-y="6"]').click(); // ...and back on
  await expect(page.getByTestId('selection-count')).toHaveText('3 tiles selected');

  await page.getByTestId('bulk-sel-plant').click();
  await page.getByTestId('bulk-sel-plant-spudroot').click();
  await expect(page.getByTestId('bulk-lines')).toContainText('Plant 3 tiles');
  await expect(page.getByTestId('bulk-lines')).toContainText('Seeds used: 3 🥔');
  await page.getByTestId('bulk-cancel').click();
  await expect(page.locator('.tile.tile-plot')).toHaveCount(0); // cancel changes nothing
  await page.getByTestId('bulk-sel-plant').click();
  await page.getByTestId('bulk-sel-plant-spudroot').click();
  await page.getByTestId('bulk-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Plant 3 tiles');
  await expect(page.locator('.tile.tile-plot')).toHaveCount(3);

  // Leaving select mode clears the selection.
  await page.getByTestId('select-toggle').click();
  await expect(page.locator('.tile.picked')).toHaveCount(0);
  await expect(page.getByTestId('tile-panel')).toBeHidden();

  await nextDayUntil(page, () => page.getByTestId('bulk-harvest-all').isVisible());
  await expect(page.getByTestId('bulk-harvest-all')).toHaveText('Harvest all (3)');
  await page.getByTestId('bulk-harvest-all').click();
  await expect(page.getByTestId('bulk-lines')).toContainText('Harvest 3 tiles: +12 🥔 Spudroot');
  await page.getByTestId('bulk-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Harvest 3 tiles: +12 🥔 Spudroot');
  await expect(page.getByTestId('bulk-harvest-all')).toHaveCount(0);
  await expect(page.locator('.good', { hasText: /Spudroot ×/ }).filter({ hasNotText: 'seed' }).locator('.good-name')).toHaveText(/×12/);
});

test('market search/sort and tech filter/sort; search keeps focus across a tick', async ({ page }) => {
  await page.goto('/?seed=42');
  await page.getByTestId('new-run').click();
  await expect(page.getByTestId('hud-day')).toHaveText('Day 1');

  // Market: search "turret" shows only Turret kit.
  const search = page.getByTestId('market-search');
  await search.click();
  await search.pressSequentially('turret');
  await expect(page.locator('.good')).toHaveCount(1);
  await expect(page.locator('.good')).toContainText('Turret kit');
  // A re-render (day tick) keeps focus and the typed text.
  const day = Number((await page.getByTestId('hud-day').innerText()).replace(/\D/g, ''));
  await page.getByTestId('next-day').dispatchEvent('click');
  await expect.poll(async () => Number((await page.getByTestId('hud-day').innerText()).replace(/\D/g, '')) > day || (await page.getByTestId('battle-bar').isVisible())).toBe(true);
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('turret');
  // Empty state + Clear filters.
  await search.fill('zzzz');
  await expect(page.getByTestId('market-empty')).toContainText('No goods match');
  await page.getByTestId('market-clear-filters').click();
  await expect(search).toHaveValue('');
  await expect(page.locator('.good').first()).toBeVisible();
  // Non-default sort: flat list, section headings hidden, In transit stays on top.
  await page.getByTestId('market-sort').selectOption('priceAsc');
  await expect(page.getByTestId('section-seeds')).toHaveCount(0);
  await expect(page.getByTestId('section-transit')).toBeVisible();

  // Tech: Affordable chip + Cost low->high lists the cheapest affordable first.
  await page.locator('.tab[data-tab="tech"]').click();
  await page.getByTestId('tech-chip-affordable').click();
  await page.getByTestId('tech-sort').selectOption('costAsc');
  const costs = (await page.locator('.tech-body .tech:not(.ticket) em').allInnerTexts()).map((t) => Number(t.split(' ')[0]));
  expect(costs.length).toBeGreaterThan(0);
  expect(costs).toEqual([...costs].sort((a, b) => a - b));
  await expect(page.locator('.tech-body .tech:not(.ticket)').first()).toContainText(/Better Seeds/);
  await page.getByTestId('tech-search').fill('zzzz');
  await expect(page.getByTestId('tech-empty')).toContainText('No tech matches');
  await expect(page.getByTestId('tech-ticket')).toHaveCount(0); // search does not match the ticket
  await page.getByTestId('tech-clear-filters').click();
  await expect(page.getByTestId('tech-ticket')).toBeVisible();
});

test('buy a harvested crop: trade-only warning in the confirm dialog, order goes in transit', async ({ page }) => {
  await page.goto('/?seed=42');
  await page.getByTestId('new-run').click();
  await expect(page.getByTestId('hud-day')).toHaveText('Day 1');
  await expect(page.getByTestId('warn-spudroot')).toContainText('Trade only');
  await page.getByTestId('buy-spudroot').click();
  await expect(page.getByTestId('confirm-dialog')).toContainText(/^Buy 1 × .*Spudroot from /);
  await expect(page.getByTestId('confirm-warning')).toHaveCount(2);
  await expect(page.getByTestId('confirm-warning').first()).toContainText("Harvested crop: can't be planted. Buy 🌱 Spudroot seed to plant — this is for trading.");
  await expect(page.getByTestId('confirm-warning').nth(1)).toContainText(/Spoils about \d+%\/day in storage\./);
  await page.getByTestId('confirm-buy').click();
  await expect(page.getByTestId('hud-transit')).toHaveText('📦 1 arriving');
  await expect(page.getByTestId('transit-row')).toContainText(/1 × .*Spudroot · .* · arrives day \d+/);
});

test('select mode: panel updates after time advances (crops become ready -> Harvest N offered)', async ({ page }) => {
  await page.goto('/?seed=42');
  await page.getByTestId('new-run').click();
  await page.getByTestId('select-toggle').click();
  for (const x of [6, 7, 8]) await page.locator(`.tile[data-x="${x}"][data-y="6"]`).click();
  await expect(page.getByTestId('selection-count')).toHaveText('3 tiles selected');
  await page.getByTestId('bulk-sel-plant').click();
  await page.getByTestId('bulk-sel-plant-spudroot').click();
  await page.getByTestId('bulk-confirm').click();
  await expect(page.locator('.tile.tile-plot')).toHaveCount(3);
  // Selection persists; nothing to harvest yet.
  await expect(page.getByTestId('selection-count')).toHaveText('3 tiles selected');
  await expect(page.getByTestId('bulk-sel-harvest')).toHaveCount(0);
  await nextDayUntil(page, () => page.locator('.tile.ready').first().isVisible());
  await expect(page.getByTestId('selection-count')).toHaveText('3 tiles selected');
  await expect(page.getByTestId('bulk-sel-harvest')).toHaveText('Harvest 3');
  await expect(page.getByTestId('selection-status')).toContainText('3 ready');
});

test('next day: one press advances exactly one day and the ticker shows it; single-tile panel refreshes', async ({ page }) => {
  await page.goto('/?seed=42');
  await page.getByTestId('new-run').click();
  await expect(page.getByTestId('next-day')).toHaveText('Next day ▶');
  const t = page.locator('.tile[data-x="6"][data-y="6"]');
  await t.click();
  await page.getByTestId('tile-panel').getByRole('button', { name: /^Plant .*Spudroot/ }).click();
  await t.click();
  await expect(page.getByTestId('tile-status')).toContainText('1 growing: ready in 3 days');
  await page.getByTestId('next-day').click();
  await expect(page.getByTestId('tile-status')).toContainText('1 growing: ready in 2 days');
  await expect(page.getByTestId('hud-day')).toHaveText('Day 2');
  await expect(page.locator('.ticker')).toContainText('Day 2.');
  await page.getByTestId('next-day').click();
  await expect(page.getByTestId('hud-day')).toHaveText('Day 3');

  await nextDayUntil(page, () => t.evaluate((e) => e.classList.contains('ready')));
  await expect(page.getByTestId('tile-status')).toContainText('1 ready');
  await expect(page.getByTestId('tile-panel').getByRole('button', { name: 'Harvest' })).toBeVisible();
});

test('select mode: with no seeds held the panel status changes every day', async ({ page }) => {
  await page.goto('/?seed=42');
  await page.getByTestId('new-run').click();
  await page.getByTestId('select-toggle').click();
  for (const x of [6, 7, 8, 9]) await page.locator(`.tile[data-x="${x}"][data-y="6"]`).click();
  await page.getByTestId('bulk-sel-plant').click();
  await page.getByTestId('bulk-sel-plant-spudroot').click();
  await page.getByTestId('bulk-confirm').click();
  await expect(page.locator('.tile.tile-plot')).toHaveCount(4);
  const status = page.getByTestId('selection-status');
  await expect(status).toContainText('4 growing');
  let prev = await status.innerText();
  for (let i = 0; i < 3; i++) {
    await page.getByTestId('next-day').click();
    await expect.poll(async () => status.innerText()).not.toBe(prev);
    prev = await status.innerText();
  }
  await expect(status).toContainText('4 ready');
  await expect(page.getByTestId('bulk-sel-harvest')).toHaveText('Harvest 4');
});

test('storage view: silo tile and HUD label show contents, capacity and Market link', async ({ page }) => {
  await page.goto('/?seed=42');
  await page.getByTestId('new-run').click();

  await page.locator('.tile[data-x="8"][data-y="7"]').click();
  const view = page.getByTestId('tile-panel').getByTestId('storage-view');
  await expect(view).toContainText('Spudroot seed ×4');
  await expect(view).toContainText(/Silos 1 × 100 \+ House 10 = 110 · used 5 \(held 5 \+ in transit 0\) · free 105/);
  await page.locator('.tile[data-x="7"][data-y="7"]').click();
  await expect(page.getByTestId('tile-panel').getByTestId('storage-view')).toContainText('Turret kit ×1');

  await page.getByTestId('storage-market-turretKit').click();
  await expect(page.getByTestId('market-search')).toHaveValue('Turret kit');
  await expect(page.getByTestId('buy-turretKit')).toBeVisible();

  await page.getByTestId('hud-storage').click();
  const dlg = page.getByTestId('storage-dialog');
  await expect(dlg).toContainText('Spudroot seed ×4');
  await expect(dlg).toContainText('Silos 1 × 100 + House 10 = 110');
  await page.getByTestId('storage-close').click();
  await expect(dlg).toBeHidden();
});

test('silo kit: buy from Kepler, delivered next day, build a second silo, HUD capacity rises by 100', async ({ page }) => {
  await page.goto('/?seed=42');
  await page.getByTestId('new-run').click();
  const hud = page.getByTestId('hud-storage');
  const capOf = async () => Number((await hud.innerText()).split('/')[1]);
  const capBefore = await capOf();

  const kitRow = page.locator('.good', { hasText: 'Silo kit' });
  await expect(kitRow.getByTestId('info-siloKit')).toContainText('Builds a silo · +100 storage · HP 60');
  await page.getByTestId('chip-siloKit-kepler').click();
  await page.getByTestId('buy-siloKit').click();
  await expect(page.getByTestId('confirm-dialog')).toContainText(/Silo kit from Kepler Depot .*\(in 1 day\)/);
  await page.getByTestId('confirm-buy').click();
  await expect(page.getByTestId('hud-transit')).toHaveText('📦 1 arriving');
  await nextDayUntil(page, async () => (await page.getByTestId('hud-transit').count()) === 0);
  await expect(kitRow.locator('.good-name')).toHaveText(/×1/);

  const tile = page.locator('.tile[data-x="6"][data-y="6"]');
  await tile.click();
  await page.getByTestId('tile-panel').getByRole('button', { name: /^Build .*silo/ }).click();
  await expect(tile).toHaveClass(/tile-structure/);
  expect(await capOf()).toBe(capBefore + 100);
  await tile.click();
  await expect(page.getByTestId('tile-panel').getByTestId('storage-cap')).toContainText(/^Silos 2 × 100 \+ House 10 = 210/);
});

test('tampered save: notice shown, save cleared, new game starts', async ({ page }) => {
  await page.goto('/?seed=42');
  await page.getByTestId('new-run').click();
  await expect(page.getByTestId('hud-day')).toHaveText('Day 1');
  const stored = await page.evaluate(() => localStorage.getItem('orbit-acres:save'));
  expect(stored).toMatch(/^OA1\./);

  await page.evaluate(() => {
    const raw = localStorage.getItem('orbit-acres:save')!;
    const [tag, payload, sum] = raw.split('.');
    const i = Math.floor(payload!.length / 2);
    localStorage.setItem('orbit-acres:save', `${tag}.${payload!.slice(0, i)}${payload![i] === 'A' ? 'B' : 'A'}${payload!.slice(i + 1)}.${sum}`);
  });
  await page.reload();
  await expect(page.getByTestId('continue')).toHaveCount(0);
  await expect(page.getByText('Save data was modified or damaged — starting fresh')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('orbit-acres:save'))).toBeNull();
  await page.getByTestId('new-run').click();
  await expect(page.getByTestId('hud-day')).toHaveText('Day 1');
});
