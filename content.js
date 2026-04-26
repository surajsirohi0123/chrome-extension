// Content script for Lumen Highlighter
// Handles: selection detection, highlight rendering, floating toolbar, persistence

(function () {
  "use strict";

  // Avoid double injection
  if (window.__lumenHighlighterLoaded) return;
  window.__lumenHighlighterLoaded = true;

  const PAGE_URL = location.href.split("#")[0];
  const PAGE_TITLE = document.title || PAGE_URL;

  const COLORS = {
    yellow: "#ffe27a",
    green: "#b4ecb4",
    blue: "#a5d8ff",
    pink: "#ffbcd1"
  };

  let toolbar = null;
  let currentSelection = null;

  // --------- Storage helpers ----------
  function getStoredHighlights() {
    return new Promise((resolve) => {
      chrome.storage.local.get(["highlights"], (res) => {
        resolve(res.highlights || {});
      });
    });
  }

  async function saveHighlight(entry) {
    const store = await getStoredHighlights();
    if (!store[PAGE_URL]) {
      store[PAGE_URL] = {
        title: PAGE_TITLE,
        url: PAGE_URL,
        items: []
      };
    }
    store[PAGE_URL].title = PAGE_TITLE;
    store[PAGE_URL].items.push(entry);
    await chrome.storage.local.set({ highlights: store });
    chrome.runtime.sendMessage({ action: "highlightAdded" }).catch(() => {});
  }

  async function removeHighlightById(id) {
    const store = await getStoredHighlights();
    const page = store[PAGE_URL];
    if (!page) return;
    page.items = page.items.filter((h) => h.id !== id);
    if (page.items.length === 0) {
      delete store[PAGE_URL];
    }
    await chrome.storage.local.set({ highlights: store });
    chrome.runtime.sendMessage({ action: "highlightRemoved" }).catch(() => {});
  }

  // --------- Highlight rendering ----------
  function makeId() {
    return "lh_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }

  function wrapRangeWithHighlight(range, id, color, note) {
    // Walk text nodes in range and wrap each in a <mark>
    if (range.collapsed) return [];

    const root = range.commonAncestorContainer;
    const walker = document.createTreeWalker(
      root.nodeType === Node.TEXT_NODE ? root.parentNode : root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: (node) => {
          if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          // Skip scripts/styles
          const p = node.parentNode;
          if (!p) return NodeFilter.FILTER_REJECT;
          const tag = p.nodeName;
          if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") return NodeFilter.FILTER_REJECT;
          // Skip if inside an existing highlight
          if (p.closest && p.closest(".lumen-highlight")) return NodeFilter.FILTER_REJECT;
          // Skip if inside our UI
          if (p.closest && p.closest(".lumen-ui")) return NodeFilter.FILTER_REJECT;
          if (!range.intersectsNode(node)) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const wrappedNodes = [];
    const textNodes = [];
    let current = walker.nextNode();
    while (current) {
      textNodes.push(current);
      current = walker.nextNode();
    }

    textNodes.forEach((textNode) => {
      const nodeRange = document.createRange();
      nodeRange.selectNodeContents(textNode);

      // Compute intersection
      const start =
        range.startContainer === textNode
          ? range.startOffset
          : range.comparePoint(textNode, 0) < 0
          ? 0
          : 0;
      const end =
        range.endContainer === textNode
          ? range.endOffset
          : textNode.nodeValue.length;

      let realStart = 0;
      let realEnd = textNode.nodeValue.length;
      if (textNode === range.startContainer) realStart = range.startOffset;
      if (textNode === range.endContainer) realEnd = range.endOffset;

      if (realStart >= realEnd) return;

      // Split and wrap the middle piece
      const before = textNode.nodeValue.slice(0, realStart);
      const middle = textNode.nodeValue.slice(realStart, realEnd);
      const after = textNode.nodeValue.slice(realEnd);

      if (!middle) return;

      const parent = textNode.parentNode;
      if (!parent) return;

      const frag = document.createDocumentFragment();
      if (before) frag.appendChild(document.createTextNode(before));

      const mark = document.createElement("mark");
      mark.className = "lumen-highlight";
      mark.dataset.lumenId = id;
      mark.dataset.lumenColor = color;
      mark.style.backgroundColor = COLORS[color] || COLORS.yellow;
      if (note) mark.dataset.lumenNote = note;
      mark.appendChild(document.createTextNode(middle));
      mark.addEventListener("click", onHighlightClick);
      frag.appendChild(mark);
      wrappedNodes.push(mark);

      if (after) frag.appendChild(document.createTextNode(after));

      parent.replaceChild(frag, textNode);
    });

    return wrappedNodes;
  }

  function onHighlightClick(e) {
    e.stopPropagation();
    const mark = e.currentTarget;
    const id = mark.dataset.lumenId;
    showHighlightMenu(mark, id);
  }

  function showHighlightMenu(mark, id) {
    removeToolbar();
    const rect = mark.getBoundingClientRect();
    const menu = document.createElement("div");
    menu.className = "lumen-ui lumen-mini-menu";
    menu.style.top = window.scrollY + rect.bottom + 6 + "px";
    menu.style.left = window.scrollX + rect.left + "px";

    const removeBtn = document.createElement("button");
    removeBtn.className = "lumen-mini-btn";
    removeBtn.title = "Remove highlight";
    removeBtn.innerHTML = "✕ Remove";
    removeBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await removeHighlight(id);
      menu.remove();
    });

    const copyBtn = document.createElement("button");
    copyBtn.className = "lumen-mini-btn";
    copyBtn.title = "Copy text";
    copyBtn.innerHTML = "⧉ Copy";
    copyBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const text = document.querySelectorAll(`.lumen-highlight[data-lumen-id="${id}"]`);
      let combined = "";
      text.forEach((n) => (combined += n.textContent));
      navigator.clipboard.writeText(combined).catch(() => {});
      copyBtn.innerHTML = "✓ Copied";
      setTimeout(() => menu.remove(), 700);
    });

    menu.appendChild(copyBtn);
    menu.appendChild(removeBtn);
    document.body.appendChild(menu);

    const clickAway = (ev) => {
      if (!menu.contains(ev.target) && ev.target !== mark) {
        menu.remove();
        document.removeEventListener("mousedown", clickAway);
      }
    };
    setTimeout(() => document.addEventListener("mousedown", clickAway), 0);
  }

  async function removeHighlight(id) {
    const nodes = document.querySelectorAll(`.lumen-highlight[data-lumen-id="${id}"]`);
    nodes.forEach((n) => {
      const parent = n.parentNode;
      if (!parent) return;
      while (n.firstChild) parent.insertBefore(n.firstChild, n);
      parent.removeChild(n);
      parent.normalize();
    });
    await removeHighlightById(id);
  }

  // --------- Floating selection toolbar ----------
  function removeToolbar() {
    if (toolbar) {
      toolbar.remove();
      toolbar = null;
    }
  }

  function showToolbar(selection) {
    removeToolbar();
    if (!selection || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    currentSelection = {
      range: range.cloneRange(),
      text: selection.toString()
    };

    toolbar = document.createElement("div");
    toolbar.className = "lumen-ui lumen-toolbar";
    toolbar.style.top = window.scrollY + rect.top - 44 + "px";
    toolbar.style.left = window.scrollX + rect.left + rect.width / 2 + "px";

    Object.keys(COLORS).forEach((color) => {
      const btn = document.createElement("button");
      btn.className = "lumen-color-btn";
      btn.style.backgroundColor = COLORS[color];
      btn.title = `Highlight ${color}`;
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        applyHighlight(color);
      });
      toolbar.appendChild(btn);
    });

    const sep = document.createElement("div");
    sep.className = "lumen-sep";
    toolbar.appendChild(sep);

    const noteBtn = document.createElement("button");
    noteBtn.className = "lumen-action-btn";
    noteBtn.innerHTML = "✎";
    noteBtn.title = "Highlight with note";
    noteBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      promptNoteAndHighlight();
    });
    toolbar.appendChild(noteBtn);

    document.body.appendChild(toolbar);
  }

  function promptNoteAndHighlight() {
    const note = prompt("Add a note to this highlight (optional):", "");
    if (note === null) return; // cancelled
    applyHighlight("yellow", note || "");
  }

  async function applyHighlight(color, note = "") {
    if (!currentSelection) {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) {
        currentSelection = { range: sel.getRangeAt(0).cloneRange(), text: sel.toString() };
      }
    }
    if (!currentSelection) return;

    const id = makeId();
    const range = currentSelection.range;
    const text = currentSelection.text.trim();
    if (!text) return;

    wrapRangeWithHighlight(range, id, color, note);

    // Capture context snippet
    const contextNode = range.commonAncestorContainer.nodeType === Node.TEXT_NODE
      ? range.commonAncestorContainer.parentElement
      : range.commonAncestorContainer;
    const context = contextNode && contextNode.textContent
      ? contextNode.textContent.slice(0, 500)
      : "";

    const entry = {
      id,
      text,
      color,
      note,
      context,
      createdAt: Date.now()
    };
    await saveHighlight(entry);

    // Clear selection and toolbar
    window.getSelection().removeAllRanges();
    removeToolbar();
    currentSelection = null;
  }

  // --------- Selection listener ----------
  document.addEventListener("mouseup", (e) => {
    // Don't fire if clicking inside our UI
    if (e.target.closest && e.target.closest(".lumen-ui")) return;
    setTimeout(() => {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
        showToolbar(sel);
      } else {
        removeToolbar();
      }
    }, 10);
  });

  document.addEventListener("mousedown", (e) => {
    if (e.target.closest && e.target.closest(".lumen-ui")) return;
    removeToolbar();
  });

  document.addEventListener("scroll", () => removeToolbar(), { passive: true });

  // --------- Message listener from popup/background ----------
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.action === "highlightSelection") {
      applyHighlight(msg.color || "yellow");
      sendResponse({ ok: true });
    } else if (msg.action === "scrollToHighlight") {
      const node = document.querySelector(`.lumen-highlight[data-lumen-id="${msg.id}"]`);
      if (node) {
        node.scrollIntoView({ behavior: "smooth", block: "center" });
        node.classList.add("lumen-flash");
        setTimeout(() => node.classList.remove("lumen-flash"), 1600);
      }
      sendResponse({ ok: !!node });
    } else if (msg.action === "removeHighlight") {
      removeHighlight(msg.id).then(() => sendResponse({ ok: true }));
      return true;
    } else if (msg.action === "restoreHighlights") {
      restoreHighlights().then((count) => sendResponse({ ok: true, count }));
      return true;
    }
    return true;
  });

  // --------- Restore highlights on page load ----------
  async function restoreHighlights() {
    const store = await getStoredHighlights();
    const page = store[PAGE_URL];
    if (!page || !page.items) return 0;

    let restored = 0;
    page.items.forEach((item) => {
      // Find the text in the page and re-wrap it
      const found = findAndWrapText(item.text, item.id, item.color, item.note, item.context);
      if (found) restored++;
    });
    return restored;
  }

  function findAndWrapText(text, id, color, note, context) {
    if (!text || text.length < 2) return false;

    // Search for text in the page (use context to disambiguate)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => {
        const p = node.parentNode;
        if (!p) return NodeFilter.FILTER_REJECT;
        const tag = p.nodeName;
        if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") return NodeFilter.FILTER_REJECT;
        if (p.closest && p.closest(".lumen-highlight")) return NodeFilter.FILTER_REJECT;
        if (p.closest && p.closest(".lumen-ui")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    // Collect all text content with node references
    const segments = [];
    let node = walker.nextNode();
    while (node) {
      segments.push({ node, text: node.nodeValue });
      node = walker.nextNode();
    }

    // Try to find the text spanning possibly multiple nodes
    const fullText = segments.map((s) => s.text).join("");
    let searchText = text;

    // Prefer matching within a context-like area
    let startIdx = -1;
    if (context) {
      const ctxIdx = fullText.indexOf(context.slice(0, 80));
      if (ctxIdx >= 0) {
        const localIdx = fullText.indexOf(searchText, Math.max(0, ctxIdx - 200));
        if (localIdx >= 0) startIdx = localIdx;
      }
    }
    if (startIdx < 0) startIdx = fullText.indexOf(searchText);
    if (startIdx < 0) return false;

    const endIdx = startIdx + searchText.length;

    // Map global start/end to node offsets
    let globalPos = 0;
    let startNode = null,
      startOffset = 0,
      endNode = null,
      endOffset = 0;
    for (const seg of segments) {
      const segEnd = globalPos + seg.text.length;
      if (!startNode && startIdx >= globalPos && startIdx < segEnd) {
        startNode = seg.node;
        startOffset = startIdx - globalPos;
      }
      if (!endNode && endIdx > globalPos && endIdx <= segEnd) {
        endNode = seg.node;
        endOffset = endIdx - globalPos;
        break;
      }
      globalPos = segEnd;
    }

    if (!startNode || !endNode) return false;

    try {
      const range = document.createRange();
      range.setStart(startNode, startOffset);
      range.setEnd(endNode, endOffset);
      wrapRangeWithHighlight(range, id, color, note);
      return true;
    } catch (e) {
      return false;
    }
  }

  // Auto-restore on load (with small delay to let page settle)
  if (document.readyState === "complete") {
    setTimeout(() => restoreHighlights(), 400);
  } else {
    window.addEventListener("load", () => setTimeout(() => restoreHighlights(), 400));
  }
})();
