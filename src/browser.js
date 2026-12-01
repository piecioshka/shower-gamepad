// Entry of `dist/shower.gamepad.js` for a classic `<script>` tag:
// connects `window.shower` with `window.GamepadAPI` automatically.

'use strict';

var attachGamepad = require('./attach-gamepad').attachGamepad;

var root = typeof window !== 'undefined' ? window : globalThis;

function findGamepadApi() {
    return root.GamepadAPI || root['gamepad-api'] || null;
}

function autoAttach() {
    var gamepadApi = findGamepadApi();

    if (!gamepadApi) {
        var legacy = root.Gamepad && typeof root.Gamepad.on === 'function';
        throw new ReferenceError(
            'shower-gamepad: "gamepad-api" 2.x is required, load ' +
            'node_modules/gamepad-api/dist/gamepad-api.js before shower-gamepad.' +
            (legacy ? ' Found gamepad-api 1.x (window.Gamepad), please upgrade.' : '')
        );
    }

    if (!root.shower) {
        throw new ReferenceError(
            'shower-gamepad: Shower is required, load ' +
            'node_modules/@shower/core/dist/index.js before shower-gamepad.'
        );
    }

    root.ShowerGamepad.plugin = attachGamepad(root.shower, gamepadApi);
}

root.ShowerGamepad = {
    attachGamepad: attachGamepad,
    plugin: null
};

// Shower may come from a deferred script that runs after this one.
if (!root.shower && root.document && root.document.readyState === 'loading') {
    root.document.addEventListener('DOMContentLoaded', autoAttach);
} else {
    autoAttach();
}
