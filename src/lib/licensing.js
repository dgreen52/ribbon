/*
 * licensing.js — the Pro gate, backed entirely by ExtensionPay.
 *
 * Pro = the account is paid OR is within the free trial. Status is tracked
 * per-account on ExtensionPay's server (so seats, refunds, revocation and
 * trial expiry are real), and there is intentionally NO client-side license
 * key — a checksum key shipped in readable JS would just be a free-Pro
 * backdoor.
 */
var AO3RC = window.AO3RC || (window.AO3RC = {});

AO3RC.license = (function () {
  "use strict";

  const EXTPAY_ID = "ribbon-ao3";
  const TRIAL_DAYS = 30; // 1-month Pro trial
  // Pricing model switch:
  //   false (Option 1) = free tier forever; Pro features gated; trial unlocks Pro.
  //   true  (Option 2) = whole extension gated; after the trial, everything needs $4.99.
  const GATE_EVERYTHING = false;

  let _extpay = null;
  function extpay() {
    if (_extpay) return _extpay;
    if (typeof ExtPay === "undefined") return null;
    try {
      _extpay = ExtPay(EXTPAY_ID);
    } catch (e) {
      _extpay = null;
    }
    return _extpay;
  }
  const extpayAvailable = () => extpay() !== null;

  function trialMsLeft(user) {
    if (!user || !user.trialStartedAt) return 0;
    const elapsed = Date.now() - new Date(user.trialStartedAt).getTime();
    return Math.max(0, TRIAL_DAYS * 86400000 - elapsed);
  }

  /** Live status used by the popup: paid / on-trial / days left. */
  async function status() {
    const ep = extpay();
    if (!ep) return { paid: false, onTrial: false, trialDaysLeft: 0, trialStarted: false, pro: false };
    let user = null;
    try {
      user = await ep.getUser();
    } catch (e) {
      /* offline / not reachable — treat as not-pro */
    }
    const paid = !!(user && user.paid);
    const msLeft = trialMsLeft(user);
    const onTrial = !paid && msLeft > 0;
    return {
      paid,
      onTrial,
      trialDaysLeft: Math.ceil(msLeft / 86400000),
      trialStarted: !!(user && user.trialStartedAt),
      pro: paid || onTrial,
    };
  }

  /** The single gate the whole app asks. */
  async function isPro() {
    return (await status()).pro;
  }

  function openPaymentPage() {
    const ep = extpay();
    if (ep) {
      ep.openPaymentPage();
      return true;
    }
    return false;
  }
  function openTrialPage() {
    const ep = extpay();
    if (ep) {
      ep.openTrialPage("1 month");
      return true;
    }
    return false;
  }
  function onPaid(cb) {
    const ep = extpay();
    if (ep && ep.onPaid && ep.onPaid.addListener) ep.onPaid.addListener(cb);
  }

  return { isPro, status, openPaymentPage, openTrialPage, onPaid, extpayAvailable, GATE_EVERYTHING, TRIAL_DAYS };
})();
