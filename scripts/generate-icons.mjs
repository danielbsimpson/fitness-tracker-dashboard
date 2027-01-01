import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const publicDir = new URL('../public/', import.meta.url);
const svg = readFileSync(new URL('icon.svg', publicDir), 'utf8');
const browser = await chromium.launch();

try {
  const page = await browser.newPage();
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
