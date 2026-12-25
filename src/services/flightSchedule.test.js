import { describe, it, expect } from "vitest";
import { daysFromPlanner, mergePlannerDays, mergeScheduleDay, pilotSchedule, SCHEDULE_KEEP_DAYS } from "./flightSchedule.js";

// As stored by the AW139 Flight Planner (app/flight-schedule.ts, DaySchedule).
const flight = (o = {}) => ({ no: "UN01", reg: "HS-UOL", std: "06:30", eta: "08:55", eftMin: 145, route: "VTSH - AQP -  VTSH", stops: [], captain: { code: "NKR", name: "Secret Name" }, coPilot: { code: "kto ", name: "Secret Name" }, ...o });
const planner = (...flights) => ({ refuelMin: 20, days: [{ date: "2026-12-25", file: "x.xlsm", importedAt: "x", warnings: [], flights }] });

describe("Daily Flight Schedule from the AW139 Flight Planner", () => {
  it("takes registration, times, crew codes and route - no names", () => {
    const days = daysFromPlanner(planner(flight(), flight({ no: "UN10", reg: "HS-UOM", std: "11:00", eta: "14:20", route: "VTSH - PLLQ2// - RT11 - VTSH", captain: { code: "WJU" }, coPilot: { code: "NKR" } })));
    expect(days).toEqual([{ date: "2026-12-25", flights: [
      { no: "UN01", registration: "HS-UOL", route: "VTSH-AQP-VTSH", dep: "06:30", arr: "08:55", rs: "NKR", ls: "KTO" },
      { no: "UN10", registration: "HS-UOM", route: "VTSH-PLLQ2//-RT11-VTSH", dep: "11:00", arr: "14:20", rs: "WJU", ls: "NKR" }
    ] }]);
    expect(pilotSchedule({ days }, "nkr", "2026-12-25").map((f) => f.no)).toEqual(["UN01", "UN10"]);
    expect(pilotSchedule({ days }, "NKR", "2026-12-26")).toEqual([]);
  });
  it("only new or changed days are written; an empty day never replaces a good one", () => {
    const first = mergePlannerDays(null, planner(flight()), "a");
    expect(first.changed.length).toBe(1);
    expect(mergePlannerDays(first.store, planner(flight()), "b").changed).toEqual([]);
    expect(mergePlannerDays(first.store, planner(), "b").changed).toEqual([]);
    expect(mergePlannerDays(first.store, planner(flight({ std: "07:00" })), "b").store.days).toMatchObject([{ importedAt: "b", flights: [{ dep: "07:00" }] }]);
    expect(daysFromPlanner(null)).toEqual([]);
  });
  it("a changed day replaces that day; old days drop off", () => {
    let s = null;
    for (let i = 1; i <= 40; i++) s = mergeScheduleDay(s, { date: `2026-${i > 31 ? "12" : "10"}-${String(i > 31 ? i - 31 : i).padStart(2, "0")}`, flights: [] }, "x");
    expect(s.days.length).toBe(SCHEDULE_KEEP_DAYS);
    s = mergeScheduleDay(s, { date: "2026-12-09", flights: [{ no: "1" }] }, "y");
    expect(s.days.filter((d) => d.date === "2026-12-09")).toEqual([{ date: "2026-12-09", flights: [{ no: "1" }], importedAt: "y" }]);
  });
});
