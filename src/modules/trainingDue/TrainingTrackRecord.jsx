import { useMemo, useState } from "react";
import { TRAINING_ITEMS, isItemMonitoredFor, isAlertsOff } from "../../utils/trainingDue.js";

// Track Record - every pilot x every training item on one sheet, the way the
// company's "Training Track (V.3)" workbook shows it (Capt. Weera, 23 Nov
// 2026): a due date in each cell, yellow inside the caution window, red once
// expired, and the Caution row (days before due) underneath. Captains first,
// then Co-pilots, like the workbook's lists.
// Same figures as the Summary view - rows come in already computed
// (computeTrainingRow), so a pilot can never be one colour here and another
// there.

const SHORT = {
  passport: "Passport", thaiLicense: "License", medical: "Medical", lpc: "LPC", opc2: "OPC2",
  lineCheck: "Line Check", flightTraining: "Flight Trg", night: "Night (90D)", crm: "CRM", huet: "HUET",
  firstAids: "First Aids", fireFighting: "Fire Fight", ese: "ESE", ground: "Ground", dgs: "DGs",
  cac: "CAC", icaoEnglish: "ICAO Eng", sms: "SMS", avsec: "AVSEC", caAircraft: "CA (A/C)",
  caSim: "CA (Sim)", dcpCert: "DCP Cert", pbn: "PBN", egpwsTcas: "EGPWS TCAS",
  recencyFI: "Rec. FI", recencySI: "Rec. SI", recencyCAAircraft: "Rec. CA A/C", recencyCASim: "Rec. CA Sim",
  dcpReport: "DCP Report"
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "26-Oct-31", as in the workbook.
export const trackDate = (d) => (d instanceof Date && !isNaN(d) ? `${d.getDate()}-${MONTHS[d.getMonth()]}-${String(d.getFullYear()).slice(2)}` : "");

const RANK_GROUP = { Captain: 0, SFO: 1, FO: 1 };
export const TRACK_GROUPS = ["Captain", "Co-pilot", "Position not set"];
export const trackGroup = (position) => RANK_GROUP[position] ?? 2;

// The cell for one item: { text, status, title }.
export function trackCell(item, result, monitored, alertsOff = false) {
  // Pilot switched off: dates still shown, in grey - nothing warns.
  if (alertsOff) {
    const text = !result || result.status === "unknown" ? "" : result.lifetime ? "For life" : trackDate(result.dueDate);
    return { text, status: "muted", title: "No alerts for this pilot" };
  }
  if (!monitored) return { text: "n/a", status: "off", title: "Not monitored for this pilot" };
  if (!result || result.status === "unknown") return { text: "", status: "unknown", title: "No data" };
  if (result.lifetime) return { text: "For life", status: result.status, title: "For life" };
  const days = result.daysRemaining;
  const title = days == null ? "" : days < 0 ? `Expired ${Math.abs(days)} day(s) ago` : `${days} day(s) left`;
  // Past its date = red on this sheet, like the workbook - Night Currency
  // included (Capt. Weera, 23 Nov 2026). Night's alert level elsewhere stays
  // yellow (maxSeverity "warn": it only stops night flying).
  const status = days != null && days < 0 ? "exc" : result.status;
  return { text: trackDate(result.dueDate), status, title };
}

// Sort value of one cell: days left (expired first when ascending); "For
// life" after every date; no data / not monitored always last.
export function trackSortValue(result, monitored) {
  if (!monitored || !result || result.status === "unknown") return null;
  if (result.lifetime) return Number.POSITIVE_INFINITY;
  return result.daysRemaining ?? null;
}

export function sortTrackRows(rows, key, dir, disabledItems) {
  const val = (r) => (key === "ft90d"
    ? (r.ft90 ?? null)
    : trackSortValue(r.computed.perItem[key], isItemMonitoredFor(r.record, key, disabledItems)));
  return rows.slice().sort((a, b) => {
    const va = val(a), vb = val(b);
    if (va == null && vb == null) return String(a.code).localeCompare(String(b.code));
    if (va == null) return 1;
    if (vb == null) return -1;
    if (va === vb) return String(a.code).localeCompare(String(b.code));
    return dir === "desc" ? (vb > va ? 1 : -1) : (va > vb ? 1 : -1);
  });
}

// FT 90D cell: hours flown in 90 days against the customer's minimum
// (ftl_limits ft90dMin, 50h) - yellow when short, as on the status pages.
export function ftCell(hours, min) {
  if (hours == null) return { text: "", status: "unknown", title: "No duty records" };
  const h = Math.floor(hours), m = Math.round((hours - h) * 60);
  const text = `${h + (m === 60 ? 1 : 0)}:${String(m === 60 ? 0 : m).padStart(2, "0")}`;
  if (min == null) return { text, status: "ok", title: `${text} in 90 days` };
  return hours < min
    ? { text, status: "warn", title: `${text} in 90 days - ${(min - hours).toFixed(1)}h short of the ${min}h minimum` }
    : { text, status: "ok", title: `${text} in 90 days - meets the ${min}h minimum` };
}

export default function TrainingTrackRecord({ rows, thresholds, disabledItems, positions, onToggleAlerts, busyCode = "", ft90 = null, ft90Min = null }) {
  // Click a column heading to sort by it (soonest due first, again to
  // reverse); click "Pilot" for the usual Captain / Co-pilot order.
  const [sort, setSort] = useState(null);   // { key, dir: "asc" | "desc" }
  const clickSort = (key) => setSort((cur) => (cur?.key === key ? { key, dir: cur.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  // Columns: the items the fleet monitors and that at least one pilot has.
  const columns = useMemo(() => TRAINING_ITEMS.filter((item) =>
    rows.some((r) => (isAlertsOff(r.record) || isItemMonitoredFor(r.record, item.key, disabledItems)) && r.computed.perItem[item.key]?.status !== "unknown")
  ), [rows, disabledItems]);

  const groups = useMemo(() => {
    if (sort) return [{ label: "", rows: sortTrackRows(rows.map((r) => ({ ...r, ft90: ft90?.get(String(r.code || "").toUpperCase()) })), sort.key, sort.dir, disabledItems) }];
    const out = TRACK_GROUPS.map((label) => ({ label, rows: [] }));
    for (const r of rows) out[trackGroup(positions?.get(String(r.code || "").toUpperCase()))].rows.push(r);
    return out.filter((g) => g.rows.length);
  }, [rows, positions, sort, disabledItems, ft90]);

  if (!columns.length) return <div className="mystatus-empty">No training due dates recorded yet.</div>;

  return (
    <div className="trackrec-wrap">
      <table className="trackrec">
        <thead>
          <tr>
            <th className="trackrec-pilot trackrec-sortable" onClick={() => setSort(null)} title="Captain / Co-pilot order"
              aria-sort={sort ? "none" : undefined}>Pilot{!sort && <span className="trackrec-arrow"> ●</span>}</th>
            {ft90 && (
              <th className={`trackrec-sortable trackrec-ft${sort?.key === "ft90d" ? " sorted" : ""}`} title={`Flight time in the last 90 days - customer requirement at least ${ft90Min ?? 50}h - click to sort`}
                onClick={() => clickSort("ft90d")} aria-sort={sort?.key === "ft90d" ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                FT 90D (≥{ft90Min ?? 50}){sort?.key === "ft90d" && <span className="trackrec-arrow">{sort.dir === "asc" ? " ▲" : " ▼"}</span>}
              </th>
            )}
            {columns.map((item) => (
              <th key={item.key} className={`trackrec-sortable${sort?.key === item.key ? " sorted" : ""}`} title={`${item.label} - click to sort`}
                onClick={() => clickSort(item.key)} aria-sort={sort?.key === item.key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                {SHORT[item.key] || item.label}{sort?.key === item.key && <span className="trackrec-arrow">{sort.dir === "asc" ? " ▲" : " ▼"}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => [
            groups.length > 1 && g.label && (
              <tr key={`g-${g.label}`} className="trackrec-group"><td colSpan={columns.length + 1 + (ft90 ? 1 : 0)}>{g.label} ({g.rows.length})</td></tr>
            ),
            ...g.rows.map((r) => (
              <tr key={r.code} className={isAlertsOff(r.record) ? "trackrec-off" : ""}>
                <th className="trackrec-pilot" title={isAlertsOff(r.record) ? `${r.name || ""} - no alerts` : r.name || ""}>
                  {onToggleAlerts && (
                    <input type="checkbox" className="trackrec-tick" checked={!isAlertsOff(r.record)} disabled={busyCode === r.code}
                      aria-label={`Alerts for ${r.code}`} title={isAlertsOff(r.record) ? "No alerts - tick to warn again" : "Untick: no alerts for this pilot"}
                      onChange={(e) => onToggleAlerts(r, !e.target.checked)} />
                  )}
                  {r.code}
                </th>
                {ft90 && (() => {
                  const c = isAlertsOff(r.record) ? { ...ftCell(ft90.get(String(r.code || "").toUpperCase()), ft90Min), status: "muted" } : ftCell(ft90.get(String(r.code || "").toUpperCase()), ft90Min);
                  return <td className={`trackrec-cell trackrec-ft ${c.status}`} title={`${r.code} · FT 90D: ${c.title}`}>{c.text}</td>;
                })()}
                {columns.map((item) => {
                  const c = trackCell(item, r.computed.perItem[item.key], isItemMonitoredFor(r.record, item.key, disabledItems), isAlertsOff(r.record));
                  return <td key={item.key} className={`trackrec-cell ${c.status}`} title={`${r.code} · ${item.label}: ${c.title}`}>{c.text}</td>;
                })}
              </tr>
            ))
          ])}
          <tr className="trackrec-caution">
            <th className="trackrec-pilot">Caution</th>
            {ft90 && <td>≥{ft90Min ?? 50} hrs</td>}
            {columns.map((item) => <td key={item.key}>{thresholds?.[item.key] != null ? `${thresholds[item.key]} Days` : ""}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
