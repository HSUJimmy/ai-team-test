const { defineConfig, devices } = require('@playwright/test');

const PORT = 4173;
// 和 GitHub Pages 相同的子路徑，站內連結寫錯時測試才抓得到
const baseURL = `http://127.0.0.1:${PORT}/ai-team-test/`;

module.exports = defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `node tests/server.js ${PORT}`,
    url: baseURL,
    reuseExistingServer: false,
  },
});
