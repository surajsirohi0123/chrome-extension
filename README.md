# Lumen Highlighter

A browser extension for highlighting text on any website, inspired by Glasp. Your highlights are saved locally and restored automatically every time you revisit a page.

## Features

- **Four highlight colors** — yellow, green, blue, pink
- **Floating toolbar** appears when you select text
- **Add notes** to any highlight
- **Auto-restore** — your highlights reappear when you return to a page
- **Full-text search** across all your highlights
- **Organize by page** — see everything you've saved from the current page, or browse all pages
- **Export as Markdown** — download everything as a clean `.md` file
- **Keyboard shortcut** — `Cmd/Ctrl + Shift + H` to highlight selected text
- **Right-click menu** — highlight in any color without using the toolbar
- **Click a highlight** to remove it or copy its text
- **Local-only storage** — nothing leaves your browser

## Installation (unpacked)

1. Download or clone this folder.
2. Open Chrome and go to `chrome://extensions`
3. Toggle **Developer mode** on (top-right).
4. Click **Load unpacked** and select the `highlighter-extension` folder.
5. Pin Lumen to your toolbar for quick access.

Also works in Edge, Brave, Arc, and other Chromium browsers — same steps.

## How to use

1. Select any text on any webpage.
2. A small dark toolbar appears above your selection.
3. Click a color to highlight, or the `✎` to highlight with a note.
4. Open the Lumen popup (toolbar icon) anytime to browse, search, or export your highlights.
5. Click any highlight card in the popup to jump to it on the page.
6. Click a highlight on the page to copy or remove it.

## File structure

```
highlighter-extension/
├── manifest.json      # Extension manifest (MV3)
├── background.js      # Service worker: context menu + shortcuts
├── content.js         # Injected into pages: selection, rendering, persistence
├── content.css        # Styles for on-page toolbar and highlights
├── popup.html         # The popup UI
├── popup.css          # Popup styles
├── popup.js           # Popup logic
└── icons/             # 16/48/128 px icons
```

## Privacy

Everything is stored via `chrome.storage.local` — on your device only. No accounts, no servers, no telemetry.
