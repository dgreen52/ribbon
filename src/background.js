/*
 * background.js — service worker. Seeds defaults, routes the "open library"
 * message, and runs ExtensionPay's background half so payment/trial status
 * syncs to the rest of the extension.
 */

// ExtPay's background must run in the service worker. importScripts works
// because this is a classic (non-module) worker.
try {
  importScripts("lib/ExtPay.js");
  const extpay = ExtPay("ribbon-ao3");
  extpay.startBackground();
} catch (e) {
  console.warn("[Ribbon] ExtPay background not started:", e);
}

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === "install") {
    const { settings } = await chrome.storage.local.get("settings");
    if (!settings) {
      // Mirror of storage.js DEFAULT_SETTINGS — kept simple to avoid bundling.
      await chrome.storage.local.set({
        settings: {
          theme: "paper",
          fontFamily: "default",
          fontSize: 100,
          lineHeight: 165,
          measure: 38,
          showProgressBar: true,
          autoResume: true,
          enableReaderStyling: true,
        },
      });
    }
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === "openLibrary") {
    chrome.tabs.create({ url: chrome.runtime.getURL("src/library/library.html") });
    sendResponse({ ok: true });
  }
  if (msg && msg.type === "openSettings") {
    // The toolbar popup can't be opened reliably from a content script, so we
    // show the identical UI in a small popup window instead.
    chrome.windows.create({
      url: chrome.runtime.getURL("src/popup/popup.html"),
      type: "popup",
      width: 384,
      height: 660,
    });
    sendResponse({ ok: true });
  }
  return false;
});
