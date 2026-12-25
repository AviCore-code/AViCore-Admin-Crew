import { describe, it, expect } from "vitest";
import { daysFromPlanner, mergePlannerDays, unsavedScheduleDays, pilotSchedule } from "./flightSchedule.js";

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
    const first = mergePlannerDays(null, planner(flight()), "2026-12-25", "a");
    expect(first.changed.length).toBe(1);
    expect(mergePlannerDays(first.store, planner(flight()), "2026-12-25", "b").changed).toEqual([]);
    expect(mergePlannerDays(first.store, planner(), "2026-12-25", "b").changed).toEqual([]);
    expect(mergePlannerDays(first.store, planner(flight({ std: "07:00" })), "2026-12-25", "b").store.days).toMatchObject([{ importedAt: "b", flights: [{ dep: "07:00" }] }]);
    expect(daysFromPlanner(null)).toEqual([]);
  });
  it("keeps one week by date: older days are deleted, also with nothing new from the planner", () => {
    const day = (date) => ({ date, flights: [{ no: "1" }] });
    const saved = { days: ["2026-12-26", "2026-12-25", "2026-12-19", "2026-12-18", "2026-11-01"].map(day) };
    const res = mergePlannerDays(saved, null, "2026-12-25", "x");
    expect(res.store.days.map((d) => d.date)).toEqual(["2026-12-26", "2026-12-25", "2026-12-19"]);
    expect([res.removed, res.changed.length]).toEqual([2, 0]);
    // and an old day still held by the planner does not come back
    expect(mergePlannerDays(null, planner(flight()), "2027-01-01", "x").store.days).toEqual([]);
    expect(mergePlannerDays(null, planner(flight()), "2026-12-31", "x").store.days.length).toBe(1);
  });
  it("lists today, coming and past days without a flight logged", () => {
    const day = (date) => ({ date, flights: [{ rs: "WJU", ls: "KTO", dep: "06:30", arr: "08:55" }] });
    const store = { days: ["2026-12-26", "2026-12-25", "2026-12-24", "2026-12-23", "2026-12-22"].map(day) };
    const entries = [{ dutyType: "flight", date: "2026-12-24" }, { dutyType: "non_flight", date: "2026-12-23" }];
    expect(unsavedScheduleDays(store, "wju", entries, "2026-12-25").map((d) => d.date)).toEqual(["2026-12-25", "2026-12-26", "2026-12-23", "2026-12-22"]);
    expect(unsavedScheduleDays(store, "NKR", [], "2026-12-25")).toEqual([]);
  });
  it("a day read back from the database with its keys in another order is not a change", () => {
    const { store } = mergePlannerDays(null, planner(flight()), "2026-12-25", "a");
    const back = { days: store.days.map((d) => ({ ...d, flights: d.flights.map((f) => Object.fromEntries(Object.entries(f).reverse())) })) };
    expect(mergePlannerDays(back, planner(flight()), "2026-12-25", "b").changed).toEqual([]);
  });
});
