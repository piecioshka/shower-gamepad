const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
    testDir: './tests/e2e',
    forbidOnly: Boolean(process.env.CI),
    use: {
        ...devices['Desktop Chrome'],
        headless: true,
    },
});
