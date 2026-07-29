/*
 * launcher.js — the floating Ribbon button. It's the single, consistent way to
 * open the Ribbon popup (settings + library link) on every AO3 page, fics
 * included. On work pages it sits just right of the reading toolbar (see
 * reader.css), so the two don't overlap.
 */
(function () {
  "use strict";

  function mount() {
    if (document.querySelector(".ribbon-launcher")) return;
    const btn = document.createElement("button");
    btn.className = "ribbon-ui ribbon-launcher";
    btn.title = "Open Ribbon";
    btn.setAttribute("aria-label", "Open Ribbon");
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 2h10v20l-5-4-5 4z" fill="#fff"/><path d="M7 2h10v3H7z" fill="rgba(255,255,255,0.55)"/></svg>';
    btn.addEventListener("click", () => chrome.runtime.sendMessage({ type: "openSettings" }));
    document.body.appendChild(btn);
  }

  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);
})();
