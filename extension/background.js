// Opens the persistent side panel when clicking the extension toolbar icon.
// Falls back to opening panel.html in a tab on browsers without chrome.sidePanel.
if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch(() => {});
} else {
  chrome.action.onClicked.addListener(() => {
    chrome.tabs.create({ url: chrome.runtime.getURL('panel.html') });
  });
}

// Handles opening the full-page Loot Vault & PDF Report tab from either modal or side panel.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'fpc:openReport') {
    chrome.tabs
      .create({ url: chrome.runtime.getURL('report.html') })
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  return false;
});
