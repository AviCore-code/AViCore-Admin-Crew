// UOA Daily Flight Schedule -> starting values for Daily Duty (Capt. Weera,
// 25 Dec 2026): Sch Dep, Last Engine Stop, Registration, RS / LS and Route
// come from the schedule until the pilot opens the day, checks it and saves.
//
// These are DEFAULTS in the form only. Nothing is written to a pilot's Daily
// Duty from the schedule - planned times must never count as flown duty in
// FDT / Fatigue. A day the pilot never saves is filled by their FDT file.
//
// The workbook ("UOA Daily Flight schedule.xlsm", sheet SCHD, one day per
// file) is already sent to the VPS by the office PC. Layout: E7 = date;
// flights from row 10: B No. · C Reg · D STD · E Route · J ETA ·
// K Captain code · M Co-pilot code · S EFT.

export const SCHEDULE_KEY = "daily_flight_schedule";
export const SCHEDULE_KEEP_DAYS = 31;
export const isScheduleFileName = (name) => /flight\s*schedule.*\.xls[xm]?$/i.test(String(name || "")) && !String(name).startsWith("~$");

const pad = (n) => String(n).padStart(2, "0");
const up = (v) => String(v ?? "").trim().toUpperCase();
const hhmm = (min) => `${pad(Math.floor((((min % 1440) + 1440) % 1440) / 60))}:${pad((((min % 1440) + 1440) % 1440) % 60)}`;

// Excel time (day fraction) or "6:30" -> minutes after midnight, or null.
function minutesOf(v) {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round((v - Math.floor(v)) * 1440) % 1440;
  const m = /^\s*(\d{1,2})[:.](\d{2})/.exec(String(v ?? ""));
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
}

function dateOf(v) {
  if (typeof v !== "number" || v < 30000) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// "VTSH - PLLQ2// - RT11 - VTSH" -> "VTSH-PLLQ2//-RT11-VTSH" (as typed in Daily Duty).
export const dutyRoute = (route) => String(route || "").trim().replace(/\s+[-–]\s+/g, "-").replace(/\s+/g, " ").toUpperCase();

// Pilot codes only - names are not copied, every signed-in pilot can read this.
export function parseScheduleSheet(ws) {
  const cell = (a) => ws?.[a]?.v;
  const date = dateOf(cell("E7"));
  if (!date) throw new Error("No date in SCHD!E7");
  const flights = [];
  for (let r = 10; r <= 40; r++) {
    const registration = up(cell(`C${r}`));
    const route = String(cell(`E${r}`) ?? "").trim();
    if (!/^HS-/.test(registration) || !route) {
      if (/MAINTENANCE|REMARK|DUTY/i.test(route) || /REMARK|DUTY/i.test(String(cell(`B${r}`) ?? ""))) break;
      continue;
    }
    const dep = minutesOf(cell(`D${r}`));
    if (dep === null) continue;
    const eft = cell(`S${r}`);
    const arr = minutesOf(cell(`J${r}`)) ?? (typeof eft === "number" && eft > 0 && eft < 1 ? dep + Math.round(eft * 1440) : null);
    flights.push({
      no: String(cell(`B${r}`) ?? "").trim(), registration, route: dutyRoute(route),
      dep: hhmm(dep), arr: arr === null ? "" : hhmm(arr),
      rs: up(cell(`K${r}`)), ls: up(cell(`M${r}`))
    });
  }
  return { date, flights };
}

export async function parseScheduleFile(file) {
  const m = await import("xlsx");
  const XLSX = m.default ?? m;
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array", sheets: ["SCHD"] });
  if (!wb.Sheets.SCHD) throw new Error(`Sheet "SCHD" not found in ${file.name}`);
  return parseScheduleSheet(wb.Sheets.SCHD);
}

// One schedule per date, newest first; a re-sent day replaces that day.
export function mergeScheduleDay(saved, day, importedAt) {
  const days = [{ ...day, importedAt }, ...(saved?.days || []).filter((d) => d.date !== day.date)]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, SCHEDULE_KEEP_DAYS);
  return { days };
}

// The pilot's flights in that day's schedule, first departure first.
export function pilotSchedule(store, pilotCode, date) {
  const me = up(pilotCode);
  const day = (store?.days || []).find((d) => d.date === date);
  if (!me || !day) return [];
  return day.flights.filter((f) => f.rs === me || f.ls === me).sort((a, b) => a.dep.localeCompare(b.dep));
}
