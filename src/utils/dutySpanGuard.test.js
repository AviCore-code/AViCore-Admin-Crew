import { describe, expect, it } from "vitest";
import { entrySpanProblem, entryToInterval, MAX_ENTRY_SPAN_HOURS } from "./dutyPeriods.js";
import { computeStats } from "./statusCompute.js";
import { pilotHistory } from "../modules/pilotRoster/dutyHistory.js";
import { DEFAULT_FTL_LIMITS, withFtlDefaults } from "./ftlLimits.js";

const limits = withFtlDefaults(DEFAULT_FTL_LIMITS);
const asOf = new Date(2026, 11, 25, 12, 0, 0);
const flight = { dutyType: "flight", date: "2026-12-24", schDep: "09:00", stop: "15:30", totalFlightTime: "5:44" };
// The 25 Dec 2026 case: a ground duty whose End Date got the wrong year.
const badOffice = { dutyType: "non_flight", date: "2026-12-24", nonFlightType: "Office", start: "16:00", end: "17:30", endDate: "2030-07-30" };

describe("impossible duty spans (wrong End Date)", () => {
  it("are recognised and left out of duty intervals", () => {
    expect(entrySpanProblem(badOffice).hours).toBeGreaterThan(MAX_ENTRY_SPAN_HOURS);
    expect(entryToInterval(badOffice)).toBeNull();
    // normal cases untouched: same day, and a Night Standby into the next day
    expect(entrySpanProblem({ ...badOffice, endDate: "2026-12-24" })).toBeNull();
    expect(entrySpanProblem({ ...badOffice, nonFlightType: "Night Standby", start: "17:30", end: "05:30", endDate: "2026-12-25" })).toBeNull();
    // End Date before the start day is impossible too
    expect(entrySpanProblem({ ...badOffice, endDate: "2026-12-20" })).not.toBeNull();
  });

  it("no longer zero 'DT left': rolling DT counts only the real duty", () => {
    const st = computeStats([flight, badOffice], limits, asOf);
    expect(st.dt7d).toBeLessThan(24);
    expect(st.dt7d).toBeGreaterThan(5);
  });

  it("show on Duty & Flight History as a data error on that day", () => {
    const h = pilotHistory([flight, badOffice], limits, { todayIso: "2026-12-25", asOf });
    const d = h.day("2026-12-24");
    expect(d.dt).toBeLessThan(24);
    expect(d.dataErrors).toHaveLength(1);
    expect(d.dataErrors[0].text).toContain("Office 2026-12-24 16:00 → 2030-07-30 17:30");
    expect(h.day("2026-12-23").dataErrors).toEqual([]);
  });
});
