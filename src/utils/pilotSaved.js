// Whose entry counts for a day (Capt. Weera, 25 Dec 2026): what the pilot
// checked and saved in Daily Duty; a day the pilot never saved is taken from
// their FDT Excel file.
import { hhmmToMin } from "../modules/dutyEntry/legTotals.js";

// `e` = an entry. False for a row from an FDT file, for a copy another pilot
// made through Pairing that this pilot has not saved, and for a flight day
// without any flight time (the schedule's planned times saved as they were):
// its missing hours would otherwise keep the file's real hours out of FT.
export function isPilotSaved(e) {
  if (!e || e.sourceFile || e.source === "excel") return false;
  if (e.pairCopy?.from && !e.pilotSavedAt) return false;
  return e.dutyType !== "flight" || hhmmToMin(e.totalFlightTime) > 0;
}

// Stamp an entry the pilot saves. One that came from the FDT file and was
// corrected here is the pilot's from now on, no longer the file's.
export function markPilotSaved(entry, nowIso = new Date().toISOString()) {
  const { sourceFile: _file, source: _source, ...rest } = entry;
  return { ...rest, pilotSavedAt: nowIso };
}
