"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { chromium, expect } = require("@playwright/test");

const extensionDir = path.resolve(__dirname, "../extension");
const localProject = "http://127.0.0.1:33001/project/fixture/traces";
const cloudProject = "https://cloud.langfuse.com/project/fixture/traces";
const localSignIn = "http://127.0.0.1:33001/auth/sign-in";
const localHome = "http://127.0.0.1:33001/?fixture=home";
const unrelatedHome = "https://example.test/?fixture=home";
const delayedProject = "https://observability.example.test/project/fixture/traces";

test("automatic Chinese follows the saved switch across pages and browser restarts", {
  timeout: 60000,
  skip: process.env.NO_TRANSLATOR === "1",
}, async (t) => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "langfuse-zh-test-"));
  let context;
  t.after(async () => {
    await context?.close();
    await fs.rm(profile, { recursive: true, force: true });
  });

  async function launch() {
    const browser = await chromium.launchPersistentContext(profile, {
      channel: "chromium",
      headless: true,
      args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
    });
    await browser.route(/^https?:/, async (route) => {
      const url = route.request().url();
      if (![localProject, cloudProject, localSignIn, localHome, unrelatedHome, delayedProject].includes(url)) {
        await route.abort();
        return;
      }
      const title = url === unrelatedHome ? "Observability tools" : url === delayedProject ? "Loading" : "Langfuse";
      const link = url === unrelatedHome ? '<a href="https://langfuse.com">Langfuse</a>' : "";
      const label = url === localSignIn ? "Sign in" : "Settings";
      await route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><title>${title}</title><nav>${link}<button id="label">${label}</button></nav>` });
    });
    return browser;
  }

  async function open(url) {
    const page = await context.newPage();
    await page.goto(url);
    return page;
  }

  context = await launch();
  const project = await open(localProject);
  const label = project.locator("#label");
  await expect(label).toHaveText("设置");
  await project.reload();
  await expect(label).toHaveText("设置");

  const cloud = await open(cloudProject);
  const cloudLabel = cloud.locator("#label");
  await expect(cloudLabel).toHaveText("设置");
  const login = await open(localSignIn);
  await expect(login.locator("#label")).toHaveText("登录");
  const home = await open(localHome);
  await expect(home.locator("#label")).toHaveText("设置");

  const late = await open(delayedProject);
  await late.evaluate(() => { document.title = "Traces | Langfuse"; });
  await expect(late.locator("#label")).toHaveText("设置");
  const unrelated = await open(unrelatedHome);

  const extensions = await open("chrome://extensions");
  const extension = extensions.locator("extensions-item").filter({ hasText: "Langfuse 中文界面" });
  await expect(extension).toHaveCount(1);
  const extensionId = await extension.getAttribute("id");
  assert.match(extensionId, /^[a-p]{32}$/);
  const popupURL = `chrome-extension://${extensionId}/popup.html`;
  const popup = await open(popupURL);
  const toggle = popup.getByRole("switch", { name: "自动中文" });
  await expect(toggle).toBeEnabled();
  await expect(toggle).toBeChecked();
  await expect(unrelated.locator("#label")).toHaveText("Settings");

  await toggle.click();
  await expect(label).toHaveText("Settings");
  await expect(cloudLabel).toHaveText("Settings");
  await expect(login.locator("#label")).toHaveText("Sign in");
  await project.reload();
  await expect(label).toHaveText("Settings");
  const newProject = await open(localProject);
  await expect(newProject.locator("#label")).toHaveText("Settings");
  await context.close();

  context = await launch();
  const restartedPopup = await open(popupURL);
  const restartedToggle = restartedPopup.getByRole("switch", { name: "自动中文" });
  await expect(restartedToggle).toBeEnabled();
  await expect(restartedToggle).not.toBeChecked();
  const restartedProject = await open(localProject);
  await expect(restartedProject.locator("#label")).toHaveText("Settings");
  await restartedToggle.click();
  await expect(restartedProject.locator("#label")).toHaveText("设置");
});

test("opening the updated popup reloads an unpacked extension still using its old permissions", {
  timeout: 30000,
}, async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "langfuse-zh-upgrade-"));
  const unpacked = path.join(temp, "extension");
  let context;
  t.after(async () => {
    await context?.close();
    await fs.rm(temp, { recursive: true, force: true });
  });

  await fs.cp(extensionDir, unpacked, { recursive: true });
  const manifestFile = path.join(unpacked, "manifest.json");
  const manifest = await fs.readFile(manifestFile, "utf8");
  const { manifest_version, name, action, version } = JSON.parse(manifest);
  await fs.writeFile(manifestFile, JSON.stringify({
    manifest_version, name, action, version: "0.1.6", permissions: ["activeTab", "scripting"],
  }));

  context = await chromium.launchPersistentContext(path.join(temp, "profile"), {
    channel: "chromium",
    headless: true,
    args: [`--disable-extensions-except=${unpacked}`, `--load-extension=${unpacked}`],
  });
  const extensions = await context.newPage();
  await extensions.goto("chrome://extensions");
  const developerMode = extensions.locator("#devMode");
  await expect(developerMode).toHaveAttribute("aria-pressed", "false");
  await developerMode.click();
  await expect(developerMode).toHaveAttribute("aria-pressed", "true");
  const extension = extensions.locator("extensions-item").filter({ hasText: name });
  await expect(extension).toContainText("0.1.6");
  const id = await extension.getAttribute("id");

  await fs.writeFile(manifestFile, manifest);
  const popupURL = `chrome-extension://${id}/${action.default_popup}`;
  const stalePopup = await context.newPage();
  await stalePopup.goto(popupURL, { waitUntil: "commit" });
  await expect(extension).toContainText(version);

  const popup = await context.newPage();
  await popup.goto(popupURL);
  const toggle = popup.getByRole("switch", { name: "自动中文" });
  await expect(toggle).toBeEnabled();
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).toBeEnabled();
  await popup.reload();
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
});
