"use strict";

(() => {
  const translator = globalThis.langfuseZhUI;

  function start() {
    if (!translator.isRecognized()) return false;

    let preferenceRevision = 0;
    function syncPreference() {
      const revision = preferenceRevision;
      chrome.storage.local.get({ autoTranslate: true }).then(({ autoTranslate }) => {
        if (revision === preferenceRevision) translator.setEnabled(autoTranslate);
      }, () => {
        // Navigation or an extension reload can invalidate this content script.
      });
    }

    chrome.storage.local.onChanged.addListener(({ autoTranslate }) => {
      if (!autoTranslate) return;
      preferenceRevision++;
      translator.setEnabled(autoTranslate.newValue !== false);
    });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) syncPreference();
    });
    syncPreference();
    return true;
  }

  if (start()) return;
  // The application can set its title after the initial document is loaded.
  const headObserver = new MutationObserver(() => {
    if (start()) headObserver.disconnect();
  });
  headObserver.observe(document.head, { childList: true, characterData: true, subtree: true });
})();
