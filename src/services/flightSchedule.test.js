import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { parseScheduleFile, mergeScheduleDay, pilotSchedule, isScheduleFileName, SCHEDULE_KEEP_DAYS } from "./flightSchedule.js";

function workbook(rows) {
  const ws = XLSX.utils.aoa_to_sheet([[]]);
  const put = (a, v) => XLSX.utils.sheet_add_aoa(ws, [[v]], { origin: a });
  put("E7", 46381); // 25 Dec 2026
  rows.forEach((r, i) => Object.entries(r).forEach(([c, v]) => put(`${c}${10 + i}`, v)));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "SCHD");
  const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  return { name: "UOA Daily Flight schedule.xlsm", arrayBuffer: async () => buf };
}
const t = (h, m) => (h * 60 + m) / 1440;

describe("UOA Daily Flight Schedule", () => {
  it("reads date, registration, times, crew codes and route - no names", async () => {
    const day = await parseScheduleFile(workbook([
      { B: "UN01", C: "HS-UOL", D: t(6, 30), E: "VTSH - PLLQ2// - RT11 - VTSH", J: t(8, 55), K: "NKR", L: "Secret Name", M: "kto ", S: t(2, 25) },
      { B: "UN02", C: "HS-UOM", D: t(9, 40), E: "VTSH - CPOC - VTSH", K: "WJU", M: "NKR", S: t(2, 0) },
      { B: "REMARK", E: "x" },
      { B: "UN09", C: "HS-UOA", D: t(9, 0), E: "VTSH - X - VTSH", K: "WJU", M: "NKR" }
    ]));
    expect(day).toEqual({ date: "2026-12-25", flights: [
      { no: "UN01", registration: "HS-UOL", route: "VTSH-PLLQ2//-RT11-VTSH", dep: "06:30", arr: "08:55", rs: "NKR", ls: "KTO" },
      { no: "UN02", registration: "HS-UOM", route: "VTSH-CPOC-VTSH", dep: "09:40", arr: "11:40", rs: "WJU", ls: "NKR" }
    ] });
    expect(pilotSchedule({ days: [day] }, "nkr", "2026-12-25").map((f) => f.no)).toEqual(["UN01", "UN02"]);
    expect(pilotSchedule({ days: [day] }, "NKR", "2026-12-26")).toEqual([]);
  });
  it("a re-sent day replaces that day; old days drop off", () => {
    let s = null;
    for (let i = 1; i <= 40; i++) s = mergeScheduleDay(s, { date: `2026-${i > 31 ? "12" : "10"}-${String(i > 31 ? i - 31 : i).padStart(2, "0")}`, flights: [] }, "x");
    expect(s.days.length).toBe(SCHEDULE_KEEP_DAYS);
    s = mergeScheduleDay(s, { date: "2026-12-09", flights: [{ no: "1" }] }, "y");
    expect(s.days.filter((d) => d.date === "2026-12-09")).toEqual([{ date: "2026-12-09", flights: [{ no: "1" }], importedAt: "y" }]);
  });
  it("picks only the schedule out of the shared folder", () => {
    expect(isScheduleFileName("UOA Daily Flight schedule.xlsm")).toBe(true);
    expect(isScheduleFileName("UOA FLIGHT PLANNER PROGRAM.xlsm")).toBe(false);
    expect(isScheduleFileName("~$UOA Daily Flight schedule.xlsm")).toBe(false);
  });
});
