import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const publicDir = new URL('../public/', import.meta.url);
const svg = readFileSync(new URL('icon.svg', publicDir), 'utf8');
const browser = await chromium.launch();

try {
  const page = await browser.newPage();
  // Render the compact wordmark with rounded corners for browser tabs.
  await page.setViewportSize({ width: 64, height: 64 });
  await page.setContent(`<style>body { margin: 0 } svg { display: block }</style>${svg}`);
  await page.screenshot({
    path: fileURLToPath(new URL('ds-fit.png', publicDir)),
    omitBackground: true,
  });

  // Embed a tab-sized copy in the app bundle for cached HTML shells.
  await page.setViewportSize({ width: 32, height: 32 });
  await page.screenshot({
    path: fileURLToPath(new URL('../src/assets/ds-fit-tab.png', publicDir)),
    omitBackground: true,
  });

  // Home-screen launchers apply their own corner masks to a full-bleed icon.
  await page.setContent(`
    <style>body { margin: 0 } svg { display: block } svg > rect { rx: 0 }</style>
    ${svg}
  `);
  for (const size of [180, 192, 512]) {
    const file = size === 180 ? 'apple-touch-icon.png' : `pwa-${size}x${size}.png`;
    await page.setViewportSize({ width: size, height: size });
    await page.screenshot({ path: fileURLToPath(new URL(file, publicDir)) });
  }
} finally {
  await browser.close();
}
