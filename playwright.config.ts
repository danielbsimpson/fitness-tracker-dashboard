import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5193/fitness-tracker-dashboard/';

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  use: {
    baseURL,
    channel: process.env.BROWSER_CHANNEL || undefined,
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5193 --strictPort',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
