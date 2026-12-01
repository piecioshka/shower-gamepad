const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, expect } = require('@playwright/test');

const ROOT = path.join(__dirname, '..', '..');
const DEMO_URL = pathToFileURL(path.join(ROOT, 'demo', 'index.html')).href;
const SHOWER_2_URL = pathToFileURL(path.join(__dirname, 'fixtures', 'shower-core-2.html')).href;

// Buttons in the W3C "standard" mapping.
const LEFT = 14;
const RIGHT = 15;
const START = 9;

// A pad with the standard mapping, controlled by `window.__pad`.
function installFakeGamepad() {
    const button = (pressed) => ({ pressed, touched: pressed, value: pressed ? 1 : 0 });
    const pad = {
        id: 'Fake standard pad',
        index: 0,
        connected: true,
        mapping: 'standard',
        timestamp: 0,
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => button(false)),
    };
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
        configurable: true,
        value: () => [pad, null, null, null],
    });
    window.__pad = {
        press(index) {
            pad.buttons[index] = button(true);
        },
        release(index) {
            pad.buttons[index] = button(false);
        },
        connect() {
            const event = new Event('gamepadconnected');
            Object.defineProperty(event, 'gamepad', { value: pad });
            window.dispatchEvent(event);
        },
    };
}

async function tap(page, index) {
    await page.evaluate((i) => window.__pad.press(i), index);
    // Longer than gamepad-api's poll interval (180 ms), so the press is seen.
    await page.waitForTimeout(400);
    await page.evaluate((i) => window.__pad.release(i), index);
    await page.waitForTimeout(400);
}

test.describe('demo with @shower/core 3.x and gamepad-api 2.x', () => {
    let errors;

    test.beforeEach(async ({ page }) => {
        errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.addInitScript(installFakeGamepad);
        await page.goto(`${DEMO_URL}#1`);
        await page.waitForFunction(() => window.shower && window.shower.activeSlideIndex === 0);
        await page.evaluate(() => window.__pad.connect());
    });

    test.afterEach(() => {
        expect(errors).toEqual([]);
    });

    test('d-pad right goes to the next slide, d-pad left goes back', async ({ page }) => {
        await tap(page, RIGHT);
        await expect.poll(() => page.evaluate(() => window.shower.activeSlideIndex)).toBe(1);
        expect(page.url()).toMatch(/#2$/);

        await tap(page, LEFT);
        await expect.poll(() => page.evaluate(() => window.shower.activeSlideIndex)).toBe(0);
    });

    test('holding a button moves only one slide', async ({ page }) => {
        await page.evaluate((i) => window.__pad.press(i), RIGHT);
        await page.waitForTimeout(1000);
        await page.evaluate((i) => window.__pad.release(i), RIGHT);

        expect(await page.evaluate(() => window.shower.activeSlideIndex)).toBe(1);
    });

    test('start toggles the full mode', async ({ page }) => {
        await tap(page, START);
        await expect.poll(() => page.evaluate(() => window.shower.isFullMode)).toBe(true);

        await tap(page, START);
        await expect.poll(() => page.evaluate(() => window.shower.isFullMode)).toBe(false);
    });
});

test('works with the legacy shower-core 2.x', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(installFakeGamepad);
    await page.goto(`${SHOWER_2_URL}#1`);
    await page.waitForFunction(() => window.shower && window.shower.modules);
    await page.evaluate(() => window.__pad.connect());

    await tap(page, RIGHT);

    await expect.poll(() => page.url()).toMatch(/#2$/);
    expect(errors).toEqual([]);
});
