// Popup script for Lumen Highlighter

const COLOR_MAP = {
  yellow: "#ffe27a",
  green: "#b4ecb4",
  blue: "#a5d8ff",
  pink: "#ffbcd1"
};

let currentView = "current"; // 'current' | 'all'
let searchQuery = "";
let currentTabUrl = "";

// ---------- Utilities ----------
function timeAgo(ts) {
  const diff = Date.now() - ts;
  const s = Math.floor(diff / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo}mo ago`;
  return `${Math.floor(mo / 12)}y ago`;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function normalizeUrl(url) {
  return (url || "").split("#")[0];
}

function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// ---------- Data ----------
async function getAllHighlights() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["highlights"], (res) => {
      resolve(res.highlights || {});
    });
  });
}

async function getCurrentTab() {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      resolve(tabs[0] || null);
    });
  });
}

// ---------- Rendering ----------
function render(store) {
  const content = document.getElementById("content");
  const empty = document.getElementById("empty");

  // Gather pages
  let pages = Object.values(store);

  // Filter by view
  if (currentView === "current") {
    pages = pages.filter((p) => normalizeUrl(p.url) === currentTabUrl);
  }

  // Filter by search
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    pages = pages
      .map((p) => ({
        ...p,
        items: p.items.filter(
          (h) =>
            h.text.toLowerCase().includes(q) ||
            (h.note && h.note.toLowerCase().includes(q)) ||
            p.title.toLowerCase().includes(q)
        )
      }))
      .filter((p) => p.items.length > 0);
  }

  // Sort: each page's items by newest first; pages by most recent activity
  pages.forEach((p) => p.items.sort((a, b) => b.createdAt - a.createdAt));
  pages.sort((a, b) => {
    const aMax = Math.max(...a.items.map((i) => i.createdAt));
    const bMax = Math.max(...b.items.map((i) => i.createdAt));
    return bMax - aMax;
  });

  // Update stats
  const allItems = Object.values(store).reduce((n, p) => n + p.items.length, 0);
  document.getElementById("totalCount").textContent = allItems;

  // Empty state
  if (pages.length === 0) {
    empty.style.display = "flex";
    // Remove existing page-group nodes
    document.querySelectorAll(".page-group").forEach((n) => n.remove());
    if (searchQuery) {
      empty.querySelector("h2").textContent = "No matches";
      empty.querySelector("p").textContent = `Nothing found for "${searchQuery}". Try different words.`;
    } else if (currentView === "current") {
      empty.querySelector("h2").textContent = "Nothing on this page";
      empty.querySelector("p").textContent = "Select text on the current page to start highlighting.";
    } else {
      empty.querySelector("h2").textContent = "No highlights yet";
      empty.querySelector("p").textContent =
        "Select any text on a page to begin highlighting. Your thoughts live here.";
    }
    return;
  }

  empty.style.display = "none";
  document.querySelectorAll(".page-group").forEach((n) => n.remove());

  pages.forEach((page, pageIdx) => {
    const group = document.createElement("div");
    group.className = "page-group";

    const header = document.createElement("div");
    header.className = "page-header";
    const displayTitle = page.title || getDomain(page.url);
    header.innerHTML = `
      <div class="page-title"><a href="${escapeHtml(page.url)}" target="_blank" title="${escapeHtml(page.url)}">${escapeHtml(displayTitle)}</a></div>
      <div class="page-count">${page.items.length} · ${escapeHtml(getDomain(page.url))}</div>
    `;
    group.appendChild(header);

    page.items.forEach((item, idx) => {
      const card = document.createElement("div");
      card.className = "highlight-card";
      card.style.animationDelay = `${Math.min(idx, 8) * 30}ms`;

      const isOnCurrentPage = normalizeUrl(page.url) === currentTabUrl;

      card.innerHTML = `
        <div class="color-bar" style="background:${COLOR_MAP[item.color] || COLOR_MAP.yellow}"></div>
        <div class="highlight-text">${escapeHtml(item.text)}</div>
        ${item.note ? `<div class="highlight-note">${escapeHtml(item.note)}</div>` : ""}
        <div class="highlight-meta">
          <span>${timeAgo(item.createdAt)}</span>
          <div class="card-actions">
            <button class="card-btn copy" title="Copy text">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
              </svg>
            </button>
            <button class="card-btn delete" title="Delete highlight">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
                <path d="M10 11v6M14 11v6"/>
              </svg>
            </button>
          </div>
        </div>
      `;

      // Click the card → scroll to highlight (or open page + highlight)
      card.addEventListener("click", (e) => {
        if (e.target.closest(".card-btn")) return;
        if (isOnCurrentPage) {
          chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]?.id) {
              chrome.tabs.sendMessage(tabs[0].id, {
                action: "scrollToHighlight",
                id: item.id
              }).catch(() => {});
            }
          });
        } else {
          chrome.tabs.create({ url: page.url });
        }
      });

      // Copy button
      card.querySelector(".copy").addEventListener("click", async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(item.text);
          const btn = e.currentTarget;
          const original = btn.innerHTML;
          btn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
          setTimeout(() => (btn.innerHTML = original), 900);
        } catch {}
      });

      // Delete button
      card.querySelector(".delete").addEventListener("click", async (e) => {
        e.stopPropagation();
        await deleteHighlight(page.url, item.id);
      });

      group.appendChild(card);
    });

    content.appendChild(group);
  });
}

async function deleteHighlight(pageUrl, id) {
  const store = await getAllHighlights();
  const page = store[pageUrl];
  if (!page) return;
  page.items = page.items.filter((h) => h.id !== id);
  if (page.items.length === 0) delete store[pageUrl];
  await chrome.storage.local.set({ highlights: store });

  // Also try to remove the visual highlight on the tab if it's the current one
  if (normalizeUrl(pageUrl) === currentTabUrl) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, { action: "removeHighlight", id }).catch(() => {});
      }
    });
  }

  refresh();
}

async function refresh() {
  const store = await getAllHighlights();
  render(store);
}

// ---------- Export ----------
async function exportAll() {
  const store = await getAllHighlights();
  const pages = Object.values(store);
  if (pages.length === 0) {
    alert("No highlights to export yet.");
    return;
  }

  let md = `# My Highlights\n\n*Exported ${new Date().toLocaleDateString()}*\n\n---\n\n`;

  pages.forEach((page) => {
    md += `## ${page.title}\n`;
    md += `[${page.url}](${page.url})\n\n`;
    page.items
      .slice()
      .sort((a, b) => a.createdAt - b.createdAt)
      .forEach((h) => {
        md += `> ${h.text}\n`;
        if (h.note) md += `\n*Note: ${h.note}*\n`;
        md += `\n`;
      });
    md += `---\n\n`;
  });

  const blob = new Blob([md], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `lumen-highlights-${new Date().toISOString().slice(0, 10)}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ---------- Event wiring ----------
document.addEventListener("DOMContentLoaded", async () => {
  const tab = await getCurrentTab();
  currentTabUrl = normalizeUrl(tab?.url || "");

  // Tabs
  document.querySelectorAll(".tab").forEach((t) => {
    t.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
      t.classList.add("active");
      currentView = t.dataset.view;
      refresh();
    });
  });

  // Search
  document.getElementById("search").addEventListener("input", (e) => {
    searchQuery = e.target.value.trim();
    refresh();
  });

  // Export
  document.getElementById("exportBtn").addEventListener("click", exportAll);

  // Listen for live updates from content script
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === "highlightAdded" || msg.action === "highlightRemoved") {
      refresh();
    }
  });

  refresh();
});
