// How limit figures are drawn (Capt. Weera, 23 Dec 2026): horizontal bars
// (the original) or round gauges. Chosen in Settings - Crew: Settings →
// Display; Admin: Settings → Admin Setting → Status Display - and kept per
// browser/device, like the other display choices: a dispatcher's wall screen
// and a pilot's phone can each show what reads best there.
//
// Used by components/StatusDisplay.jsx, so it applies to DT / FT / 168 h
// cycle and the currency figures (T/O, L/D, I.APP, IFR, FT 90D) on My Status
// (Crew) and in the All Status breakdown (Admin).
import { useSyncExternalStore } from "react";

export const STATUS_STYLES = ["bar", "gauge"];
const KEY = "avicore_status_display";
const EVENT = "avicore-status-display";

export function getStatusDisplayStyle() {
  try {
    const v = localStorage.getItem(KEY);
    return STATUS_STYLES.includes(v) ? v : "bar";
  } catch { return "bar"; }
}

export function setStatusDisplayStyle(style) {
  if (!STATUS_STYLES.includes(style)) return;
  try { localStorage.setItem(KEY, style); } catch { /* private mode: this page only */ }
  memory = style;
  window.dispatchEvent(new Event(EVENT));
}

let memory = null;
function snapshot() { return memory || getStatusDisplayStyle(); }
function subscribe(cb) {
  const onStorage = (e) => { if (!e || e.key === null || e.key === KEY) { memory = null; cb(); } };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", onStorage); };
}

export function useStatusDisplayStyle() {
  return useSyncExternalStore(subscribe, snapshot, () => "bar");
}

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
