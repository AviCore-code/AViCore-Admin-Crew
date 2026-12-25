// UOA Daily Flight Schedule -> starting values for Daily Duty (Capt. Weera,
// 25 Dec 2026): Sch Dep, Last Engine Stop, Registration, RS / LS and Route
// come from the schedule until the pilot opens the day, checks it and saves.
//
// These are DEFAULTS in the form only. Nothing is written to a pilot's Daily
// Duty from the schedule - planned times must never count as flown duty in
// FDT / Fatigue. A day the pilot never saves is filled by their FDT file.
//
// Source: the AW139 Flight Planner, which imports the schedule workbook itself
// and keeps the last 7 days in the same database (aw139_planner_master
// "flight-schedule"). The VPS Auto Import service copies it from there; AviCore
// does not read the workbook.

export const SCHEDULE_KEY = "daily_flight_schedule";
export const SCHEDULE_KEEP_DAYS = 7;   // today and the 6 days before; older days are deleted

const pad = (n) => String(n).padStart(2, "0");
const up = (v) => String(v ?? "").trim().toUpperCase();
const hhmm = (min) => `${pad(Math.floor((((min % 1440) + 1440) % 1440) / 60))}:${pad((((min % 1440) + 1440) % 1440) % 60)}`;

// "6:30" -> minutes after midnight, or null.
function minutesOf(v) {
  const m = /^\s*(\d{1,2})[:.](\d{2})/.exec(String(v ?? ""));
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
}

// "VTSH - PLLQ2// - RT11 - VTSH" -> "VTSH-PLLQ2//-RT11-VTSH" (as typed in Daily Duty).
export const dutyRoute = (route) => String(route || "").trim().replace(/\s+[-–]\s+/g, "-").replace(/\s+/g, " ").toUpperCase();

// Flight Planner store -> our days. Pilot codes only - names are not copied,
// every signed-in pilot can read this.
export function daysFromPlanner(store) {
  return (store?.days || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d?.date)).map((d) => ({
    date: d.date,
    flights: (d.flights || []).filter((f) => /^HS-/i.test(f.reg) && minutesOf(f.std) !== null).map((f) => {
      const arr = minutesOf(f.eta);
      return {
        no: String(f.no || "").trim(), registration: up(f.reg), route: dutyRoute(f.route),
        dep: hhmm(minutesOf(f.std)), arr: arr === null ? "" : hhmm(arr),
        rs: up(f.captain?.code), ls: up(f.coPilot?.code)
      };
    })
  })).filter((d) => d.flights.length);
}

// First date still kept, for a given today (YYYY-MM-DD).
export function keepFrom(today) {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (SCHEDULE_KEEP_DAYS - 1));
  return d.toISOString().slice(0, 10);
}

// Field by field: the database (jsonb) returns the keys in its own order, so
// comparing the JSON text called every day "changed" each time.
const FIELDS = ["no", "registration", "route", "dep", "arr", "rs", "ls"];
const sameFlights = (a, b) => a.length === b.length && a.every((f, i) => FIELDS.every((k) => f[k] === b[i][k]));

// Add the planner's days to ours and delete the days past their week.
// `changed` = days new or different, `removed` = how many were deleted.
export function mergePlannerDays(saved, plannerStore, today, importedAt) {
  const from = keepFrom(today);
  const old = saved?.days || [];
  let days = old.filter((d) => d.date >= from);
  const removed = old.length - days.length;
  const changed = [];
  for (const day of daysFromPlanner(plannerStore)) {
    if (day.date < from) continue;
    const mine = days.find((d) => d.date === day.date);
    if (mine && sameFlights(mine.flights, day.flights)) continue;
    days = [{ ...day, importedAt }, ...days.filter((d) => d.date !== day.date)];
    changed.push(day);
  }
  days.sort((a, b) => b.date.localeCompare(a.date));
  return { store: { days }, changed, removed };
}

// Days with this pilot on the schedule and no flight logged yet: today, then
// the coming days, then the past ones (newest first). [{ date, flights }]
export function unsavedScheduleDays(store, pilotCode, entries, today) {
  const logged = new Set((entries || []).filter((e) => e.dutyType === "flight").map((e) => e.date));
  const days = (store?.days || [])
    .filter((d) => d.date >= keepFrom(today) && !logged.has(d.date))
    .map((d) => ({ date: d.date, flights: pilotSchedule(store, pilotCode, d.date) }))
    .filter((d) => d.flights.length)
    .sort((a, b) => a.date.localeCompare(b.date));
  return [...days.filter((d) => d.date >= today), ...days.filter((d) => d.date < today).reverse()];
}

// The pilot's flights in that day's schedule, first departure first.
export function pilotSchedule(store, pilotCode, date) {
  const me = up(pilotCode);
  const day = (store?.days || []).find((d) => d.date === date);
  if (!me || !day) return [];
  return day.flights.filter((f) => f.rs === me || f.ls === me).sort((a, b) => a.dep.localeCompare(b.dep));
}
