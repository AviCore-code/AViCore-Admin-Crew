import { useEffect, useMemo, useState } from "react";
import { parseAllFdtFiles } from "../../services/fdtImport.js";
import { getSetting, replaceDutyEntriesFromFile, removeDutyEntriesBySourceFile, listImportedFdtFiles } from "../../services/desktopDatabase.js";
import { withFleetDefaults } from "../../utils/fleetConfig.js";
import "./DutyImport.css";

export function visibleImportedFiles(files = []) {
  return files.filter((file) => !file.manual);
}

export default function DutyImport() {
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notices, setNotices] = useState([]);
  const [files, setFiles] = useState([]);
  const [fullScreen, setFullScreen] = useState(false);
  const [currentFile, setCurrentFile] = useState("");
  const [doneCount, setDoneCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  // Which part of each file to import: "all" replaces ALL of the pilot's
  // Daily Duty with the whole file; "custom" replaces only from..to.
  const [rangeMode, setRangeMode] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const range = rangeMode === "custom" ? { from, to } : null;
  const rangeError = rangeMode === "custom"
    ? (!from || !to ? "Pick both dates." : from > to ? "The start date is after the end date." : "")
    : "";

  useEffect(() => { refreshFiles(); }, []);

  useEffect(() => {
    if (!fullScreen) return;
    function onKey(e) {
      if (e.key === "Escape") setFullScreen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullScreen]);

  const sortedFiles = useMemo(
    () => visibleImportedFiles(files).sort(
      (a, b) => String(a.code || "").localeCompare(String(b.code || "")) ||
                String(a.filename || "").localeCompare(String(b.filename || ""))
    ),
    [files]
  );

  async function refreshFiles() {
    setFiles(await listImportedFdtFiles());
  }

  async function handleFiles(fileList) {
    if (rangeError) {
      setNotices((prev) => [{ filename: "Date range", error: rangeError, ok: false }, ...prev]);
      return;
    }
    const fileArr = Array.from(fileList);
    setUploading(true);
    setDoneCount(0);
    setTotalCount(fileArr.length);
    setCurrentFile("");
    const newNotices = [];

    // Phase 1: parse ALL files in parallel (xlsx decompression + row scan)
    // — this is the expensive CPU work; running concurrently cuts total time
    //   from O(N) sequential to roughly O(max_one_file).
    setCurrentFile("กำลังอ่านไฟล์ทั้งหมด…");
    const fleet = withFleetDefaults(await getSetting("fleet_config"));
    const parsed = await parseAllFdtFiles(fileArr, fleet);

    // Phase 2: write to DB one at a time (safe, sequential)
    for (const result of parsed) {
      setCurrentFile(result.filename);
      if (result.error) {
        newNotices.push({ filename: result.filename, error: result.error, ok: false });
        setDoneCount((d) => d + 1);
        continue;
      }
      try {
        const { code, entries } = result;
        const dbResult = await replaceDutyEntriesFromFile(code, entries, range);
        const flightCount = entries.filter((e) => e.dutyType === "flight").length;
        const nonFlightCount = entries.length - flightCount;
        const aircraftTypes = [...new Set(entries
          .filter((e) => e.dutyType === "flight")
          .flatMap((e) => [e.aircraftType, ...(e.legs || []).map((leg) => leg.aircraftType)])
          .filter(Boolean))];
        newNotices.push({
          filename: result.filename, code, flightCount, nonFlightCount,
          aircraftTypes,
          kept: dbResult?.kept ?? 0, replaced: dbResult?.removed > 0, removed: dbResult?.removed ?? 0,
          from: dbResult?.from, to: dbResult?.to, limited: !!dbResult?.limited, written: dbResult?.count, ok: true
        });
      } catch (err) {
        newNotices.push({ filename: result.filename, error: err.message, ok: false });
      }
      setDoneCount((d) => d + 1);
    }
    setNotices((prev) => [...newNotices, ...prev]);
    await refreshFiles();
    setUploading(false);
    setCurrentFile("");
    setDoneCount(0);
    setTotalCount(0);
  }

  async function handleRemove(file) {
    const msg = `Delete all data imported from "${file.filename}" (pilot ${file.code})?`;
    if (!confirm(msg)) return;
    try {
      const res = await removeDutyEntriesBySourceFile(file.code, file.filename);
      const removed = res?.removed;
      setNotices((prev) => [{ filename: file.filename, code: file.code, ok: true, deleted: true, removed }, ...prev]);
    } catch (err) {
      setNotices((prev) => [{ filename: file.filename, error: err.message, ok: false }, ...prev]);
    }
    await refreshFiles();
  }

  return (
    <div className={`dutyimport-page${fullScreen ? " page-fullscreen" : ""}`}>
      <div className="module-header">
        <div>
          <h1>Import FDT</h1>
          <p>Upload each pilot's _FDT.xlsx file (DT sheet + Logbook sheet) — the data is added automatically to that pilot's Daily Duty. Choose below: <b>All</b> uses the whole file: everything imported before is replaced. <b>Days the pilot checked and saved in Daily Duty are kept</b> and not overwritten (a flight day saved without flight hours is taken from the file); <b>Only from … to …</b> replaces just that date range and leaves other dates untouched.</p>
        </div>
        <button onClick={() => setFullScreen((v) => !v)}>{fullScreen ? "Exit Full Screen" : "Full Screen"}</button>
      </div>

      <div className="dutyimport-range">
        <span className="dutyimport-range-title">Import</span>
        <label>
          <input type="radio" name="fdt-range" checked={rangeMode === "all"} onChange={() => setRangeMode("all")} disabled={uploading} />
          All — the whole file (days saved by the pilot are kept)
        </label>
        <label>
          <input type="radio" name="fdt-range" checked={rangeMode === "custom"} onChange={() => setRangeMode("custom")} disabled={uploading} />
          Only from
        </label>
        <input type="date" aria-label="From date" value={from} disabled={uploading}
          onChange={(e) => { setFrom(e.target.value); setRangeMode("custom"); }} />
        <span>to</span>
        <input type="date" aria-label="To date" value={to} disabled={uploading}
          onChange={(e) => { setTo(e.target.value); setRangeMode("custom"); }} />
        {rangeError && <span className="dutyimport-range-error">{rangeError}</span>}
      </div>

      <p className="dutyimport-type">Aircraft type is detected from each Logbook registration using Settings &gt; Fleet Configuration. The detected type is used in Pilot Experience totals.</p>

      <div
        className={`dutyimport-dropzone${dragOver ? " over" : ""}${uploading ? " busy" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files.length && !uploading) handleFiles(e.dataTransfer.files); }}
        onClick={() => !uploading && document.getElementById("dutyimport-file-input").click()}
      >
        <div className="dutyimport-title">
          {uploading ? (
            <div className="dutyimport-reading">
              <div className="dutyimport-heli-track">
                <span className="dutyimport-heli">🚁</span>
              </div>
              <div className="dutyimport-reading-label">
                กำลังอ่าน: <span className="dutyimport-filename">{currentFile}</span>
              </div>
              <div className="dutyimport-progress">
                โหลดเสร็จแล้ว {doneCount} / {totalCount} ไฟล์
              </div>
            </div>
          ) : (
            "Drop _FDT.xlsx files here, or click to select (multiple allowed)"
          )}
        </div>
        <div className="dutyimport-sub">Filenames must start with the pilot's 3-letter code, e.g. CSU_FDT.xlsx</div>
        <input
          id="dutyimport-file-input" type="file" accept=".xlsx" multiple hidden disabled={uploading}
          onChange={(e) => e.target.files.length && handleFiles(e.target.files)}
        />
      </div>

      {notices.length > 0 && (
        <div className="dutyimport-log">
          {notices.map((n, i) => (
            <div key={i} className={`dutyimport-row${n.ok ? "" : " error"}`}>
              {n.ok ? (
                <>
                  <span className="dutyimport-code">{n.code}</span>
                  <span className="dutyimport-detail">
                    {n.deleted
                      ? `${n.filename} — deleted ${n.removed ?? 0} entries`
                      : <>
                          {n.filename} — Flight {n.flightCount} · Non-Flight {n.nonFlightCount}
                          {n.aircraftTypes?.length ? ` · Aircraft: ${n.aircraftTypes.join(", ")}` : ""}
                          {n.limited
                            ? ` · ${n.from} → ${n.to} only: removed ${n.removed ?? 0} old, wrote ${n.written ?? 0}`
                            : n.replaced ? ` · removed ${n.removed} old Daily Duty entries, file covers ${n.from} → ${n.to}` : ""}
                          {n.kept ? ` · ${n.kept} day(s) saved by the pilot kept` : ""}
                        </>}
                  </span>
                </>
              ) : (
                <span className="dutyimport-detail">✕ {n.filename} — {n.error}</span>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="dutyimport-files">
        <h2>
          Files in the system
          {sortedFiles.length > 0 && <span className="dutyimport-count">{sortedFiles.length} file(s)</span>}
        </h2>
        {sortedFiles.length === 0 && <div className="dutyimport-empty">No files imported yet.</div>}
        {sortedFiles.length > 0 && (
          <div className="dutyimport-log dutyimport-filelist">
            {sortedFiles.map((f, i) => (
              <div key={i} className="dutyimport-row">
                <span className="dutyimport-code">{f.code}</span>
                <span className="dutyimport-detail">
                  {f.filename} — Flight {f.flightCount} · Non-Flight {f.nonFlightCount}
                  {f.aircraftTypes?.length ? ` · Type: ${f.aircraftTypes.join(", ")}` : f.aircraftType ? ` · Type: ${f.aircraftType}` : " · Type: (not specified)"}
                </span>
                <button onClick={() => handleRemove(f)}>Remove</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
