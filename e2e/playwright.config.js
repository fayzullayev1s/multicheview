// End-to-end tests for Multichess: the real page and the real trainer.py, with the fake engine and a copy of e2e/fixture/userdata.
// Two layouts: "desktop" (the page as the Mac/Windows app shows it) and "phone" (the Android layout, built with --phone-ui).
//   cd e2e && npm test            all tests, headless
//   npx playwright test --ui      watch them run
const { defineConfig } = require("@playwright/test");
const path = require("path");

const PORT = 8790;                         // not 8770 (the installed app) and not 8771 (manual test server)
const PY = path.join(__dirname, "..", "build_app", "venv", "bin", "python");

module.exports = defineConfig({
  testDir: "./tests",
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,                              // one server, one data folder: tests run one after another
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", testMatch: /desktop\/.*\.spec\.js/, use: { viewport: { width: 1360, height: 860 } } },
    { name: "phone", testMatch: /phone\/.*\.spec\.js/, use: { viewport: { width: 393, height: 851 }, hasTouch: true, deviceScaleFactor: 2.75 } },
  ],
  webServer: {
    command: `"${PY}" serve.py --port=${PORT}`,
    cwd: __dirname,
    url: `http://127.0.0.1:${PORT}/api/ping`,
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
