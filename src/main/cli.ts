/*
 * Vesktop, a desktop app aiming to give you a snappier Discord Experience
 * Copyright (c) 2025 Vendicated and Vesktop contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { closeSync, constants as fsConstants, openSync, readFileSync, unlinkSync, writeSync } from "fs";
import { tmpdir } from "os";
import { basename, join, resolve, sep } from "path";
import { parseArgs, ParseArgsOptionDescriptor } from "util";

import { app } from "electron";
import { IpcCommands, IpcEvents } from "shared/IpcEvents";
import { parseShortcutCommand, SHORTCUT_ACTIONS } from "shared/utils/keybind";
import { stripIndent } from "shared/utils/text";

import "./portable";

export let isQueryInstance = false;

type Option = ParseArgsOptionDescriptor & {
    description: string;
    hidden?: boolean;
    options?: string[];
    argumentName?: string;
};

const options = {
    "start-minimized": {
        default: false,
        type: "boolean",
        short: "m",
        description: "Start the application minimized to the system tray"
    },
    "windows-spoof": {
        default: false,
        type: "boolean",
        description: "Spoofs the Operating System to Windows (only available on non-windows based OS)"
    },
    version: {
        type: "boolean",
        short: "v",
        description: "Print the application version and exit"
    },
    help: {
        type: "boolean",
        short: "h",
        description: "Print help information and exit"
    },
    "user-agent": {
        type: "string",
        argumentName: "ua",
        description: "Set a custom User-Agent. May trigger anti-spam or break voice chat"
    },
    "user-agent-os": {
        type: "string",
        description: "Set User-Agent to a specific operating system. May trigger anti-spam or break voice chat",
        options: ["windows", "linux", "darwin"]
    },
    "toggle-mic": {
        type: "boolean",
        hidden: process.platform !== "linux",
        description: "Toggle your microphone status"
    },
    "toggle-deafen": {
        type: "boolean",
        hidden: process.platform !== "linux",
        description: "Toggle your deafen status"
    },
    "toggle-vad": {
        type: "boolean",
        hidden: process.platform !== "linux",
        description: "Toggle Voice Activity Detection (Voice Activity <-> Push To Talk)"
    },
    "is-in-call": {
        type: "boolean",
        description: "Check if you are currently in a voice call"
    },
    "get-voice-channel-name": {
        type: "boolean",
        description: "Get the name of the voice channel you are in"
    },
    "get-call-duration": {
        type: "boolean",
        description: "Get the duration of the current call ([hh]:mm:ss)"
    },
    "run-shortcut": {
        type: "string",
        description: `Trigger a keybind action in the running instance. Append :down or :up to only press or release it (e.g. for push to talk). Actions: ${SHORTCUT_ACTIONS.join(", ")}`,
        argumentName: "action[:down|:up]"
    },
    repair: {
        type: "boolean",
        short: "r",
        description: "Re-download Equicord and restart"
    }
} satisfies Record<string, Option>;

// only for help display
const extraOptions = {
    "enable-features": {
        type: "string",
        description: "Enable specific Chromium features",
        argumentName: "feature1,feature2,…"
    },
    "disable-features": {
        type: "string",
        description: "Disable specific Chromium features",
        argumentName: "feature1,feature2,…"
    },
    "ozone-platform": {
        hidden: process.platform !== "linux",
        type: "string",
        description: "Whether to run Equibop in Wayland or X11 (XWayland)",
        options: ["x11", "wayland"]
    }
} satisfies Record<string, Option>;

const args = basename(process.argv[0]).toLowerCase().startsWith("electron")
    ? process.argv.slice(2)
    : process.argv.slice(1);

export const CommandLine = parseArgs({
    args,
    options,
    strict: false as true, // we manually check later, so cast to true to get better types
    allowPositionals: true
});

export async function checkCommandLineForRepair() {
    const { repair } = CommandLine.values;
    if (!repair) return false;

    const { State } = await import("./settings");
    if (State.store.equicordDir) {
        console.error("Cannot repair: using custom Equicord directory. Remove it in settings first.");
        process.exit(1);
    }

    console.log("Repairing Equicord...");
    const { downloadVencordAsar } = await import("./utils/vencordLoader");
    await downloadVencordAsar();
    console.log("Repair complete.");
    process.exit(0);
    return true;
}

export function checkCommandLineForHelpOrVersion() {
    const { help, version } = CommandLine.values;

    if (version) {
        console.log(`Equibop v${app.getVersion()}`);
        app.exit(0);
    }

    if (help) {
        const base = stripIndent`
            Equibop v${app.getVersion()}

            Usage: ${basename(process.execPath)} [options] [url]

            Electron Options:
              See <https://www.electronjs.org/docs/latest/api/command-line-switches#electron-cli-flags>

            Chromium Options:
              See <https://peter.sh/experiments/chromium-command-line-switches> - only some of them work

            Vesktop Options:
        `;

        const optionLines = Object.entries(options)
            .sort(([a], [b]) => a.localeCompare(b))
            .concat(Object.entries(extraOptions))
            .filter(([, opt]) => !("hidden" in opt && opt.hidden))
            .map(([name, opt]) => {
                const flags = [
                    "short" in opt && `-${opt.short}`,
                    `--${name}`,
                    opt.type !== "boolean" &&
                        ("options" in opt ? `<${opt.options.join(" | ")}>` : `<${opt.argumentName ?? opt.type}>`)
                ]
                    .filter(Boolean)
                    .join(" ");

                return [flags, opt.description];
            });

        const padding = optionLines.reduce((max, [flags]) => Math.max(max, flags.length), 0) + 4;

        const optionsHelp = optionLines
            .map(([flags, description]) => `  ${flags.padEnd(padding, " ")}${description}`)
            .join("\n");

        console.log(base + "\n" + optionsHelp);
        app.exit(0);
    }

    for (const [name, def] of Object.entries(options)) {
        const value = CommandLine.values[name];
        if (value == null) continue;

        if (typeof value !== def.type) {
            console.error(`Invalid options. Expected ${def.type === "boolean" ? "no" : "an"} argument for --${name}`);
            app.exit(1);
        }

        if ("options" in def && !def.options?.includes(value as string)) {
            console.error(`Invalid value for --${name}: ${value}\nExpected one of: ${def.options.join(", ")}`);
            app.exit(1);
        }
    }

    const runShortcut = CommandLine.values["run-shortcut"];
    if (runShortcut && !parseShortcutCommand(runShortcut)) {
        console.error(
            `Invalid value for --run-shortcut: ${runShortcut}\nExpected one of: ${SHORTCUT_ACTIONS.join(", ")}`
        );
        console.error("Optionally followed by :down or :up");
        app.exit(1);
    }
}

function forwardToRunningInstance(data: Record<string, unknown>, notRunningMessage: string) {
    if (!app.requestSingleInstanceLock({ IS_DEV, ...data })) {
        app.exit(0);
        return true;
    }

    console.error(notRunningMessage);
    app.exit(1);
    return true;
}

function checkCommandLineForShortcutCommand() {
    const runShortcut = CommandLine.values["run-shortcut"];

    if (!runShortcut) return false;
    return forwardToRunningInstance({ runShortcut }, "Equibop is not running, so --run-shortcut has no effect");
}

function checkCommandLineForToggleCommands() {
    const { "toggle-mic": toggleMic, "toggle-deafen": toggleDeafen, "toggle-vad": toggleVad } = CommandLine.values;

    if (!toggleMic && !toggleDeafen && !toggleVad) return false;
    return forwardToRunningInstance({}, "Equibop is not running. Toggle commands require a running instance.");
}

function checkCommandLineForQueryCommands() {
    const {
        "is-in-call": isInCall,
        "get-voice-channel-name": getVoiceChannelName,
        "get-call-duration": getCallDuration
    } = CommandLine.values;

    if (!isInCall && !getVoiceChannelName && !getCallDuration) return false;

    const query = isInCall
        ? IpcCommands.QUERY_IS_IN_CALL
        : getVoiceChannelName
          ? IpcCommands.QUERY_VOICE_CHANNEL_NAME
          : IpcCommands.QUERY_CALL_DURATION;
    const responseFile = join(tmpdir(), `equibop-query-${Date.now()}-${process.pid}.tmp`);

    if (!app.requestSingleInstanceLock({ IS_DEV, query, responseFile })) {
        isQueryInstance = true;
        // The first instance will make a response file for us to use.
        // Poll for it.
        const startTime = Date.now();
        const timeout = 5000;
        const interval = setInterval(() => {
            try {
                const result = readFileSync(responseFile, "utf-8");
                clearInterval(interval);
                try {
                    unlinkSync(responseFile);
                } catch {}
                console.log(result);
                app.exit(0);
            } catch {
                if (Date.now() - startTime > timeout) {
                    clearInterval(interval);
                    try {
                        unlinkSync(responseFile);
                    } catch {}
                    console.error("Timed out waiting for response from running instance.");
                    app.exit(1);
                }
            }
        }, 50);
        return true;
    }

    console.error("Equibop is not running. Query commands require a running instance.");
    app.exit(1);
}

function setupSecondInstanceHandler() {
    function writeResponseFile(path: string, contents: string) {
        const flags = fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | fsConstants.O_NOFOLLOW;
        let fd: number | null = null;
        try {
            fd = openSync(path, flags, 0o600);
            writeSync(fd, contents);
        } catch (err) {
            console.error("Failed to write query response file:", err);
        } finally {
            if (fd != null) closeSync(fd);
        }
    }

    app.on("second-instance", (_event, commandLine, _cwd, data: any) => {
        if (data?.runShortcut) {
            const command = parseShortcutCommand(data.runShortcut);
            if (command) import("./keybinds").then(({ runShortcutCommand }) => runShortcutCommand(command));
            return;
        }

        if (data?.query && data?.responseFile) {
            const allowedQueries: string[] = [
                IpcCommands.QUERY_IS_IN_CALL,
                IpcCommands.QUERY_VOICE_CHANNEL_NAME,
                IpcCommands.QUERY_CALL_DURATION
            ];

            if (!allowedQueries.includes(data.query)) return;

            const tempDir = tmpdir();
            const resolvedPath = resolve(data.responseFile);
            if (!resolvedPath.startsWith(tempDir + sep)) return;

            import("./ipcCommands")
                .then(({ sendRendererCommand }) => sendRendererCommand<string>(data.query))
                .then(result => {
                    writeResponseFile(resolvedPath, String(result));
                })
                .catch(err => {
                    writeResponseFile(resolvedPath, `Error: ${err}`);
                });
            return;
        }

        if (data?.IS_DEV) {
            app.quit();
            return;
        }

        const isToggleCommand = commandLine.some(
            arg => arg === "--toggle-mic" || arg === "--toggle-deafen" || arg === "--toggle-vad"
        );
        if (isToggleCommand) {
            const commands: IpcEvents[] = [];
            if (commandLine.includes("--toggle-mic")) commands.push(IpcEvents.TOGGLE_SELF_MUTE);
            if (commandLine.includes("--toggle-deafen")) commands.push(IpcEvents.TOGGLE_SELF_DEAF);
            if (commandLine.includes("--toggle-vad")) commands.push(IpcEvents.TOGGLE_VAD);

            import("./mainWindow").then(({ mainWin }) => {
                if (mainWin) {
                    for (const command of commands) {
                        mainWin.webContents.send(command);
                    }
                }
            });
        } else {
            Promise.all([import("./mainWindow"), import("./utils/showWindow")]).then(
                ([{ mainWin, openDeepLink }, { showWindow }]) => {
                    if (!mainWin) return;

                    const deepLink = commandLine.find(arg => arg.startsWith("discord://"));
                    if (deepLink) openDeepLink(deepLink);

                    showWindow(mainWin);
                }
            );
        }
    });
}

function checkForSecondInstance() {
    if (checkCommandLineForShortcutCommand()) return;
    if (checkCommandLineForToggleCommands()) return;
    if (checkCommandLineForQueryCommands()) return;

    if (!app.requestSingleInstanceLock({ IS_DEV })) {
        if (!IS_DEV) {
            console.log("Equibop is already running. Quitting...");
            app.exit(0);
        }

        console.log("Equibop is already running. Quitting previous instance...");
    }

    setupSecondInstanceHandler();
}

checkCommandLineForHelpOrVersion();
checkForSecondInstance();
