import { defineConfig } from '@playwright/test';

const LOCAL_SERVER_PORT = 3111;
const END_TO_END_TIMEOUT_MILLISECONDS = 240_000;
const remoteBaseUrl = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: './e2e',
  timeout: END_TO_END_TIMEOUT_MILLISECONDS,
  workers: 1,
  use: { baseURL: remoteBaseUrl ?? `http://localhost:${LOCAL_SERVER_PORT}`, viewport: { width: 390, height: 844 } },
  webServer: remoteBaseUrl
    ? undefined
    : {
        command: `pnpm start -p ${LOCAL_SERVER_PORT}`,
        url: `http://localhost:${LOCAL_SERVER_PORT}`,
        reuseExistingServer: true,
      },
});
