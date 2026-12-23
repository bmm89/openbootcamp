// El clic da permiso para leer esa pestaña y abre el panel. Si ya estaba abierto, le pide que mire la nueva.
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
  chrome.runtime.sendMessage({ tabId: tab.id, windowId: tab.windowId }).catch(() => { /* aún no hay panel */ });
});
