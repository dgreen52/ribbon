/*
 * reader.js — everything that happens on an open work page.
 *   • applies the reading theme (free)
 *   • tracks progress + offers to resume (free)
 *   • shows accurate reading time (free)
 *   • the corner toolbar: save to library + export EPUB (Pro)
 */
(function () {
  "use strict";
  const { ao3, store, license, epub } = AO3RC;
  if (ao3.pageKind() !== "work") return;

  const THEMES = {
    paper: { bg: "#f5efe3", fg: "#2c2722", soft: "#efe7d6" },
    sepia: { bg: "#ece0c8", fg: "#433526", soft: "#e3d4b6" },
    dusk: { bg: "#2b2d33", fg: "#d8d6d0", soft: "#33363d" },
    midnight: { bg: "#141519", fg: "#c9c7c1", soft: "#1c1d22" },
  };
  const FONTS = {
    default: null,
    serif: "Georgia, 'Iowan Old Style', Palatino, 'Book Antiqua', serif",
    sans: "system-ui, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    dyslexic: "'OpenDyslexic', 'Comic Sans MS', Verdana, sans-serif",
  };

  let styleEl = null;
  function applyTheme(s) {
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "ribbon-theme";
      document.documentElement.appendChild(styleEl);
    }
    if (!s.enableReaderStyling) {
      styleEl.textContent = "";
      return;
    }
    const t = THEMES[s.theme] || THEMES.paper;
    const fam = FONTS[s.fontFamily];
    const measure = s.measure > 0 ? `${s.measure}rem` : "none";
    const link = s.theme === "dusk" || s.theme === "midnight" ? "#e6a9b0" : "#8c2f39";
    styleEl.textContent = `
      html, body, #outer, #main { background:${t.bg} !important; }
      /* Recolour the whole work region — title, byline, stats, prose — not
         just the body text, so dark themes don't leave black-on-black. */
      #main, #main .title, #main .byline, #main .heading,
      #main dl.meta, #main dl.meta dt, #main dl.meta dd,
      #main .preface, #main .preface *, #main .module,
      #main h1, #main h2, #main h3, #main h4, #main h5, #main h6,
      #main p, #main li, #main dt, #main dd, #main blockquote,
      #main span, #main em, #main strong,
      #main label, #main legend, #main fieldset, #main .footnote, #main .actions,
      #main .userstuff, #main .userstuff * {
        color:${t.fg} !important;
      }
      #main .userstuff, #main #workskin {
        font-size:${s.fontSize}% !important;
        line-height:${s.lineHeight}% !important;
        ${fam ? `font-family:${fam} !important;` : ""}
      }
      #main #workskin {
        max-width:${measure} !important;
        margin-left:auto !important; margin-right:auto !important;
      }
      #main a, #main .byline a, #main .heading a, #main .userstuff a { color:${link} !important; }
      /* Themed surfaces: kudos, meta, and the comment form (AO3 gives the
         fieldset a hard-coded light background that otherwise glares). */
      #main .preface .module, #main .work.meta, #main #feedback,
      #main fieldset, #main #add_comment_placeholder, #main .comment_form,
      #main form.new_comment, #main .kudos {
        background:${t.soft} !important;
      }
      #main fieldset { border-color:rgba(128,128,128,0.28) !important; }
      /* Keep editable fields legible regardless of theme. */
      #main input[type="text"], #main input[type="email"], #main textarea {
        background:#fbf8f2 !important; color:#2c2722 !important;
        border-color:rgba(128,128,128,0.4) !important;
      }
    `;
  }

  /* ---- progress + resume --------------------------------------------- */

  const workId = ao3.workId();
  const chapterId = ao3.chapterId();
  let bar = null;

  function docRatio() {
    const h = document.documentElement.scrollHeight - window.innerHeight;
    return h > 0 ? Math.min(1, Math.max(0, window.scrollY / h)) : 0;
  }

  function updateBar() {
    if (bar) bar.style.width = `${(docRatio() * 100).toFixed(1)}%`;
  }

  // Only persist in response to real scrolling. Crucially we do NOT save on
  // load — otherwise the top-of-page position (~0%) would clobber the saved
  // spot before maybeOfferResume() ever gets to read it.
  let saveTimer = null;
  function persist() {
    const ratio = docRatio();
    updateBar();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      await store.setProgress(workId, chapterId, {
        ratio,
        scrollY: window.scrollY,
        title: (ao3.workMeta() || {}).title,
        url: location.href,
      });
      const lib = await store.getLibrary();
      if (lib[workId]) store.upsertLibrary(workId, { progressRatio: ratio });
    }, 600);
  }

  async function maybeOfferResume() {
    const s = await store.getSettings();
    if (!s.autoResume) return;
    // A manual highlight is the most precise "where I was" marker — prefer it.
    const hlEl = latestHighlightEl();
    if (hlEl) {
      toast("Jump back to your last highlight", "Take me there", () =>
        hlEl.scrollIntoView({ behavior: "smooth", block: "center" })
      );
      return;
    }

    const all = await store.getProgress();
    const work = all[workId];
    if (!work || !work.chapters) return;
    const p = work.chapters[chapterId]; // resume is per-chapter now
    if (!p) return;
    if (p.ratio < 0.04 || p.ratio > 0.96) return;
    if (Math.abs(docRatio() - p.ratio) < 0.03) return;

    toast(
      `Pick up where you left off — ${Math.round(p.ratio * 100)}% in`,
      "Resume",
      () => {
        const target = (document.documentElement.scrollHeight - window.innerHeight) * p.ratio;
        window.scrollTo({ top: target, behavior: "smooth" });
      }
    );
  }

  /* ---- corner toolbar ------------------------------------------------- */

  const ICONS = {
    bookmark:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
    epub:
      '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 3v11m0 0l-4-4m4 4l4-4M5 19h14"/></svg>',
    clock:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/></svg>',
    hl:
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 20h6M14 4l6 6-8 8-6 1 1-6z"/></svg>',
    gear:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.3"/><circle cx="8" cy="17" r="2.3"/></svg>',
  };

  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function readingTime(words) {
    const mins = Math.max(1, Math.round(words / 250));
    if (mins < 60) return `${mins} min read`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h}h ${m}m read` : `${h}h read`;
  }

  async function buildToolbar() {
    const prior = document.querySelector(".ribbon-toolbar");
    if (prior) prior.remove(); // rebuildable: e.g. when Pro is activated live
    const meta = ao3.workMeta();
    if (!meta) return;
    const isPro = await license.isPro();

    const wrap = el("div", "ribbon-ui ribbon-toolbar");
    const time = el(
      "div",
      "ribbon-meta",
      `${ICONS.clock}<span>${readingTime(meta.words)}</span>`
    );

    const saveBtn = el("button", "ribbon-btn", `${ICONS.bookmark}<span>Save</span>`);
    saveBtn.title = isPro ? "Save to your library with notes" : "Ribbon Pro";
    if (!isPro) saveBtn.classList.add("is-locked");

    const epubBtn = el("button", "ribbon-btn", `${ICONS.epub}<span>EPUB</span>`);
    epubBtn.title = isPro ? "Download this work as EPUB" : "Ribbon Pro";
    if (!isPro) epubBtn.classList.add("is-locked");

    const lib = await store.getLibrary();
    if (lib[workId]) {
      saveBtn.classList.add("is-on");
      saveBtn.querySelector("span").textContent = "Saved";
    }

    saveBtn.addEventListener("click", async () => {
      if (!(await license.isPro())) return upsell("Saving works to your library");
      const existing = (await store.getLibrary())[workId];
      if (existing) {
        await store.removeLibrary(workId);
        saveBtn.classList.remove("is-on");
        saveBtn.querySelector("span").textContent = "Save";
        toast("Removed from your library");
      } else {
        await store.upsertLibrary(workId, {
          ...meta,
          status: "reading",
          note: "",
          progressRatio: docRatio(),
        });
        saveBtn.classList.add("is-on");
        saveBtn.querySelector("span").textContent = "Saved";
        toast("Saved to your library", "Add a note", openLibrary);
      }
    });

    epubBtn.addEventListener("click", async () => {
      if (!(await license.isPro())) return upsell("EPUB export");
      try {
        const name = epub.download(meta);
        toast(`Exported “${name}”`);
      } catch (e) {
        toast("Couldn't build the EPUB — please report this work URL");
        console.error("[Ribbon] epub export failed", e);
      }
    });

    // Settings is opened via the floating Ribbon launcher (launcher.js), which
    // is consistent across every page — no separate gear in the toolbar.
    wrap.append(time, saveBtn, epubBtn);
    document.body.appendChild(wrap);
  }

  function openLibrary() {
    chrome.runtime.sendMessage({ type: "openLibrary" });
  }

  /* ---- shared toast / upsell ----------------------------------------- */

  let toastEl = null;
  function toast(message, actionLabel, onAction) {
    if (toastEl) toastEl.remove();
    toastEl = el("div", "ribbon-ui ribbon-toast");
    toastEl.append(el("span", "ribbon-toast-msg", message));
    if (actionLabel) {
      const b = el("button", "ribbon-toast-action", actionLabel);
      b.addEventListener("click", () => {
        onAction && onAction();
        toastEl.remove();
      });
      toastEl.appendChild(b);
    }
    const close = el("button", "ribbon-toast-close", "×");
    close.addEventListener("click", () => toastEl.remove());
    toastEl.appendChild(close);
    document.body.appendChild(toastEl);
    requestAnimationFrame(() => toastEl.classList.add("is-in"));
    setTimeout(() => toastEl && toastEl.remove(), 11000);
  }

  function upsell(feature) {
    // A content script can't open the popup, so just point the way clearly
    // rather than offer a button that can't do the thing.
    toast(`${feature} is a Ribbon Pro feature — click the Ribbon icon in your browser toolbar to unlock.`);
  }

  /* ---- masking & NSFW filter ----------------------------------------- */
  /* Two masks share one engine, applied across the summary, notes AND prose
     (everything AO3 renders as .userstuff):
       • Custom "mask words" (Pro)  — your list, shown as ***, click to reveal.
       • NSFW filter (free toggle)  — a built-in slur/SA/trigger list, redacted
                                      to a solid bar, NOT revealable.
     Both preserve text length (so highlight offsets stay valid) and are fully
     reversible, so toggles/edits take effect live. */

  // Built-in NSFW/trigger list. Defensive content-warning use; edit freely.
  const NSFW_TERMS = [
    // SA / abuse triggers
    "rape", "raped", "raping", "rapes", "rapist", "noncon", "non-con", "dubcon",
    "molest", "molested", "molesting", "molestation", "incest", "csa",
    // slurs (matched whole-word, case-insensitive)
    "nigger", "nigga", "faggot", "fag", "retard", "retarded", "tranny",
    "kike", "chink", "spic", "dyke", "gook", "wetback", "coon",
  ];

  function maskRoots() {
    // Summary, notes, end notes and chapter text all carry the .userstuff class.
    return Array.from(document.querySelectorAll("#main .userstuff"));
  }

  function clearMasks() {
    document.querySelectorAll("span.ribbon-mask, span.ribbon-redact").forEach((span) => {
      const real = span.dataset.real != null ? span.dataset.real : span.textContent;
      span.parentNode.replaceChild(document.createTextNode(real), span);
    });
  }

  function buildRegexes(terms) {
    const cleaned = (terms || []).map((w) => w.trim()).filter(Boolean);
    if (!cleaned.length) return null;
    const escaped = cleaned.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return {
      // NB: don't name this "test" — `re.test(str)` would then call the RegExp
      // object itself (not a function) and throw, silently killing masking.
      scan: new RegExp(`\\b(?:${escaped.join("|")})\\b`, "i"),
      split: new RegExp(`\\b(?:${escaped.join("|")})\\b`, "gi"),
    };
  }

  function maskTextNode(node, splitRe, opts) {
    const text = node.nodeValue;
    splitRe.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    let m;
    while ((m = splitRe.exec(text))) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      const span = document.createElement("span");
      span.className = opts.className;
      span.dataset.real = m[0];
      span.textContent = m[0].replace(/\S/g, opts.char); // length-preserving
      if (opts.reveal) span.title = "Hidden by Ribbon — click to reveal";
      frag.appendChild(span);
      last = splitRe.lastIndex;
      if (m[0].length === 0) splitRe.lastIndex++; // guard against zero-width loops
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }

  function applyMask(roots, re, opts) {
    if (!re) return;
    roots.forEach((root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          if (!node.nodeValue || !re.scan.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
          if (node.parentElement && node.parentElement.closest(".ribbon-mask, .ribbon-redact, .ribbon-ui"))
            return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      const targets = [];
      let n;
      while ((n = walker.nextNode())) targets.push(n);
      targets.forEach((node) => maskTextNode(node, re.split, opts));
    });
  }

  async function refreshMasks() {
    clearMasks(); // fully reversible, so edits/toggles take effect live
    const roots = maskRoots();
    if (!roots.length) return;
    const s = await store.getSettings();

    if (s.nsfwFilter) {
      // Revealable on click so false positives (Maine Coon, "a chink in the
      // armor", Van Dyke…) can be checked. Passive reading never reveals.
      applyMask(roots, buildRegexes(NSFW_TERMS), { className: "ribbon-redact", char: "█", reveal: true });
    }
    if (await license.isPro()) {
      const block = await store.getBlock();
      applyMask(roots, buildRegexes(block.words), { className: "ribbon-mask", char: "*", reveal: true });
    }
  }

  // Reveal a masked/redacted word on a deliberate click (passive reading won't).
  document.addEventListener("click", (e) => {
    const span = e.target.closest && e.target.closest("span.ribbon-mask, span.ribbon-redact");
    if (span && span.dataset.real != null) {
      span.textContent = span.dataset.real;
      span.classList.add("is-revealed");
    }
  });

  /* ---- highlighter (Pro) --------------------------------------------- */
  /* Select prose, hit Highlight, and the passage is marked and saved. On your
     next visit the highlights are re-applied and "resume" jumps straight to
     your most recent one — a manual bookmark that's exactly where you were. */

  let currentHighlights = [];

  // Absolute character offset of (container, offset) within root's text.
  function absOffset(root, container, offset) {
    const r = document.createRange();
    r.selectNodeContents(root);
    try {
      r.setEnd(container, offset);
    } catch (e) {
      return 0;
    }
    return r.toString().length;
  }

  // Wrap the text in [start, end) with a highlight span, splitting across nodes.
  function wrapRange(root, start, end, hid) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        return n.parentElement && n.parentElement.closest(".ribbon-ui")
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    });
    const nodes = [];
    let n;
    while ((n = walker.nextNode())) nodes.push(n);

    let pos = 0;
    for (const node of nodes) {
      const len = node.nodeValue.length;
      const ns = pos;
      const ne = pos + len;
      pos = ne;
      const s = Math.max(start, ns);
      const e = Math.min(end, ne);
      if (s >= e) continue;
      let mid = node.splitText(s - ns);
      mid.splitText(e - s);
      const span = document.createElement("span");
      span.className = "ribbon-hl";
      span.dataset.hid = hid;
      mid.parentNode.replaceChild(span, mid);
      span.appendChild(mid);
    }
  }

  function unwrap(span) {
    const parent = span.parentNode;
    while (span.firstChild) parent.insertBefore(span.firstChild, span);
    parent.removeChild(span);
    parent.normalize();
  }
  function removeAllHighlightSpans() {
    document.querySelectorAll("span.ribbon-hl").forEach(unwrap);
  }

  function applyHighlights(list) {
    const root = ao3.readerRoot();
    if (!root) return;
    const full = root.textContent;
    list.forEach((h) => {
      let { start, end } = h;
      if (full.slice(start, end) !== h.text) {
        // The fic text shifted (edited chapter) — try to re-anchor by content.
        const idx = full.indexOf(h.text);
        if (idx < 0) return;
        start = idx;
        end = idx + h.text.length;
      }
      wrapRange(root, start, end, h.hid);
    });
  }

  async function refreshHighlights() {
    removeAllHighlightSpans();
    currentHighlights = [];
    if (!(await license.isPro())) return;
    const all = await store.getHighlights();
    currentHighlights = ((all[workId] && all[workId][chapterId]) || []).slice();
    applyHighlights(currentHighlights);
  }

  function latestHighlightEl() {
    if (!currentHighlights.length) return null;
    const newest = currentHighlights.reduce((a, b) => (b.at > a.at ? b : a));
    return document.querySelector(`span.ribbon-hl[data-hid="${newest.hid}"]`);
  }

  async function createHighlightFromSelection() {
    if (!(await license.isPro())) {
      clearSelBtn();
      return upsell("Highlighting");
    }
    const sel = window.getSelection();
    const root = ao3.readerRoot();
    if (!sel || sel.isCollapsed || !sel.rangeCount || !root) return;
    const range = sel.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return;

    const start = absOffset(root, range.startContainer, range.startOffset);
    const end = absOffset(root, range.endContainer, range.endOffset);
    if (end <= start) return;
    const text = root.textContent.slice(start, end);

    const h = { hid: "h" + Date.now().toString(36) + Math.floor(Math.random() * 1e4), start, end, text, at: Date.now() };
    currentHighlights.push(h);
    await store.setChapterHighlights(workId, chapterId, currentHighlights);
    sel.removeAllRanges();
    clearSelBtn();
    applyHighlights([h]);
    toast("Highlighted — we'll bring you right back here next time");
  }

  function removeHighlight(hid) {
    currentHighlights = currentHighlights.filter((h) => h.hid !== hid);
    store.setChapterHighlights(workId, chapterId, currentHighlights);
    document.querySelectorAll(`span.ribbon-hl[data-hid="${hid}"]`).forEach(unwrap);
  }

  /* selection "Highlight" button + per-highlight remove popover */
  let selBtn = null;
  function clearSelBtn() {
    if (selBtn) selBtn.style.display = "none";
  }
  function positionSelBtn() {
    const sel = window.getSelection();
    const root = ao3.readerRoot();
    if (!sel || sel.isCollapsed || !sel.rangeCount || !root) return clearSelBtn();
    const range = sel.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return clearSelBtn();
    const rect = range.getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) return clearSelBtn();
    if (!selBtn) {
      selBtn = el("button", "ribbon-ui ribbon-hl-btn", `${ICONS.hl}<span>Highlight</span>`);
      selBtn.addEventListener("mousedown", (e) => e.preventDefault()); // don't drop the selection
      selBtn.addEventListener("click", createHighlightFromSelection);
      document.body.appendChild(selBtn);
    }
    selBtn.style.display = "inline-flex";
    selBtn.style.top = `${window.scrollY + rect.top - selBtn.offsetHeight - 8}px`;
    selBtn.style.left = `${Math.max(6, window.scrollX + rect.left + rect.width / 2 - selBtn.offsetWidth / 2)}px`;
  }

  let hlMenu = null;
  function showHlMenu(span) {
    if (!hlMenu) {
      hlMenu = el("div", "ribbon-ui ribbon-hl-menu");
      document.body.appendChild(hlMenu);
    }
    hlMenu.innerHTML = "";
    const rm = el("button", "ribbon-hl-menu-btn", "Remove highlight");
    rm.addEventListener("click", (e) => {
      e.stopPropagation();
      removeHighlight(span.dataset.hid);
      hlMenu.style.display = "none";
    });
    hlMenu.appendChild(rm);
    const rect = span.getBoundingClientRect();
    hlMenu.style.display = "block";
    hlMenu.style.top = `${window.scrollY + rect.bottom + 6}px`;
    hlMenu.style.left = `${window.scrollX + rect.left}px`;
  }

  function enableSelectionHighlighting() {
    document.addEventListener("mouseup", (e) => {
      if (selBtn && selBtn.contains(e.target)) return;
      setTimeout(positionSelBtn, 0);
    });
    document.addEventListener("selectionchange", () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) clearSelBtn();
    });
    document.addEventListener("click", (e) => {
      const span = e.target.closest && e.target.closest("span.ribbon-hl");
      if (span) return showHlMenu(span);
      if (hlMenu && hlMenu.style.display === "block" && !hlMenu.contains(e.target)) hlMenu.style.display = "none";
    });
  }

  /* ---- wiring --------------------------------------------------------- */

  async function init() {
    const s = await store.getSettings();

    // Option 2 only: if the whole extension is paywalled and the trial has
    // lapsed, do nothing but offer the upgrade. (No-op when GATE_EVERYTHING.)
    if (license.GATE_EVERYTHING && !(await license.isPro())) {
      setTimeout(
        () => toast("Your Ribbon trial has ended", "Get Pro — $4.99", () => license.openPaymentPage()),
        800
      );
      return;
    }

    applyTheme(s);

    if (s.showProgressBar) {
      const track = el("div", "ribbon-ui ribbon-progress");
      bar = el("div", "ribbon-progress-fill");
      track.appendChild(bar);
      document.body.appendChild(track);
    }

    updateBar();
    await refreshHighlights(); // re-apply saved highlights before offering resume
    // Read the saved spot and offer to resume BEFORE we start saving.
    await maybeOfferResume();
    window.addEventListener("scroll", persist, { passive: true });
    buildToolbar();
    refreshMasks();
    enableSelectionHighlighting();

    // If they buy/start a trial in another tab, unlock this page immediately.
    license.onPaid(() => {
      buildToolbar();
      refreshMasks();
      refreshHighlights();
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.settings) {
      applyTheme(Object.assign({}, store.DEFAULT_SETTINGS, changes.settings.newValue));
      refreshMasks(); // NSFW toggle lives in settings
    }
    if (changes.license) {
      buildToolbar(); // unlock Save/EPUB the moment Pro becomes active
      refreshMasks();
      refreshHighlights();
    }
    if (changes.block) refreshMasks(); // live word-mask edits
    if (changes.highlights) refreshHighlights();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
