/*
 * Vesktop, a desktop app aiming to give you a snappier Discord Experience
 * Copyright (c) 2026 Vendicated and Vencord contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import script from "file://../workers/vaapiH264.js";

import { registerPatchGlobals } from "./shared";

registerPatchGlobals({
    createEncryptionWorker(url: URL, options: WorkerOptions) {
        if (options.type === "module" || url.origin !== location.origin) {
            return new Worker(url, options);
        }

        const config = `const workerUrl = ${JSON.stringify(url.href)};\n`;
        const blobUrl = URL.createObjectURL(new Blob([config, script], { type: "text/javascript" }));
        try {
            return new Worker(blobUrl, options);
        } finally {
            URL.revokeObjectURL(blobUrl);
        }
    }
});
