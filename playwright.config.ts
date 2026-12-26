import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: process.env.TEST_BASE_URL ?? 'http://localhost:5173',
    viewport: { width: 1440, height: 1000 },
    channel: process.env.PLAYWRIGHT_CHANNEL,
    launchOptions: {
      args: [
        '--enable-webgl',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    },
  },
  webServer: {
    command: process.env.TEST_BASE_URL ? 'npm start' : 'npm run dev',
    url: process.env.TEST_BASE_URL
      ? `${process.env.TEST_BASE_URL}/health`
      : 'http://localhost:5173/multiplayer/health',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
