/* popup.js — settings, mute filters, library link and the Pro gate. */
(function () {
  "use strict";
  const { store, license } = AO3RC;

  // Fallback only — used if the ExtPay SDK isn't loaded for some reason.
  // Normally license.openPaymentPage()/openTrialPage() handle this.
  const BUY_URL = "https://extensionpay.com/extension/ribbon-ao3";

  const $ = (id) => document.getElementById(id);
  const debounce = (fn, ms) => {
    let t;
    return (...a) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...a), ms);
    };
  };

  /* ---- reading settings ---------------------------------------------- */

  async function initSettings() {
    const s = await store.getSettings();

    document.querySelectorAll(".swatch").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.theme === s.theme);
      b.addEventListener("click", async () => {
        document.querySelectorAll(".swatch").forEach((x) => x.classList.remove("is-active"));
        b.classList.add("is-active");
        await store.saveSettings({ theme: b.dataset.theme });
      });
    });

    $("fontFamily").value = s.fontFamily;
    $("fontFamily").addEventListener("change", (e) =>
      store.saveSettings({ fontFamily: e.target.value })
    );

    bindRange("fontSize", s.fontSize, (v) => `${v}%`);
    bindRange("lineHeight", s.lineHeight, (v) => `${v}%`);
    bindRange("measure", s.measure, (v) => (v === 0 ? "off" : `${v}rem`));

    bindToggle("enableReaderStyling", s.enableReaderStyling);
    bindToggle("showProgressBar", s.showProgressBar);
    bindToggle("autoResume", s.autoResume);
    bindToggle("nsfwFilter", s.nsfwFilter);
  }

  function bindRange(id, value, fmt) {
    const input = $(id);
    const out = $(id + "Val");
    input.value = value;
    out.textContent = fmt(value);
    const save = debounce((v) => store.saveSettings({ [id]: v }), 220);
    input.addEventListener("input", () => {
      const v = parseInt(input.value, 10);
      out.textContent = fmt(v);
      save(v);
    });
  }

  function bindToggle(id, value) {
    const input = $(id);
    input.checked = value;
    input.addEventListener("change", () => store.saveSettings({ [id]: input.checked }));
  }

  /* ---- mute filters (chips) ------------------------------------------ */

  async function initFilters(isPro) {
    const card = $("filtersCard");
    card.classList.toggle("locked", !isPro);
    $("filtersVeil").hidden = isPro;

    const block = await store.getBlock();
    document.querySelectorAll(".chips").forEach((box) => {
      const list = box.dataset.list;
      const input = box.querySelector("input");
      box.querySelectorAll(".chip").forEach((c) => c.remove()); // avoid dupes on re-init
      (block[list] || []).forEach((term) => addChip(box, list, term));

      input.addEventListener("keydown", async (e) => {
        if (e.key === "Enter" || e.key === ",") {
          e.preventDefault();
          const term = input.value.trim().replace(/,$/, "");
          if (!term) return;
          input.value = "";
          const b = await store.getBlock();
          if (!b[list].includes(term)) {
            b[list].push(term);
            await store.saveBlock(b);
            addChip(box, list, term);
          }
        } else if (e.key === "Backspace" && !input.value) {
          const chips = box.querySelectorAll(".chip");
          if (chips.length) chips[chips.length - 1].querySelector("button").click();
        }
      });
    });
  }

  function addChip(box, list, term) {
    const input = box.querySelector("input");
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.append(document.createTextNode(term));
    const x = document.createElement("button");
    x.textContent = "×";
    x.title = "Remove";
    x.addEventListener("click", async () => {
      const b = await store.getBlock();
      b[list] = b[list].filter((t) => t !== term);
      await store.saveBlock(b);
      chip.remove();
    });
    chip.appendChild(x);
    box.insertBefore(chip, input);
  }

  /* ---- Pro gate ------------------------------------------------------ */

  async function initPro() {
    renderPro(await license.status());

    $("trialBtn").addEventListener("click", () => {
      if (!license.openTrialPage()) chrome.tabs.create({ url: BUY_URL });
    });
    $("buyBtn").addEventListener("click", () => {
      if (!license.openPaymentPage()) chrome.tabs.create({ url: BUY_URL });
    });
    $("manageBtn").addEventListener("click", () => {
      // Opens ExtensionPay to manage the subscription / view receipt / upgrade.
      if (!license.openPaymentPage()) chrome.tabs.create({ url: BUY_URL });
    });

    // Unlock live if they pay/start a trial in another tab while this is open.
    license.onPaid(async () => {
      renderPro(await license.status());
      initFilters(true);
    });

    return (await license.status()).pro;
  }

  function renderPro(st) {
    $("proBadge").hidden = !st.pro;
    const unlocked = st.paid || st.onTrial;
    $("proLocked").hidden = unlocked;
    $("proUnlocked").hidden = !unlocked;

    if (unlocked) {
      if (st.paid) {
        $("proHeading").innerHTML = 'Pro is active <span class="check">✓</span>';
        $("proSub").textContent = "Thank you for supporting Ribbon.";
        $("manageBtn").textContent = "Manage / receipt";
      } else {
        $("proHeading").textContent = "Pro trial active";
        const d = st.trialDaysLeft;
        $("proSub").textContent = `${d} day${d === 1 ? "" : "s"} left — upgrade any time to keep Pro for $4.99.`;
        $("manageBtn").textContent = "Get Pro — $4.99";
      }
    } else {
      // Locked: hide the trial button once the trial's been used up.
      $("trialBtn").hidden = st.trialStarted;
      $("trialNote").hidden = !st.trialStarted;
      if (st.trialStarted) $("trialNote").textContent = "Your free trial has ended — unlock Pro for $4.99.";
    }
  }

  /* ---- boot ---------------------------------------------------------- */

  async function applyPopupTheme(s) {
    document.documentElement.dataset.ribbonTheme = s.enableReaderStyling ? s.theme : "paper";
  }

  async function main() {
    await applyPopupTheme(await store.getSettings());
    // Re-theme live as the user changes theme/styling within this popup.
    chrome.storage.onChanged.addListener((c, area) => {
      if (area === "local" && c.settings) {
        applyPopupTheme(Object.assign({}, store.DEFAULT_SETTINGS, c.settings.newValue));
      }
    });
    await initSettings();
    const isPro = await initPro();
    await initFilters(isPro);

    $("openLibrary").addEventListener("click", () =>
      chrome.tabs.create({ url: chrome.runtime.getURL("src/library/library.html") })
    );
  }

  main();
})();
