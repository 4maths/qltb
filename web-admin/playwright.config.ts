import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: { baseURL: 'http://localhost:5174/admin/', locale: 'vi-VN', viewport: { width: 1280, height: 800 } },
  webServer: [
    {
      command: 'npm run e2e:server',
      cwd: '../backend',
      url: 'http://localhost:3100/api/health',
      reuseExistingServer: false,
    },
    {
      command: 'npx vite --port 5174 --strictPort',
      env: { API_URL: 'http://localhost:3100' },
      url: 'http://localhost:5174/admin/',
      reuseExistingServer: false,
    },
  ],
});
