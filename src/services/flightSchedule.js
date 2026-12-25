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
export const SCHEDULE_KEEP_DAYS = 31;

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

// Add the planner's days to ours; `changed` = the days that are new or different.
export function mergePlannerDays(saved, plannerStore, importedAt) {
  let store = { days: saved?.days || [] };
  const changed = [];
  for (const day of daysFromPlanner(plannerStore)) {
    const mine = store.days.find((d) => d.date === day.date);
    if (mine && JSON.stringify(mine.flights) === JSON.stringify(day.flights)) continue;
    store = mergeScheduleDay(store, day, importedAt);
    changed.push(day);
  }
  return { store, changed };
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
