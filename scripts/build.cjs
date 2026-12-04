"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const manifest = require("../extension/manifest.json");
const packageInfo = require("../package.json");

if (manifest.version !== packageInfo.version) {
  throw new Error(`Extension version ${manifest.version} differs from package version ${packageInfo.version}`);
}

const root = path.resolve(__dirname, "..");
const files = ["manifest.json", "popup.html", "popup.css", "popup.js", ...manifest.content_scripts[0].js];
const out = path.join(root, "dist", "langfuse-zh-ui");
fs.mkdirSync(out, { recursive: true });
for (const file of files) fs.copyFileSync(path.join(root, "extension", file), path.join(out, file));
fs.copyFileSync(path.join(root, "LICENSE"), path.join(out, "LICENSE"));
fs.copyFileSync(path.join(root, "README.md"), path.join(out, "README.md"));
if (process.env.LANGFUSE_ZH_RELEASE !== "1") {
  console.log(out);
  process.exit(0);
}

const archive = path.join(root, "dist", `langfuse-zh-ui-${manifest.version}.zip`);
if (fs.existsSync(archive)) fs.unlinkSync(archive);
execFileSync("zip", ["-q", archive, ...files, "LICENSE", "README.md"], { cwd: out });
console.log(archive);
