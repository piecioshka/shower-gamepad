'use strict';

/**
 * Gamepad events (from `gamepad-api` 2.x) bound to Shower actions.
 */
var DEFAULT_BINDINGS = {
    next: ['arrow:right', 'arrow:down', 'shape:circle', 'extra:r1'],
    prev: ['arrow:left', 'arrow:up', 'shape:square', 'extra:l1'],
    toggleFullMode: ['special:start']
};

// Both sticks move slides when leaned left or right.
var JOYSTICK_EVENTS = ['joystick:left', 'joystick:right'];

// `gamepad-api` 2.x default, used when the library does not expose it.
var DEFAULT_POLL_INTERVAL = 180;

/**
 * @param {object} shower `@shower/core` 3.x instance
 * @returns {object}
 */
function createShower3Controller(shower) {
    return {
        next: function () {
            shower.next();
        },
        prev: function () {
            shower.prev();
        },
        toggleFullMode: function () {
            if (typeof shower.enterFullMode !== 'function') {
                return;
            }
            if (shower.isFullMode) {
                shower.exitFullMode();
            } else {
                shower.enterFullMode();
            }
        }
    };
}

/**
 * @param {object} shower `shower-core` 2.x instance
 * @returns {object}
 */
function createShower2Controller(shower) {
    return {
        next: function () {
            shower.player.next();
        },
        prev: function () {
            shower.player.prev();
        },
        toggleFullMode: function () {
            var container = shower.container;
            if (!container || typeof container.isSlideMode !== 'function') {
                return;
            }
            if (container.isSlideMode()) {
                container.exitSlideMode();
            } else {
                container.enterSlideMode();
            }
        }
    };
}

function createController(shower) {
    if (!shower) {
        return null;
    }
    if (typeof shower.next === 'function' && typeof shower.prev === 'function') {
        return createShower3Controller(shower);
    }
    if (shower.player && typeof shower.player.next === 'function') {
        return createShower2Controller(shower);
    }
    return null;
}

// `window.shower` of `shower-core` 2.x is a module system, not a presentation.
function isShower2Global(shower) {
    return Boolean(shower && shower.modules && typeof shower.modules.require === 'function');
}

function isGamepadApi(gamepadApi) {
    return Boolean(
        gamepadApi &&
        typeof gamepadApi.on === 'function' &&
        typeof gamepadApi.off === 'function'
    );
}

function buildEventMap(bindings) {
    var merged = {};
    Object.keys(DEFAULT_BINDINGS).forEach(function (action) {
        merged[action] = (bindings && bindings[action]) || DEFAULT_BINDINGS[action];
    });

    var eventToAction = {};
    Object.keys(merged).forEach(function (action) {
        merged[action].forEach(function (eventName) {
            eventToAction[eventName] = action;
        });
    });
    return eventToAction;
}

/**
 * Control a Shower presentation with a gamepad.
 *
 * @param {object} shower `@shower/core` 3.x instance (`window.shower`),
 *     a `shower-core` 2.x instance or the `shower-core` 2.x global
 * @param {object} gamepadApi `gamepad-api` 2.x (`window.GamepadAPI`)
 * @param {object} [options]
 * @param {object} [options.bindings] events per action, e.g.
 *     `{ next: ['shape:cross'] }`; actions: `next`, `prev`, `toggleFullMode`
 * @returns {{ detach: function(): void }}
 */
function attachGamepad(shower, gamepadApi, options) {
    if (!isGamepadApi(gamepadApi)) {
        throw new TypeError(
            'shower-gamepad: the "gamepad-api" 2.x library is required ' +
            '(window.GamepadAPI or require("gamepad-api")), ' +
            'not the browser\'s native window.Gamepad.'
        );
    }

    var controller = createController(shower);
    var detached = false;

    if (!controller && isShower2Global(shower)) {
        shower.modules.require(['shower'], function (showerGlobal) {
            showerGlobal.ready(function (instance) {
                if (!detached && !controller) {
                    controller = createController(instance);
                }
            });
        });
    } else if (!controller) {
        throw new TypeError(
            'shower-gamepad: a Shower presentation is required ' +
            '(window.shower from @shower/core 3.x or shower-core 2.x).'
        );
    }

    var eventToAction = buildEventMap(options && options.bindings);
    var holdWindow = (Number(gamepadApi.POLL_INTERVAL) || DEFAULT_POLL_INTERVAL) * 1.5;
    var lastSeen = {};
    var handlers = [];

    // gamepad-api emits an event on every poll while a button is held,
    // so an event seen again within one poll is the same press.
    function isHeld(key) {
        var now = Date.now();
        var previous = lastSeen[key];
        lastSeen[key] = now;
        return previous !== undefined && now - previous < holdWindow;
    }

    function run(action, key) {
        if (isHeld(key) || !controller) {
            return;
        }
        controller[action]();
    }

    function listen(eventName, handler) {
        gamepadApi.on(eventName, handler);
        handlers.push([eventName, handler]);
    }

    Object.keys(eventToAction).forEach(function (eventName) {
        listen(eventName, function () {
            run(eventToAction[eventName], eventName);
        });
    });

    JOYSTICK_EVENTS.forEach(function (eventName) {
        listen(eventName, function (direction) {
            var action = null;
            if (direction && direction.left) {
                action = 'prev';
            } else if (direction && direction.right) {
                action = 'next';
            }
            if (action) {
                run(action, eventName + ':' + action);
            }
        });
    });

    return {
        detach: function () {
            if (detached) {
                return;
            }
            detached = true;
            handlers.forEach(function (entry) {
                gamepadApi.off(entry[0], entry[1]);
            });
            handlers = [];
        }
    };
}

module.exports = {
    attachGamepad: attachGamepad,
    DEFAULT_BINDINGS: DEFAULT_BINDINGS
};
