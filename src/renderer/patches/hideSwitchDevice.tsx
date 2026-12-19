/*
 * Vesktop, a desktop app aiming to give you a snappier Discord Experience
 * Copyright (c) 2023 Vendicated and Vencord contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { registerPatchGlobals } from "./shared";

registerPatchGlobals({
    shouldIgnoreDevice(state: any) {
        return Object.keys(state.lastDeviceConnected ?? {})[0] === "vencord-screen-share";
    }
});
