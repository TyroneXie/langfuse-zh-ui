"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

function bumpVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`Unsupported version format: ${version}`);
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
}

function replaceVersion(file, current, next) {
  const source = fs.readFileSync(file, "utf8");
  const updated = source.replace(new RegExp(`"version":\\s*"${current.replace(/\./g, "\\.")}"`, "g"), `"version": "${next}"`);
  if (updated === source) throw new Error(`Version not found in ${file}`);
  fs.writeFileSync(file, updated);
}

const root = path.resolve(__dirname, "..");
const packageFile = path.join(root, "package.json");
const lockFile = path.join(root, "package-lock.json");
const manifestFile = path.join(root, "extension/manifest.json");
const packageInfo = JSON.parse(fs.readFileSync(packageFile, "utf8"));
const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
if (packageInfo.version !== manifest.version) {
  throw new Error(`Extension version ${manifest.version} differs from package version ${packageInfo.version}`);
}

const next = bumpVersion(packageInfo.version);
for (const file of [packageFile, lockFile, manifestFile]) replaceVersion(file, packageInfo.version, next);
console.log(`Release version: ${next}`);
execFileSync(process.execPath, [path.join(__dirname, "build.cjs")], {
  cwd: root,
  env: { ...process.env, LANGFUSE_ZH_RELEASE: "1" },
  stdio: "inherit",
});
