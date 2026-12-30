import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // Wednesday in the default warm-up week.
  await page.clock.setFixedTime(new Date(2026, 11, 30, 12));
  await page.goto('./');
});

test('gym timers own keyboard focus and return it on dismissal', async ({ page }) => {
  const trigger = page.getByRole('button', { name: /Open gym timers/ });
  const dialog = page.getByRole('dialog', { name: 'Gym Timers' });
  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(dialog.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.getByRole('button', { name: 'Close gym timers' }).click();
  await expect(trigger).toBeFocused();
});

for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
  test(`focused set and lift name remain readable at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.getByRole('button', { name: /Conventional deadlift/ }).click();
    const input = page.getByLabel('Conventional deadlift set 1 weight');
    await expect(input).toBeFocused();
    await expect(input).toBeInViewport({ ratio: 1 });
    const header = await page.locator('header:visible').boundingBox();
    const nav = await page.getByRole('navigation').boundingBox();
    await expect.poll(async () => {
      const field = await input.boundingBox();
      const names = await page.getByText('Conventional deadlift', { exact: true })
        .evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
      return field && field.y + field.height < nav!.y && names.some(
        box => box.height > 0 && box.top >= header!.height && box.bottom <= field.y
      );
    }).toBe(true);
  });
}

test('active rest controls fit in a compact phone header', async ({ page }) => {
  await page.getByRole('button', { name: /Conventional deadlift/ }).click();
  await page.getByRole('button', { name: 'Log planned set · Conventional deadlift set 1' }).click();
  const timer = page.getByRole('group', { name: 'Conventional deadlift rest timer' });
  await expect(timer.getByRole('button', { name: /Pause/ })).toBeVisible();
  await expect(timer.getByRole('button')).toHaveCount(5);
  expect((await timer.boundingBox())!.height).toBeLessThanOrEqual(60);
  await page.setViewportSize({ width: 320, height: 568 });
  await timer.scrollIntoViewIfNeeded();
  for (const control of await timer.getByRole('button').all()) {
    await expect(control).toBeInViewport({ ratio: 1 });
  }
});

test('the entered weight and reps survive logging instead of reverting to targets', async ({ page }) => {
  await page.getByRole('button', { name: /Conventional deadlift/ }).click();
  await page.getByLabel('Conventional deadlift set 1 weight').fill('135');
  await expect(page.getByText('Uses planned reps · 8')).toBeVisible();
  await page.getByLabel('Conventional deadlift set 1 reps').fill('7');
  await expect(page.getByText('Your entry · 135 lb × 7')).toBeVisible();
  await page.getByRole('button', { name: /Log entered set/ }).click();
  await expect(page.getByRole('button', { name: 'Edit Conventional deadlift set 1' }))
    .toContainText('135 lb × 7');
});

test('program rows keep their identity when scrolled to the last column', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByRole('navigation').getByText('Program').click();
  for (const [view, fields] of [
    ['Set Log', ['Wk', 'Day', 'Exercise', 'Set']],
    ['Exercise Plan', ['Wk', 'Date', 'Exercise']],
    ['Weekly Plan', ['Wk', 'Date']],
  ] as const) {
    await page.getByRole('button', { name: new RegExp(view) }).click();
    const table = page.getByRole('table');
    await table.evaluate((el) => {
      el.parentElement!.scrollLeft = el.scrollWidth;
    });
    const row = table.getByRole('row').nth(1);
    for (const field of fields) {
      const header = table.getByRole('columnheader', { name: field, exact: true });
      const cell = row.locator(`td[data-field="${field}"]`);
      await expect(cell).toBeInViewport({ ratio: 0.99 });
      expect((await cell.boundingBox())!.x).toBeCloseTo((await header.boundingBox())!.x, 0);
    }
    await expect(row.getByRole('cell').last()).toBeInViewport();
  }
});
