import { useEffect, useMemo, useState } from "react";
import { computeTrainingRow, formatDueDate, monitoredTrainingItems, trainingIssueCounts } from "../../utils/trainingDue.js";
import { STATUS_LABEL } from "../../utils/statusCompute.js";
import { getSetting, exportLogbookPdf, listExperience, saveTraining } from "../../services/desktopDatabase.js";
import TrainingTrackRecord from "./TrainingTrackRecord.jsx";
import "../myStatus/MyStatus.css";
import "./TrainingDue.css";

const LABEL = { ...STATUS_LABEL, unknown: "NO DATA" };

// Fleet-wide expand-per-pilot-row table - same look as All Status (FTL),
// but "unknown" (blank in the source file/never entered) is a real fourth
// state here since a due-date item genuinely missing data isn't the same
// thing as one that's simply not due soon.
export default function TrainingAllStatus({ pilots, thresholds, disabledItems, loading, onRefresh }) {
  const [expanded, setExpanded] = useState("");
  const [filter, setFilter] = useState("");
  const [branding, setBranding] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState("");
  const [fullScreen, setFullScreen] = useState(false);
  // "summary" (one row per pilot, expand for detail) or "track" - every
  // pilot x every item on one sheet, like the Training Track workbook
  // (Capt. Weera, 23 Nov 2026). Remembered on this device.
  const [view, setViewState] = useState(() => { try { return localStorage.getItem("training_all_view") === "summary" ? "summary" : "track"; } catch { return "track"; } });
  const setView = (v) => { setViewState(v); try { localStorage.setItem("training_all_view", v); } catch { /* fine */ } };
  // Captain / Co-pilot, from Pilot Experience - for the Track Record order.
  const [positions, setPositions] = useState(() => new Map());
  // The "no alerts" tick in front of a pilot on Track Record.
  const [busyCode, setBusyCode] = useState("");
  const [tickMsg, setTickMsg] = useState("");
  async function toggleAlerts(row, off) {
    setBusyCode(row.code);
    setTickMsg("");
    try {
      const record = { ...(row.record || {}) };
      if (off) record.alertsOff = true; else delete record.alertsOff;
      await saveTraining(row.code, row.name, record);
      setTickMsg(`${row.code}: ${off ? "no alerts from now on" : "alerts back on"}.`);
      await onRefresh?.();
    } catch (err) {
      setTickMsg(`Could not save ${row.code}: ${err.message || err}`);
    } finally {
      setBusyCode("");
    }
  }
  useEffect(() => {
    listExperience()
      .then((list) => setPositions(new Map((list || []).map((p) => [String(p.code || "").toUpperCase(), p.position || p.profile?.position || ""]))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    getSetting("customer_branding").then((saved) => setBranding(saved || null));
  }, []);

  useEffect(() => {
    if (!fullScreen) return;
    function onKey(e) {
      if (e.key === "Escape") setFullScreen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullScreen]);

  async function handleExport() {
    setExporting(true);
    setExportMsg("");
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      const result = await exportLogbookPdf(`TrainingAllStatus_${stamp}.pdf`);
      if (result?.ok && result.filePath) setExportMsg(`Saved: ${result.filePath}`);
    } catch (err) {
      setExportMsg("Export failed: " + err.message);
    } finally {
      setExporting(false);
    }
  }

  const rows = useMemo(
    () => pilots.map((p) => ({ ...p, computed: computeTrainingRow(p.record, thresholds, disabledItems) })),
    [pilots, thresholds, disabledItems]
  );

  const visibleRows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const filtered = q
      ? rows.filter((r) => (r.name || "").toLowerCase().includes(q) || (r.code || "").toLowerCase().includes(q))
      : rows;
    return filtered.slice().sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [rows, filter]);

  return (
    <div className={`trainingdue-page${fullScreen ? " page-fullscreen" : ""}`}>
      <div className="trainingdue-controls no-print" style={{ marginBottom: "14px" }}>
        <div className="trackrec-views" role="group" aria-label="View">
          <button type="button" aria-pressed={view === "track"} className={view === "track" ? "active" : ""} onClick={() => setView("track")}>Track Record</button>
          <button type="button" aria-pressed={view === "summary"} className={view === "summary" ? "active" : ""} onClick={() => setView("summary")}>Summary</button>
        </div>
        <input className="trainingdue-filter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name or code..." />
        <button onClick={onRefresh}>Refresh</button>
        <button onClick={() => window.print()} disabled={!visibleRows.length}>Print</button>
        <button className="trainingall-export-btn" onClick={handleExport} disabled={exporting || !visibleRows.length}>{exporting ? "Exporting..." : "Export PDF"}</button>
        <button onClick={() => setFullScreen((v) => !v)}>{fullScreen ? "Exit Full Screen" : "Full Screen"}</button>
      </div>
      {exportMsg && <div className="trainingall-export-msg no-print">{exportMsg}</div>}

      {loading && <div className="mystatus-empty">Loading...</div>}
      {!loading && visibleRows.length === 0 && (
        <div className="mystatus-empty">No training data yet — use the "Input / Import" tab to import the Excel or add a pilot by hand.</div>
      )}

      {!loading && visibleRows.length > 0 && (
        <div className="trainingall-print-area">
          {(branding?.logo || branding?.name) && (
            <div className="trainingall-print-brand">
              {branding.logo && <img src={branding.logo} alt="" />}
              {branding.name && <span>{branding.name}</span>}
            </div>
          )}
          <div className="trainingall-print-title">All Training Status — {view === "track" ? "Track Record" : "Fleet Summary"}</div>
          {view === "track" && tickMsg && <div className="trainingall-export-msg no-print">{tickMsg}</div>}
          {view === "track" && <TrainingTrackRecord rows={visibleRows} thresholds={thresholds} disabledItems={disabledItems} positions={positions} onToggleAlerts={toggleAlerts} busyCode={busyCode} />}
          {view === "summary" && <div className={`trainingdue-table${HIDE_NO_DATA_ITEMS ? " hide-nodata" : ""}`}>
            <div className="trainingdue-row trainingdue-head">
              <span>Pilot</span>
              <span>Status</span>
              <span>Expired</span>
              <span>Due Soon</span>
              {!HIDE_NO_DATA_ITEMS && <span>No Data</span>}
            </div>
            {visibleRows.map((r) => (
              <TrainingRow
                key={r.code}
                row={r}
                disabledItems={disabledItems}
                expanded={expanded === r.code}
                onToggle={() => setExpanded((cur) => (cur === r.code ? "" : r.code))}
              />
            ))}
          </div>}
        </div>
      )}
    </div>
  );
}

function TrainingRow({ row, disabledItems, expanded, onToggle }) {
  const { code, name, computed } = row;
  const { exc: excCount, warn: warnCount, unknown: unknownCount } = trainingIssueCounts(computed, disabledItems, row.record);

  return (
    <div className={`trainingdue-rowgroup${expanded ? " open" : ""}`}>
      <button className="trainingdue-row trainingdue-row-btn" onClick={onToggle}>
        <span className="trainingdue-name">{code} — {name || "-"}</span>
        <span><span className={`mystatus-badge ${computed.status}`}>{LABEL[computed.status]}</span></span>
        <span className={`trainingdue-count${excCount ? " exc" : ""}`}>{excCount}</span>
        <span className={`trainingdue-count${warnCount ? " warn" : ""}`}>{warnCount}</span>
        {!HIDE_NO_DATA_ITEMS && <span className="trainingdue-count">{unknownCount}</span>}
      </button>

      {expanded && (
        <div className="trainingdue-detail">
          <div className="trainingdue-grid">
            {monitoredTrainingItems(disabledItems, row.record).map((item) => (
              <TrainingItemCell key={item.key} item={item} result={computed.perItem[item.key]} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Capt. Weera: hide the training items that have "No data" in the Training
// Monitor (Admin + Crew). The "No data" text below is kept on purpose - set
// this to false to bring the empty cells back.
export const HIDE_NO_DATA_ITEMS = true;

export function TrainingItemCell({ item, result }) {
  const { status, daysRemaining, dueDate, count, lifetime } = result;
  if (HIDE_NO_DATA_ITEMS && status === "unknown") return null;

  // Wording keys off the REAL overdue-ness (daysRemaining < 0), not the
  // (possibly maxSeverity-capped) status - Night Currency stays "warn" even
  // once overdue, but the text should still say "Expired", not "Due".
  const isOverdue = item.type !== "count" && daysRemaining != null && daysRemaining < 0;

  let valueText;
  if (status === "unknown") valueText = "No data";
  else if (lifetime) valueText = "For life";
  else if (item.type === "count") valueText = `${count} in last 180 days`;
  else if (isOverdue) valueText = `Expired ${formatDueDate(dueDate)} (${Math.abs(daysRemaining)}d ago)`;
  else valueText = `Due ${formatDueDate(dueDate)} (${daysRemaining}d left)`;

  return (
    <div className={`trainingdue-item ${status}`}>
      <span className="trainingdue-item-label">{item.label}</span>
      <span className="trainingdue-item-value">{valueText}</span>
    </div>
  );
}
