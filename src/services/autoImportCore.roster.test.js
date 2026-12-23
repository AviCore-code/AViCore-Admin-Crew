import { describe, it, expect, vi, beforeEach } from "vitest";

// Parsed sheets as the real parser returns them for NEW Pilot Schedule 2026.xlsx:
// the 2027 sheet also carries December 2026.
const sheets = {
  "RR 2026_Add Training (MP)": { pilots: [{}, {}], dateRange: { from: "2026-01-01", to: "2026-12-31" },
    entries: [{ date: "2026-12-22", code: "O" }, { date: "2026-12-24", code: "COM" }, { date: "2026-12-31", code: "X" }] },
  "Pilot schedule 2027": { pilots: [{}, {}], dateRange: { from: "2026-12-01", to: "2027-12-31" },
    entries: [{ date: "2026-12-24", code: "RR" }, { date: "2027-01-01", code: "O" }, { date: "2027-12-31", code: "X" }] },
};
const db = vi.hoisted(() => ({ replaceRosterRange: vi.fn(async (sel) => ({ removed: 0 })) }));
vi.mock("./desktopDatabase.js", () => ({ ...db, replaceDutyEntriesFromFile: vi.fn(), importTrainingMany: vi.fn(), getSetting: vi.fn(), saveSetting: vi.fn() }));
vi.mock("./rosterImport.js", async (orig) => {
  const real = await orig();
  return { ...real,
    readRosterWorkbookFile: async () => ({ SheetNames: ["RR 2026", "RR 2026_Add Training", "Pilot schedule 2027", "RR 2026_Add Training (MP)", "RR 2026_Add Training (mooping)"] }),
    parseRosterWorkbook: (_wb, name) => sheets[name] };
});

import { importRosterFile } from "./autoImportCore.js";

beforeEach(() => db.replaceRosterRange.mockClear());

describe("Auto Import roster: one sheet per year", () => {
  it("rest of 2026 from the MP sheet, 2027 from Pilot schedule 2027 - December 2026 never from the 2027 sheet", async () => {
    const text = await importRosterFile({ name: "NEW Pilot Schedule 2026.xlsx" }, "", "2026-12-23");
    expect(db.replaceRosterRange).toHaveBeenCalledTimes(2);
    const [[sel26, r26], [sel27, r27]] = db.replaceRosterRange.mock.calls;
    expect(r26).toEqual({ from: "2026-12-23", to: "2026-12-31" });
    expect(sel26.map((e) => e.code)).toEqual(["COM", "X"]);
    expect(r27).toEqual({ from: "2027-01-01", to: "2027-12-31" });
    expect(sel27.map((e) => e.date)).toEqual(["2027-01-01", "2027-12-31"]);
    expect(text).toMatch(/RR 2026_Add Training \(MP\)/);
    expect(text).toMatch(/Pilot schedule 2027/);
  });

  it("a sheet named in the settings is still used alone, today to its end", async () => {
    await importRosterFile({ name: "x.xlsx" }, "Pilot schedule 2027", "2026-12-23");
    expect(db.replaceRosterRange).toHaveBeenCalledTimes(1);
    expect(db.replaceRosterRange.mock.calls[0][1]).toEqual({ from: "2026-12-23", to: "2027-12-31" });
  });
});
