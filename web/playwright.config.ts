import { defineConfig } from '@playwright/test';

const SERVER_PORT = 3111;
const END_TO_END_TIMEOUT_MILLISECONDS = 240_000;

export default defineConfig({
  testDir: './e2e',
  timeout: END_TO_END_TIMEOUT_MILLISECONDS,
  workers: 1,
  use: { baseURL: `http://localhost:${SERVER_PORT}`, viewport: { width: 390, height: 844 } },
  webServer: {
    command: `pnpm start -p ${SERVER_PORT}`,
    url: `http://localhost:${SERVER_PORT}`,
    reuseExistingServer: true,
  },
});
