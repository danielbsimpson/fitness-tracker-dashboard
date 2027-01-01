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

test('exercise title swaps rows for this gym and reviews changes after entry', async ({ page }) => {
  await page.getByRole('button', { name: /Chest-supported incline DB row/ }).click();
  const picker = page.getByRole('combobox', { name: /Swap .* for this workout at Office/ });
  await expect(picker.locator('option')).toContainText([
    'Chest-supported incline DB row', 'Pendlay barbell row', 'Wide-grip seated cable row',
    'Close-grip seated cable row', 'Wide-elbow incline DB row', 'More swap options',
  ]);
  await expect(picker).not.toContainText('Smith machine');
  await picker.selectOption('pendlay-barbell-row');
  await expect(page.getByLabel('Pendlay barbell row set 1 weight')).toBeVisible();
  await picker.selectOption('chest-supported-row');
  await expect(page.getByText(/Today only/)).toHaveCount(0);
  const weight = page.getByLabel('Chest-supported incline DB row set 1 weight');
  await weight.fill('35');
  await picker.selectOption('pendlay-barbell-row');
  const review = page.getByRole('dialog', { name: /Swap exercise/ });
  await expect(review.getByRole('button', { name: /Pendlay barbell row/, pressed: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(weight).toHaveValue('35');
});

test('home back swaps work in both directions across rows and pulldowns', async ({ page }) => {
  await page.getByRole('button', { name: 'Switch gym from Office to Apartment' }).first().click();
  await page.getByRole('button', { name: /Chest-supported incline DB row/ }).click();
  const picker = page.getByRole('combobox', { name: /Swap .* for this workout at Apartment/ });
  await expect(picker).not.toContainText('Wide-grip seated cable row');
  await picker.selectOption({ label: 'Home pulley neutral-grip lat pulldown' });
  await expect(picker).toHaveAccessibleName(/Swap Home pulley neutral-grip lat pulldown/);
  await picker.selectOption({ label: 'Bent-over barbell row' });
  await expect(picker).toHaveAccessibleName(/Swap Bent-over barbell row/);
  await expect(picker).toContainText('Home pulley single-arm pulldown');
  await expect(picker).toContainText('Home pulley straight-arm pulldown');
});

for (const width of [320, 1280]) {
  test(`workout browser preserves the active lift at ${width}px`, async ({ page }) => {
    const height = width === 320 ? 568 : 844;
    await page.setViewportSize({ width, height });
    await page.getByRole('button', { name: /Conventional deadlift/ }).click();
    const weight = page.getByLabel('Conventional deadlift set 1 weight');
    await expect(weight).toBeVisible();
    const trigger = page.getByRole('button', { name: 'Change workout' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Select workout' });
    await expect(dialog).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(width);
    const expectedTop = (height - box.height) / (width === 320 ? 1 : 2);
    expect(Math.abs(box.y - expectedTop)).toBeLessThan(2);
    await dialog.getByLabel('Training week').selectOption('1');
    await dialog.getByText(/View exercises/).click();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(weight).toBeVisible();
    await trigger.click();
    await expect(dialog.getByLabel('Training week')).toHaveValue('0');
    await expect(dialog.getByRole('list')).toBeHidden();
    await dialog.getByRole('button', { name: /Tue 12\/29/ }).click();
    await dialog.getByRole('button', { name: 'Open workout' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('heading', { name: /Tuesday - Easy Muay Thai/ })).toBeVisible();
    await trigger.click();
    await dialog.getByRole('button', { name: 'Jump to Today' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('heading', { name: /Wednesday - Easy bike/ })).toBeVisible();
  });
}

test('Details hides the three sections without closing the current lift', async ({ page }) => {
  const details = page.getByRole('button', { name: 'Details', exact: true });
  const sections = ['Session details', 'Recovery check-in', 'Training phase'].map((name) =>
    page.getByText(name, { exact: true })
  );
  await expect(details).toHaveAttribute('aria-expanded', 'false');
  for (const section of sections) await expect(section).toBeHidden();
  await page.getByRole('button', { name: /Conventional deadlift/ }).click();
  await details.click();
  await expect(details).toHaveAttribute('aria-expanded', 'true');
  for (const section of sections) await expect(section).toBeVisible();
  await sections[0].click();
  await expect(page.getByLabel('Session status')).toBeVisible();
  await details.click();
  await expect(page.getByLabel('Session status')).toBeHidden();
  await expect(page.getByLabel('Conventional deadlift set 1 weight')).toBeVisible();
});

test('add an exercise at the current gym and keep its log after reload', async ({ page }) => {
  const picker = page.getByRole('combobox', { name: 'Add Exercise at Office' });
  const lift = 'Cable leg press machine';
  await expect(picker).toBeVisible();
  await expect(picker.locator('option')).not.toContainText(['Smith machine squat']);
  await picker.selectOption({ label: lift });
  const weight = page.getByLabel(lift + ' set 1 weight');
  await expect(weight).toBeFocused();
  await weight.fill('95');
  await weight.blur();
  await page.getByRole('button', { name: 'Add set to ' + lift }).click();
  await expect(page.getByLabel(lift + ' set 2 weight')).toBeFocused();
  await expect(picker.locator('option')).not.toContainText([lift]);
  await page.reload();
  if (!(await weight.isVisible())) await page.getByRole('button', { name: new RegExp(lift) }).click();
  await expect(weight).toHaveValue('95');
});

test('changing gyms updates the add picker and an untouched addition can be removed', async ({ page }) => {
  await page.getByRole('button', { name: 'Switch gym from Office to Apartment' }).first().click();
  const picker = page.getByRole('combobox', { name: 'Add Exercise at Apartment' });
  await expect(picker).not.toContainText('Cable leg press machine');
  await picker.selectOption({ label: 'Smith machine squat' });
  const weight = page.getByLabel('Smith machine squat set 1 weight');
  await expect(weight).toBeFocused();
  await page.getByText('Exercise options', { exact: true }).click();
  await page.getByRole('button', { name: 'Remove exercise' }).click();
  await expect(weight).toHaveCount(0);
  await expect(picker).toContainText('Smith machine squat');
});

test('add picker suggests Wednesday muscles first and alphabetizes both groups', async ({ page }) => {
  const picker = page.getByRole('combobox', { name: 'Add Exercise at Office' });
  const groups = picker.locator('optgroup');
  await expect(groups.first()).toHaveAttribute('label', 'Suggested');
  await expect(groups.last()).toHaveAttribute('label', 'Other exercises');
  await expect(groups.first()).toContainText('Neutral-grip lat pulldown');
  await expect(groups.last()).toContainText('Cable leg press machine');
  const names = await picker.locator('optgroup option').allTextContents();
  expect(new Set(names).size).toBe(names.length);
  for (const group of await groups.all()) {
    const options = await group.locator('option').allTextContents();
    expect(options).toEqual([...options].sort((a, b) => a.localeCompare(b)));
  }
});

test('header artwork follows the selected workout and actual mode', async ({ page }) => {
  const figure = page.locator('.session-figure img');
  await expect(figure).toHaveAttribute('src', /bike\.webp/);
  await page.getByPlaceholder('Mode', { exact: true }).fill('StairMaster');
  await expect(figure).toHaveAttribute('src', /stairs\.webp/);
  await page.getByRole('button', { name: 'Change workout' }).click();
  const dialog = page.getByRole('dialog', { name: 'Select workout' });
  await dialog.getByRole('button', { name: /Fri 1\/1/ }).click();
  await dialog.getByRole('button', { name: 'Open workout' }).click();
  await expect(figure).toHaveAttribute('src', /mobility\.webp/);
  await expect.poll(() => figure.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(async () => {
      const image = (await figure.boundingBox())!;
      const controls = (await page.locator('.session-controls').boundingBox())!;
      expect(image.width).toBeGreaterThan(80);
      expect(controls.x + controls.width).toBeLessThan(image.x);
    }).toPass({ timeout: 2000 });
  }
});

test('the app replaces a stale tab icon when the current bundle starts', async ({ page }) => {
  await page.route('**/fitness-tracker-dashboard/', async route => {
    const response = await route.fetch();
    const html = (await response.text()).replace(
      /<link rel="icon"[^>]*>/,
      '<link rel="icon" type="image/svg+xml" href="./icon.svg">'
    );
    await route.fulfill({ response, body: html });
  });
  await page.reload();
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /^data:image\/png;base64,/, { timeout: 2000 });
});

test('dashboard navigation leaves only the DS Fit favicon after a stale icon is restored', async ({ page }) => {
  await page.evaluate(() => {
    const stale = document.createElement('link');
    stale.rel = 'shortcut icon';
    stale.href = './icon.svg';
    document.head.append(stale);
    location.hash = 'dashboard';
  });
  const icons = page.locator('link[rel~="icon"]');
  await expect(icons).toHaveCount(1, { timeout: 2000 });
  await expect(icons).toHaveAttribute('href', /^data:image\/png;base64,/);
});

test('cardio swaps update the workout and timer, persist, and restore without changing targets', async ({ page }) => {
  const card = page.locator('#cardio');
  const picker = card.getByRole('combobox', { name: 'Swap cardio for this workout' });
  const targets = await card.getByText(/min planned/).innerText();
  await expect(picker).toContainText('Easy elliptical');
  await expect(picker).not.toContainText('Manual treadmill');
  await picker.selectOption({ label: 'Outdoor run' });
  await expect(page.locator('.alpine-today-title')).toContainText('Outdoor run');
  await expect(page.locator('.session-figure img')).toHaveAttribute('src', /jog\.webp/);
  await expect(card.getByText(/min planned/)).toHaveText(targets);
  await page.reload();
  await expect(picker).toHaveValue('Outdoor run');
  await card.getByRole('button', { name: 'Launch cardio timer' }).click();
  await expect(page.getByRole('dialog', { name: 'Gym Timers' })).toContainText('Outdoor run');
  await page.keyboard.press('Escape');
  await picker.selectOption({ label: 'Easy elliptical' });
  await expect(page.locator('.session-figure img')).toHaveAttribute('src', /elliptical\.webp/);
  await card.getByRole('button', { name: /Restore Easy bike/ }).click();
  await expect(picker).toHaveValue('');
  await expect(page.locator('.alpine-today-title')).toContainText('Easy bike');
  await picker.selectOption({ label: 'Outdoor run' });
  await card.getByLabel('Actual min').fill('15');
  await expect(card.getByLabel('Actual mode')).toHaveValue('Outdoor run');
  await expect(picker).toHaveCount(0);
});

test('a swap keeps intervals and never treats an outdoor run as a treadmill test', async ({ page }) => {
  const dialog = page.getByRole('dialog', { name: 'Select workout' });
  const openDay = async (day: RegExp) => {
    await page.getByRole('button', { name: 'Change workout' }).click();
    await dialog.getByLabel('Training week').selectOption('1');
    await dialog.getByRole('button', { name: day }).click();
    await dialog.getByRole('button', { name: 'Open workout' }).click();
  };
  const picker = page.getByRole('combobox', { name: 'Swap cardio for this workout' });
  await openDay(/^Mon /);
  await expect(picker).toContainText('Manual treadmill');
  await picker.selectOption({ label: 'Outdoor run' });
  await page.getByRole('button', { name: 'Launch Interval Timer' }).click();
  const timer = page.getByRole('dialog', { name: 'Gym Timers' });
  await expect(timer).toContainText('Outdoor run');
  await expect(timer).toContainText('Hard Interval 4/4');
  await page.keyboard.press('Escape');

  await openDay(/^Thu /);
  const testButton = page.getByRole('button', { name: 'Launch Test Timer' });
  await expect(testButton).toBeVisible();
  await picker.selectOption({ label: 'Outdoor run' });
  await expect(testButton).toBeHidden();
  await expect(page.getByRole('button', { name: 'Launch cardio timer' })).toBeVisible();
  await picker.selectOption({ value: '' });
  await expect(testButton).toBeVisible();
  await openDay(/^Mon /);
  await expect(picker).toHaveValue('Outdoor run');
});
