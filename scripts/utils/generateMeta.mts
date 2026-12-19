/*
 * Vesktop, a desktop app aiming to give you a snappier Discord Experience
 * Copyright (c) 2023 Vendicated and Vencord contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { promises as fs } from "node:fs";
import { mkdir } from "node:fs/promises";

import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import xmlFormat from "xml-formatter";

function generateDescription(description: string, descriptionNode: Element) {
    const lines = description.replace(/\r/g, "").split("\n");
    let currentList: Element | null = null;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.includes("New Contributors")) {
            break;
        }
        if (line.startsWith("## ")) {
            const pNode = descriptionNode.ownerDocument.createElement("p");
            pNode.textContent = line.slice(3);
            descriptionNode.appendChild(pNode);
        } else if (line.startsWith("* ")) {
            const liNode = descriptionNode.ownerDocument.createElement("li");
            liNode.textContent = line.slice(2).split("in https://github.com")[0].trim();
            if (!currentList) {
                currentList = descriptionNode.ownerDocument.createElement("ul");
            }
            currentList.appendChild(liNode);
        }
        if (currentList && !lines[i + 1].startsWith("* ")) {
            descriptionNode.appendChild(currentList);
            currentList = null;
        }
    }
}

const releases = await fetch("https://api.github.com/repos/Equicord/Equibop/releases", {
    headers: {
        Accept: "application/vnd.github+json",
        "X-Github-Api-Version": "2022-11-28",
        ...(process.env.GITHUB_TOKEN && { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` })
    }
}).then(res => res.json());

const latestReleaseInformation = releases[0];

const metaInfo = await (async () => {
    for (const release of releases) {
        const metaAsset = release.assets.find((a: any) => a.name === "org.equicord.equibop.metainfo.xml");
        if (metaAsset) return fetch(metaAsset.browser_download_url).then(res => res.text());
    }
})();

if (!metaInfo) {
    throw new Error("Could not find existing meta information from any release");
}

const parser = new DOMParser().parseFromString(metaInfo, "text/xml");
const releaseList = parser.getElementsByTagName("releases")[0];

const existingReleases = Array.from(releaseList.getElementsByTagName("release"));
// AppStream versions must not have a "v" prefix, so use the tag rather than the release name, which may include it
const latestVersion = latestReleaseInformation.tag_name.replace(/^v/, "");

if (existingReleases.some(release => release.getAttribute("version") === latestVersion)) {
    console.log("Latest release already added, nothing to be done");
    process.exit(0);
}

// We generate this on drafts, where the release URL is untagged-something. Thus we need to manually build the URL.
// This code fixes past releases that have untagged URLs
const tagUrl = "https://github.com/Equicord/Equibop/releases/tag/";
for (const release of existingReleases) {
    const url = release.getElementsByTagName("url")[0];
    if (url?.textContent?.startsWith(tagUrl + "untagged-")) {
        url.textContent = tagUrl + "v" + release.getAttribute("version");
    }
}

const release = parser.createElement("release");
release.setAttribute("version", latestVersion);
const date =
    latestReleaseInformation.published_at || latestReleaseInformation.updated_at || latestReleaseInformation.created_at;
release.setAttribute("date", date.split("T")[0]);
release.setAttribute("type", "stable");

const releaseUrl = parser.createElement("url");
releaseUrl.textContent = tagUrl + encodeURIComponent(latestReleaseInformation.tag_name);

release.appendChild(releaseUrl);

const description = parser.createElement("description");
generateDescription(latestReleaseInformation.body, description);
release.appendChild(description);

releaseList.insertBefore(release, releaseList.childNodes[0]);

const output = xmlFormat(new XMLSerializer().serializeToString(parser), {
    lineSeparator: "\n",
    collapseContent: true,
    indentation: "  "
});

await mkdir("./dist", { recursive: true });
await fs.writeFile("./dist/org.equicord.equibop.metainfo.xml", output, "utf-8");
console.log("Updated meta information written to ./dist/org.equicord.equibop.metainfo.xml");
