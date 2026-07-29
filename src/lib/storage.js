/*
 * storage.js — thin promise wrapper over chrome.storage.local plus the
 * app's data shape. Shared by content scripts, popup and the library page.
 *
 * Layout under chrome.storage.local:
 *   settings   — reading theme + behaviour toggles
 *   block      — { tags, authors, fandoms, words } lists for the Pro mute/mask
 *   progress   — { [workId]: { chapterId, ratio, scrollY, at, title, url } }
 *   library    — { [workId]: { ...meta, note, status, savedAt, lastReadAt } }
 *   (Pro/trial status is managed by ExtensionPay, not stored here.)
 */
var AO3RC = window.AO3RC || (window.AO3RC = {});

AO3RC.store = (function () {
  "use strict";

  const DEFAULT_SETTINGS = {
    theme: "paper", // paper | sepia | dusk | midnight
    fontFamily: "default", // default | serif | sans | dyslexic
    fontSize: 100, // percent
    lineHeight: 165, // percent
    measure: 38, // line length in rem; 0 = leave AO3 alone
    showProgressBar: true,
    autoResume: true,
    enableReaderStyling: true,
    nsfwFilter: false, // built-in slur/SA/trigger redaction (free)
  };

  function get(keys) {
    return new Promise((resolve) => chrome.storage.local.get(keys, resolve));
  }
  function set(obj) {
    return new Promise((resolve) => chrome.storage.local.set(obj, resolve));
  }

  async function getSettings() {
    const { settings } = await get("settings");
    return Object.assign({}, DEFAULT_SETTINGS, settings || {});
  }
  async function saveSettings(patch) {
    const current = await getSettings();
    const next = Object.assign({}, current, patch);
    await set({ settings: next });
    return next;
  }

  async function getBlock() {
    const { block } = await get("block");
    return Object.assign({ tags: [], authors: [], fandoms: [], words: [] }, block || {});
  }
  async function saveBlock(block) {
    await set({ block });
    return block;
  }

  async function getProgress() {
    const { progress } = await get("progress");
    return progress || {};
  }
  // Progress is tracked per chapter:
  //   progress[workId] = { title, url, lastChapterId, at, chapters: { [chapterId]: { ratio, scrollY, at } } }
  async function setProgress(workId, chapterId, entry) {
    const progress = await getProgress();
    const work = progress[workId] || {};
    work.chapters = work.chapters || {};
    work.chapters[chapterId] = Object.assign({}, work.chapters[chapterId], entry, { at: Date.now() });
    work.lastChapterId = chapterId;
    if (entry.title) work.title = entry.title;
    if (entry.url) work.url = entry.url;
    work.at = Date.now();
    progress[workId] = work;
    await set({ progress });
    return work;
  }

  // Highlights are stored per work/chapter as character ranges into the
  // chapter's text:  highlights[workId][chapterId] = [ { hid, start, end, text, at } ]
  async function getHighlights() {
    const { highlights } = await get("highlights");
    return highlights || {};
  }
  async function setChapterHighlights(workId, chapterId, list) {
    const highlights = await getHighlights();
    highlights[workId] = highlights[workId] || {};
    if (list && list.length) {
      highlights[workId][chapterId] = list;
    } else {
      delete highlights[workId][chapterId];
      if (!Object.keys(highlights[workId]).length) delete highlights[workId];
    }
    await set({ highlights });
    return list;
  }

  async function getLibrary() {
    const { library } = await get("library");
    return library || {};
  }
  async function upsertLibrary(workId, entry) {
    const library = await getLibrary();
    const existing = library[workId] || {};
    library[workId] = Object.assign(
      { savedAt: Date.now() },
      existing,
      entry,
      { lastReadAt: Date.now() }
    );
    await set({ library });
    return library[workId];
  }
  async function removeLibrary(workId) {
    const library = await getLibrary();
    delete library[workId];
    await set({ library });
  }

  return {
    DEFAULT_SETTINGS,
    get,
    set,
    getSettings,
    saveSettings,
    getBlock,
    saveBlock,
    getProgress,
    setProgress,
    getHighlights,
    setChapterHighlights,
    getLibrary,
    upsertLibrary,
    removeLibrary,
  };
})();
