// Background service worker for Lumen Highlighter

// Create context menu on install
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "highlight-selection",
    title: "Highlight with Lumen",
    contexts: ["selection"]
  });

  chrome.contextMenus.create({
    id: "highlight-yellow",
    parentId: "highlight-selection",
    title: "Yellow",
    contexts: ["selection"]
  });

  chrome.contextMenus.create({
    id: "highlight-green",
    parentId: "highlight-selection",
    title: "Green",
    contexts: ["selection"]
  });

  chrome.contextMenus.create({
    id: "highlight-blue",
    parentId: "highlight-selection",
    title: "Blue",
    contexts: ["selection"]
  });

  chrome.contextMenus.create({
    id: "highlight-pink",
    parentId: "highlight-selection",
    title: "Pink",
    contexts: ["selection"]
  });
});

// Handle context menu clicks
chrome.contextMenus.onClicked.addListener((info, tab) => {
  const colorMap = {
    "highlight-yellow": "yellow",
    "highlight-green": "green",
    "highlight-blue": "blue",
    "highlight-pink": "pink"
  };

  const color = colorMap[info.menuItemId];
  if (color && tab?.id) {
    chrome.tabs.sendMessage(tab.id, {
      action: "highlightSelection",
      color: color
    }).catch(() => {
      // Content script might not be loaded; ignore
    });
  }
});

// Keyboard shortcut
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "highlight-selection" && tab?.id) {
    chrome.tabs.sendMessage(tab.id, {
      action: "highlightSelection",
      color: "yellow"
    }).catch(() => {});
  }
});

// Message relay from content script to popup (for live updates)
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "highlightAdded" || msg.action === "highlightRemoved") {
    // Broadcast to popup if it's open
    chrome.runtime.sendMessage(msg).catch(() => {});
  }
  sendResponse({ ok: true });
  return true;
});
