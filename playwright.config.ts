import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.PORT ?? 4173);
const url = `http://localhost:${port}`;

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  reporter: 'list',
  use: {
    ...devices['Galaxy S24'],
    baseURL: url,
    // 저장된 옛 화면이 끼어들지 않게 막는다. 설치와 오프라인 시험에서만 켠다.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    url,
    reuseExistingServer: false,
  },
});
