/*
 * blocklist.js — hides works on any AO3 listing (search, tag pages,
 * bookmarks, an author's works) that match tropes, fandoms or authors the
 * reader has muted. Pro feature. Supports `*` wildcards, e.g. "major
 * character death", "omegaverse*", "Coffee Shop AU".
 *
 * Nothing is deleted — matched works collapse to a one-line "hidden because…"
 * row with a Show link. Edits apply live: adding a term hides matches
 * immediately, removing a term brings them back, no page reload needed.
 */
(function () {
  "use strict";
  const { ao3, store, license } = AO3RC;
  if (ao3.pageKind() !== "listing") return;

  function toMatcher(term) {
    const t = term.trim().toLowerCase();
    if (!t) return null;
    if (t.includes("*")) {
      const re = new RegExp(
        "^" + t.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"
      );
      return (v) => re.test(v);
    }
    return (v) => v === t;
  }

  function firstMatch(signals, block) {
    const check = (terms, pool, label) => {
      for (const term of terms || []) {
        const m = toMatcher(term);
        if (!m) continue;
        if (pool.some((v) => m(v))) return { label, term };
      }
      return null;
    };
    return (
      check(block.tags, signals.tags, "tag") ||
      check(block.fandoms, signals.fandoms, "fandom") ||
      check(block.authors, signals.authors, "author")
    );
  }

  function collapse(li, reason) {
    li.dataset.ribbonHidden = "1";
    li._ribbonKept = Array.from(li.children);
    li._ribbonKept.forEach((c) => (c.style.display = "none"));
    li.classList.add("ribbon-hidden");

    const row = document.createElement("div");
    row.className = "ribbon-hidden-row";
    const msg = document.createElement("span");
    msg.className = "ribbon-hidden-reason";
    msg.innerHTML = `Hidden — ${reason.label} <b></b>`;
    msg.querySelector("b").textContent = reason.term;
    const show = document.createElement("button");
    show.className = "ribbon-hidden-show";
    show.textContent = "Show anyway";
    show.addEventListener("click", () => restore(li, "shown"));
    row.append(msg, show);
    li.prepend(row);
    li._ribbonRow = row;
  }

  function updateReason(li, reason) {
    if (!li._ribbonRow) return;
    const b = li._ribbonRow.querySelector(".ribbon-hidden-reason b");
    const label = li._ribbonRow.querySelector(".ribbon-hidden-reason");
    if (b && label) {
      label.childNodes[0].nodeValue = `Hidden — ${reason.label} `;
      b.textContent = reason.term;
    }
  }

  function restore(li, state) {
    if (li._ribbonRow) li._ribbonRow.remove();
    if (li._ribbonKept) li._ribbonKept.forEach((c) => (c.style.display = ""));
    li.classList.remove("ribbon-hidden");
    li._ribbonRow = null;
    li._ribbonKept = null;
    li.dataset.ribbonHidden = state || ""; // "shown" = user override, "" = no longer matched
  }

  async function reevaluate() {
    const pro = await license.isPro();
    const block = pro ? await store.getBlock() : { tags: [], authors: [], fandoms: [] };

    document.querySelectorAll("li.work.blurb, li.bookmark.blurb").forEach((li) => {
      const state = li.dataset.ribbonHidden;
      if (state === "shown") return; // respect a manual "show anyway"
      const reason = pro ? firstMatch(ao3.blurbSignals(li), block) : null;

      if (reason && state !== "1") collapse(li, reason);
      else if (reason && state === "1") updateReason(li, reason);
      else if (!reason && state === "1") restore(li, "");
    });
  }

  // Live updates — no reload required.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.block || changes.license)) reevaluate();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", reevaluate);
  } else {
    reevaluate();
  }
})();
