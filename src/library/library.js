/* library.js — the saved-works dashboard (Pro). Reads chrome.storage.local,
   renders cards, and writes back note/status edits in place. */
(function () {
  "use strict";
  const { store, license } = AO3RC;
  const $ = (id) => document.getElementById(id);

  let entries = []; // array form of the library map
  const view = { status: "all", q: "", sort: "recent" };
  let lastLocalWrite = 0; // suppress our own storage events (which would steal note focus)

  const fmtWords = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k words` : `${n} words`);
  const ago = (ts) => {
    if (!ts) return "";
    const d = Math.floor((Date.now() - ts) / 86400000);
    if (d <= 0) return "today";
    if (d === 1) return "yesterday";
    if (d < 30) return `${d}d ago`;
    if (d < 365) return `${Math.floor(d / 30)}mo ago`;
    return `${Math.floor(d / 365)}y ago`;
  };
  const debounce = (fn, ms) => {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  };

  /** Patch a single field without bumping lastReadAt (so notes don't reorder). */
  async function patch(id, field, value) {
    const { library } = await store.get("library");
    if (!library || !library[id]) return;
    library[id][field] = value;
    lastLocalWrite = Date.now();
    await store.set({ library });
    const local = entries.find((e) => e.id === id);
    if (local) local[field] = value;
  }

  async function load() {
    const lib = await store.getLibrary();
    entries = Object.entries(lib).map(([id, v]) => ({ id, ...v }));
    render();
  }

  function filtered() {
    let list = entries.slice();
    if (view.status !== "all") list = list.filter((e) => (e.status || "reading") === view.status);
    if (view.q) {
      const q = view.q.toLowerCase();
      list = list.filter((e) =>
        [e.title, (e.authors || []).join(" "), (e.fandoms || []).join(" "), e.note || ""]
          .join(" ")
          .toLowerCase()
          .includes(q)
      );
    }
    const by = {
      recent: (a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0),
      added: (a, b) => (b.savedAt || 0) - (a.savedAt || 0),
      title: (a, b) => (a.title || "").localeCompare(b.title || ""),
      words: (a, b) => (b.words || 0) - (a.words || 0),
    };
    return list.sort(by[view.sort] || by.recent);
  }

  function render() {
    const grid = $("grid");
    const list = filtered();
    grid.innerHTML = "";

    $("empty").hidden = entries.length > 0;
    $("count").textContent = entries.length
      ? `${list.length} of ${entries.length} work${entries.length === 1 ? "" : "s"}`
      : "";

    const tpl = $("cardTpl").content;
    for (const e of list) {
      const node = tpl.cloneNode(true);
      const card = node.querySelector(".work");

      node.querySelector(".work-progress span").style.width =
        `${Math.round((e.progressRatio || 0) * 100)}%`;

      const a = node.querySelector(".work-title a");
      a.textContent = e.title || "Untitled";
      a.href = e.url || "#";

      node.querySelector(".work-by").textContent = "by " + (e.authors || ["Anonymous"]).join(", ");
      const fandoms = node.querySelector(".work-fandoms");
      fandoms.textContent = (e.fandoms || []).slice(0, 3).join(" · ");
      fandoms.hidden = !(e.fandoms && e.fandoms.length);

      const status = node.querySelector(".work-status");
      status.value = e.status || "reading";
      status.addEventListener("change", () => patch(e.id, "status", status.value).then(maybeRefilter));

      node.querySelector(".work-words").textContent = e.words ? fmtWords(e.words) : "";

      const note = node.querySelector(".work-note");
      note.value = e.note || "";
      note.addEventListener("input", debounce(() => patch(e.id, "note", note.value), 400));

      node.querySelector(".work-saved").textContent = e.savedAt ? `saved ${ago(e.savedAt)}` : "";

      node.querySelector(".work-remove").addEventListener("click", async () => {
        lastLocalWrite = Date.now();
        await store.removeLibrary(e.id);
        entries = entries.filter((x) => x.id !== e.id);
        card.style.opacity = "0";
        setTimeout(render, 140);
      });

      grid.appendChild(node);
    }
  }

  // If a status change moves a card out of the current filter, re-render.
  function maybeRefilter() {
    if (view.status !== "all") render();
  }

  function wireControls() {
    $("search").addEventListener("input", debounce((e) => {
      view.q = e.target.value;
      render();
    }, 150));

    $("tabs").addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      $("tabs").querySelectorAll("button").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      view.status = btn.dataset.status;
      render();
    });

    $("sort").addEventListener("change", (e) => {
      view.sort = e.target.value;
      render();
    });

    $("exportJson").addEventListener("click", async () => {
      const lib = await store.getLibrary();
      const blob = new Blob([JSON.stringify(lib, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ribbon-library-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      flash(`Exported ${Object.keys(lib).length} work(s).`, "ok");
    });

    $("importJson").addEventListener("click", () => $("importFile").click());
    $("importFile").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      e.target.value = ""; // allow re-importing the same file
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("shape");
        const lib = await store.getLibrary();
        let added = 0;
        let kept = 0;
        for (const [id, entry] of Object.entries(data)) {
          if (!entry || typeof entry !== "object" || !entry.title) continue;
          if (lib[id]) { kept++; continue; } // never overwrite local edits
          lib[id] = entry;
          added++;
        }
        lastLocalWrite = Date.now();
        await store.set({ library: lib });
        await load();
        flash(`Imported ${added} work(s)${kept ? `, kept ${kept} already here` : ""}.`, "ok");
      } catch (err) {
        flash("That file isn't a valid Ribbon backup.", "err");
      }
    });
  }

  let flashTimer = null;
  function flash(msg, kind) {
    const el = $("ioMsg");
    el.textContent = msg;
    el.className = "io-msg " + (kind || "");
    el.hidden = false;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => (el.hidden = true), 5000);
  }

  async function applyLibraryTheme() {
    const s = await store.getSettings();
    // Follow the reader theme, but only when reading-theme styling is enabled.
    document.documentElement.dataset.ribbonTheme = s.enableReaderStyling ? s.theme : "paper";
  }

  async function main() {
    await applyLibraryTheme(); // theme the page (including the locked view)

    // Settings is reachable here too (works even on the locked/trial view).
    $("settingsBtn").addEventListener("click", () => chrome.runtime.sendMessage({ type: "openSettings" }));

    chrome.storage.onChanged.addListener((c, area) => {
      if (area !== "local") return;
      if (c.settings) applyLibraryTheme(); // live theme switching
      // Reload the grid only for changes from *other* tabs — ignore our own
      // writes so a note edit doesn't re-render and yank focus from the textarea.
      if (c.library && Date.now() - lastLocalWrite > 1000) load();
    });

    const isPro = await license.isPro();
    $("locked").hidden = isPro;
    $("app").hidden = !isPro;
    if (!isPro) return;
    wireControls();
    await load();
  }

  main();
})();
