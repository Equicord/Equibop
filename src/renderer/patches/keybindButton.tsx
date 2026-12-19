/*
 * Vesktop, a desktop app aiming to give you a snappier Discord Experience
 * Copyright (c) 2026 Vendicated and Vesktop contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { Button, ErrorBoundary } from "@equicord/types/components";
import { keybindStatus } from "renderer/globalShortcuts/keybindStatus";
import { openKeybindsModal } from "renderer/globalShortcuts/ShortcutSettings";

import { registerPatchGlobals } from "./shared";

registerPatchGlobals({
    hasPushToTalkBind: () => !!keybindStatus.value?.hasPushToTalkBind,

    renderKeybindsButton: ErrorBoundary.wrap(
        () => <Button onClick={() => openKeybindsModal()}>Configure Global Keybinds</Button>,
        { noop: true }
    )
});
