import { defineConfig } from '@playwright/test'

const packaged = process.env.EDGESIFT_TEST_PORT
const baseURL = 'http://127.0.0.1:' + (packaged || '15173')

export default defineConfig({
  testDir: './tests',
  workers: 1,
  forbidOnly: true,
  reporter: 'list',
  use: { baseURL, reducedMotion: 'reduce', screenshot: 'only-on-failure' },
  webServer: packaged
    ? []
    : [
        {
          cwd: '../backend',
          command: 'uv run --locked python e2e_server.py',
          url: 'http://127.0.0.1:18009/health',
          timeout: 120000,
        },
        { command: 'npm run dev -- --mode e2e --port 15173', url: baseURL },
      ],
})
