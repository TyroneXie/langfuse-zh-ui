"use strict";

(() => {
  const toggle = document.getElementById("auto-translate");
  const status = document.getElementById("status");
  const reload = document.getElementById("reload-extension");
  const storage = chrome.storage?.local;
  const upgradeReload = "reload-for-storage-permission";

  reload.addEventListener("click", () => chrome.runtime.reload());

  if (!storage) {
    status.textContent = "扩展需要重新加载才能使用自动中文。";
    reload.hidden = false;
    // An unpacked extension can serve new popup files before its manifest is reloaded.
    if (!chrome.runtime.getManifest().permissions?.includes("storage") && !localStorage.getItem(upgradeReload)) {
      localStorage.setItem(upgradeReload, "1");
      chrome.runtime.reload();
    }
    return;
  }

  storage.get({ autoTranslate: true }).then(({ autoTranslate }) => {
    localStorage.removeItem(upgradeReload);
    toggle.checked = autoTranslate;
    toggle.disabled = false;
  }, () => {
    status.textContent = "无法读取自动翻译设置，请重新加载扩展。";
    reload.hidden = false;
  });

  toggle.addEventListener("change", async () => {
    const autoTranslate = toggle.checked;
    toggle.disabled = true;
    status.textContent = "";
    try {
      await storage.set({ autoTranslate });
    } catch {
      toggle.checked = !autoTranslate;
      status.textContent = "无法保存设置，请重试。";
    } finally {
      toggle.disabled = false;
    }
  });
})();
