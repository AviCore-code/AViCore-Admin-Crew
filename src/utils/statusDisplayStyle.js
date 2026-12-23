// How limit figures are drawn: horizontal bars (the original) or round
// gauges. Used by components/StatusDisplay.jsx, so it applies to DT / FT /
// 168 h cycle and the currency figures (T/O, L/D, I.APP, IFR, FT 90D) on My
// Status (Crew) and in the All Status breakdown (Admin).
//
// Who decides (Capt. Weera, 23 Dec 2026):
//  - Admin picks the COMPANY style (Settings → Admin Setting → Status
//    Display). It is saved as the app setting "status_display_style", so
//    every Crew web / Android / PC install follows it.
//  - Crew may still pick their own in Settings → Display → Status Style;
//    "Admin default" (the default) means follow the company style. An own
//    choice is kept per browser/device.
// The company value is cached in localStorage so the right style shows
// offline and on first paint, then refreshed from the server.
import { useSyncExternalStore } from "react";
import { getSetting, saveSetting } from "../services/desktopDatabase.js";

export const STATUS_STYLES = ["bar", "gauge"];
export const COMPANY_SETTING = "status_display_style";
// "_own" (not the 1.0.420 key "avicore_status_display"): picks made before
// the company default existed are dropped, so everyone starts on Admin's.
const OWN_KEY = "avicore_status_display_own";
const COMPANY_CACHE = "avicore_status_display_company";
const EVENT = "avicore-status-display";

const valid = (v) => STATUS_STYLES.includes(v);
function readLS(k) { try { return localStorage.getItem(k); } catch { return null; } }
function writeLS(k, v) {
  try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ }
}
function notify() { window.dispatchEvent(new Event(EVENT)); }

export function getOwnStatusStyle() { const v = readLS(OWN_KEY); return valid(v) ? v : null; }
export function getCompanyStatusStyle() { const v = readLS(COMPANY_CACHE); return valid(v) ? v : "bar"; }
export function getStatusDisplayStyle() { return getOwnStatusStyle() || getCompanyStatusStyle(); }

// Crew: "bar" / "gauge", or null to follow Admin's company style.
export function setOwnStatusStyle(style) {
  writeLS(OWN_KEY, valid(style) ? style : null);
  notify();
}

function cacheCompany(style) {
  if (!valid(style) || readLS(COMPANY_CACHE) === style) return;
  writeLS(COMPANY_CACHE, style);
  notify();
}

export async function refreshCompanyStatusStyle() {
  try { cacheCompany(await getSetting(COMPANY_SETTING)); } catch { /* offline: keep the cached one */ }
}

// Admin: set the company style (and show it on this machine at once).
export async function saveCompanyStatusStyle(style) {
  if (!valid(style)) return;
  await saveSetting(COMPANY_SETTING, style);
  cacheCompany(style);
}

let refreshed = false;
function subscribe(cb) {
  if (!refreshed) { refreshed = true; refreshCompanyStatusStyle(); }
  const onStorage = (e) => { if (!e || e.key === null || e.key === OWN_KEY || e.key === COMPANY_CACHE) cb(); };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", onStorage); };
}

// The style to draw with.
export function useStatusDisplayStyle() {
  return useSyncExternalStore(subscribe, getStatusDisplayStyle, () => "bar");
}

// For the Settings pages: own choice (null = follow Admin) and company style.
export function useStatusStyleChoice() {
  const key = useSyncExternalStore(subscribe, () => `${getOwnStatusStyle() || ""}|${getCompanyStatusStyle()}`, () => "|bar");
  const [own, company] = key.split("|");
  return { own: own || null, company };
}

// Test hook: let the next subscriber fetch the company style again.
export function _resetStatusStyleFetch() { refreshed = false; }

// Gauge geometry: a 240° dial, open at the bottom. Returns the SVG path of
// the arc and the point for a tick at `frac` (0..1) along it.
export const GAUGE = { cx: 60, cy: 60, r: 46, start: 150, sweep: 240 };
function polar(deg, r = GAUGE.r) {
  const a = (deg * Math.PI) / 180;
  return [GAUGE.cx + r * Math.cos(a), GAUGE.cy + r * Math.sin(a)];
}
export function gaugeArcPath() {
  const [x1, y1] = polar(GAUGE.start);
  const [x2, y2] = polar(GAUGE.start + GAUGE.sweep);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${GAUGE.r} ${GAUGE.r} 0 1 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}
export function gaugeTick(frac) {
  const deg = GAUGE.start + GAUGE.sweep * Math.max(0, Math.min(1, frac));
  return { inner: polar(deg, GAUGE.r - 9), outer: polar(deg, GAUGE.r + 5) };
}
