/*
 * Vesktop, a desktop app aiming to give you a snappier Discord Experience
 * Copyright (c) 2025 Vendicated and Vesktop contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Settings } from "renderer/settings";

import { registerPatchGlobals } from "./shared";

registerPatchGlobals({
    flashFrame() {
        if (Settings.store.enableTaskbarFlashing) {
            VesktopNative.win.flashFrame(true);
        }
    }
});
