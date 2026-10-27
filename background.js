function openLibrary() {
  chrome.tabs.create({ url: chrome.runtime.getURL("library.html") });
}

chrome.action.onClicked.addListener(openLibrary);

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "open-library") openLibrary();
});