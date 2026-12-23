// El clic en el icono da permiso para leer esa pestaña (activeTab) y abre el
// panel lateral, que sigue abierto al cambiar de pestaña.
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
  chrome.storage.session.set({ objetivo: { tabId: tab.id, windowId: tab.windowId, at: Date.now() } });
});
