/*
 * ao3.js — read-only helpers for understanding an Archive of Our Own page.
 *
 * Everything here is pure DOM parsing. No network, no writes. If AO3 changes
 * their markup, this is the one file to repair — selectors are deliberately
 * grouped with fallbacks so a single class rename doesn't take the lot down.
 */
var AO3RC = window.AO3RC || (window.AO3RC = {});

AO3RC.ao3 = (function () {
  "use strict";

  const text = (el) => (el ? el.textContent.trim() : "");
  const num = (s) => {
    const m = String(s).replace(/,/g, "").match(/\d+/);
    return m ? parseInt(m[0], 10) : 0;
  };

  /** What kind of page are we on? Drives which features switch on. */
  function pageKind() {
    const p = location.pathname;
    if (/^\/works\/\d+/.test(p)) return "work";
    // Listings: search, tag pages, bookmarks, collections, user works, etc.
    if (
      /\/works(\/?$|\?)/.test(p + location.search) ||
      document.querySelector("li.work.blurb, li.bookmark.blurb")
    ) {
      return "listing";
    }
    return "other";
  }

  /** Stable identity for the work currently open. */
  function workId() {
    const m = location.pathname.match(/\/works\/(\d+)/);
    return m ? m[1] : null;
  }

  function chapterId() {
    const m = location.pathname.match(/\/chapters\/(\d+)/);
    if (m) return m[1];
    const sel = document.querySelector("#selected_id");
    return sel && sel.value ? sel.value : "full";
  }

  /** Metadata for the open work, used by the toolbar, library and EPUB export. */
  function workMeta() {
    const id = workId();
    if (!id) return null;

    const titleEl = document.querySelector("h2.title.heading");
    const authors = Array.from(
      document.querySelectorAll("h3.byline a[rel='author'], a[rel='author']")
    ).map(text);

    const fandoms = Array.from(
      document.querySelectorAll("dd.fandom.tags a.tag, dd.fandom.tags a")
    ).map(text);

    const stats = document.querySelector("dl.stats");
    const words = num(text(stats && stats.querySelector("dd.words")));
    const chaptersText = text(stats && stats.querySelector("dd.chapters"));

    const ratingTag = text(document.querySelector("dd.rating.tags a, dd.rating.tags"));

    return {
      id,
      url: `https://archiveofourown.org/works/${id}`,
      title: text(titleEl) || "Untitled work",
      authors: authors.length ? [...new Set(authors)] : ["Anonymous"],
      fandoms: [...new Set(fandoms)],
      rating: ratingTag,
      words,
      chapters: chaptersText, // e.g. "3/12"
    };
  }

  /** The element that actually holds the prose. */
  function readerRoot() {
    return (
      document.querySelector("#chapters") ||
      document.querySelector("#workskin .userstuff") ||
      document.querySelector("#workskin")
    );
  }

  /**
   * Pull the readable tags off a listing blurb (li.blurb) for blocklist
   * matching. Returns a flat, lowercased list spanning every category so the
   * caller can match against whatever the user blocked.
   */
  function blurbSignals(li) {
    const out = { tags: [], fandoms: [], authors: [], title: "" };
    out.title = text(li.querySelector(".header .heading a:not([rel])")).toLowerCase();

    li.querySelectorAll("ul.tags li .tag, ul.tags li a.tag").forEach((t) =>
      out.tags.push(text(t).toLowerCase())
    );
    li.querySelectorAll(".fandoms.heading a.tag, .fandoms a").forEach((f) =>
      out.fandoms.push(text(f).toLowerCase())
    );
    li.querySelectorAll("a[rel='author']").forEach((a) =>
      out.authors.push(text(a).toLowerCase())
    );

    out.all = [...out.tags, ...out.fandoms, ...out.authors];
    return out;
  }

  return {
    text,
    num,
    pageKind,
    workId,
    chapterId,
    workMeta,
    readerRoot,
    blurbSignals,
  };
})();
