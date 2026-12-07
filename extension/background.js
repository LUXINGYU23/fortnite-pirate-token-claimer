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
