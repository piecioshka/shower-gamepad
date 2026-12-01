import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { attachGamepad } = require('../index.js');

function createFakeGamepadApi() {
    const listeners = {};
    return {
        POLL_INTERVAL: 180,
        on(name, fn) {
            (listeners[name] = listeners[name] || []).push(fn);
            return this;
        },
        off(name, fn) {
            listeners[name] = (listeners[name] || []).filter((item) => item !== fn);
            return this;
        },
        emit(name, payload) {
            (listeners[name] || []).slice().forEach((fn) => fn(payload));
            return this;
        },
        count() {
            return Object.values(listeners).reduce((sum, list) => sum + list.length, 0);
        },
    };
}

// Mirrors the public API of `@shower/core` 3.x.
function createShower3() {
    return {
        isFullMode: false,
        next: vi.fn(),
        prev: vi.fn(),
        enterFullMode: vi.fn(function () {
            this.isFullMode = true;
        }),
        exitFullMode: vi.fn(function () {
            this.isFullMode = false;
        }),
    };
}

// Mirrors a `shower-core` 2.x instance (player + container).
function createShower2Instance() {
    let slideMode = false;
    return {
        player: { next: vi.fn(), prev: vi.fn() },
        container: {
            isSlideMode: () => slideMode,
            enterSlideMode: vi.fn(() => {
                slideMode = true;
            }),
            exitSlideMode: vi.fn(() => {
                slideMode = false;
            }),
        },
    };
}

// Mirrors the `window.shower` global of `shower-core` 2.x.
function createShower2Global(instance) {
    const readyCallbacks = [];
    const showerGlobal = {
        ready(callback) {
            readyCallbacks.push(callback);
        },
    };
    return {
        modules: {
            require(names, callback) {
                expect(names).toEqual(['shower']);
                callback(showerGlobal);
            },
        },
        init() {
            readyCallbacks.forEach((callback) => callback(instance));
        },
    };
}

describe('attachGamepad', () => {
    let gamepad;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(0);
        gamepad = createFakeGamepadApi();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    function later(ms = 1000) {
        vi.advanceTimersByTime(ms);
    }

    it('is exported from the CommonJS and the ES module entries', async () => {
        const esm = await import('../index.mjs');
        expect(typeof attachGamepad).toBe('function');
        expect(esm.attachGamepad).toBe(attachGamepad);
        expect(esm.default.attachGamepad).toBe(attachGamepad);
    });

    it('moves @shower/core 3.x slides with arrows, shapes, shoulders and the left joystick', () => {
        const shower = createShower3();
        attachGamepad(shower, gamepad);

        ['arrow:right', 'arrow:down', 'shape:circle', 'extra:r1'].forEach((name) => {
            gamepad.emit(name);
            later();
        });
        gamepad.emit('joystick:left', { left: false, right: true, up: false, down: false });
        later();
        expect(shower.next).toHaveBeenCalledTimes(5);

        ['arrow:left', 'arrow:up', 'shape:square', 'extra:l1'].forEach((name) => {
            gamepad.emit(name);
            later();
        });
        gamepad.emit('joystick:right', { left: true, right: false, up: false, down: false });
        later();
        expect(shower.prev).toHaveBeenCalledTimes(5);
    });

    it('ignores a joystick leaning only up or down', () => {
        const shower = createShower3();
        attachGamepad(shower, gamepad);

        gamepad.emit('joystick:left', { left: false, right: false, up: true, down: false });

        expect(shower.next).not.toHaveBeenCalled();
        expect(shower.prev).not.toHaveBeenCalled();
    });

    it('toggles the full mode with the start button', () => {
        const shower = createShower3();
        attachGamepad(shower, gamepad);

        gamepad.emit('special:start');
        expect(shower.enterFullMode).toHaveBeenCalledTimes(1);
        expect(shower.isFullMode).toBe(true);

        later();
        gamepad.emit('special:start');
        expect(shower.exitFullMode).toHaveBeenCalledTimes(1);
        expect(shower.isFullMode).toBe(false);
    });

    it('moves one slide per press, not every poll while a button is held', () => {
        const shower = createShower3();
        attachGamepad(shower, gamepad);

        // gamepad-api repeats the event every POLL_INTERVAL while held.
        for (let i = 0; i < 5; i++) {
            gamepad.emit('arrow:right');
            later(180);
        }
        expect(shower.next).toHaveBeenCalledTimes(1);

        later(1000);
        gamepad.emit('arrow:right');
        expect(shower.next).toHaveBeenCalledTimes(2);
    });

    it('accepts custom bindings', () => {
        const shower = createShower3();
        attachGamepad(shower, gamepad, { bindings: { next: ['shape:cross'] } });

        gamepad.emit('shape:cross');
        later();
        gamepad.emit('arrow:right');

        expect(shower.next).toHaveBeenCalledTimes(1);
        gamepad.emit('arrow:left');
        expect(shower.prev).toHaveBeenCalledTimes(1);
    });

    it('detach() removes every listener', () => {
        const shower = createShower3();
        const plugin = attachGamepad(shower, gamepad);
        expect(gamepad.count()).toBeGreaterThan(0);

        plugin.detach();
        plugin.detach();

        expect(gamepad.count()).toBe(0);
        gamepad.emit('arrow:right');
        expect(shower.next).not.toHaveBeenCalled();
    });

    it('drives a shower-core 2.x instance', () => {
        const shower = createShower2Instance();
        attachGamepad(shower, gamepad);

        gamepad.emit('arrow:right');
        gamepad.emit('arrow:left');
        gamepad.emit('special:start');

        expect(shower.player.next).toHaveBeenCalledTimes(1);
        expect(shower.player.prev).toHaveBeenCalledTimes(1);
        expect(shower.container.enterSlideMode).toHaveBeenCalledTimes(1);
    });

    it('waits for the shower-core 2.x global to initialize', () => {
        const instance = createShower2Instance();
        const shower = createShower2Global(instance);
        attachGamepad(shower, gamepad);

        gamepad.emit('arrow:right');
        expect(instance.player.next).not.toHaveBeenCalled();

        shower.init();
        later();
        gamepad.emit('arrow:right');
        expect(instance.player.next).toHaveBeenCalledTimes(1);
    });

    it('throws a readable error without the gamepad-api library', () => {
        expect(() => attachGamepad(createShower3())).toThrow(/gamepad-api.*2\.x/);
        // The browser's native `window.Gamepad` interface is not the library.
        function NativeGamepad() {}
        expect(() => attachGamepad(createShower3(), NativeGamepad)).toThrow(/gamepad-api/);
    });

    it('throws a readable error without a Shower instance', () => {
        expect(() => attachGamepad(undefined, gamepad)).toThrow(/@shower\/core/);
        expect(() => attachGamepad({}, gamepad)).toThrow(/@shower\/core/);
    });
});
