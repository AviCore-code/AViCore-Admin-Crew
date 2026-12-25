import { beforeEach, describe, expect, it, vi } from "vitest";

// A small in-memory Admin_pilot_duty_entries, so the tests check what is live
// in the table afterwards rather than the order of the calls.
const { state, fromMock } = vi.hoisted(() => {
  const state = { rows: [], refuseUpdates: false, inserts: 0 };
  const field = (row, col) => (col.startsWith("entry_json->>") ? row.entry_json?.[col.slice(13)] ?? null : row[col] ?? null);
  function query(table) {
    const tests = [];
    let mode = "select", value, head = false, page = null;
    const q = {};
    const where = (fn) => { tests.push(fn); return q; };
    q.eq = (c, v) => where((r) => field(r, c) === v);
    q.is = (c, v) => where((r) => field(r, c) === v);
    q.not = (c, _op, v) => where((r) => field(r, c) !== v);
    q.gte = (c, v) => where((r) => field(r, c) >= v);
    q.lte = (c, v) => where((r) => field(r, c) <= v);
    q.in = (c, v) => where((r) => v.includes(field(r, c)));
    q.order = () => q;
    q.range = (a, b) => { page = [a, b]; return q; };
    q.select = (_c, o) => { head = !!o?.head; return q; };
    q.update = (v) => { mode = "update"; value = v; return q; };
    q.insert = (rows) => { state.inserts++; state.rows.push(...rows); return Promise.resolve({ error: null }); };
    q.maybeSingle = () => Promise.resolve({ data: { id: "co-1" }, error: null });
    q.then = (resolve) => {
      if (table !== "Admin_pilot_duty_entries") return resolve({ data: { id: "co-1" }, error: null });
      let hit = state.rows.filter((r) => tests.every((t) => t(r)));
      if (mode === "update") {
        if (state.refuseUpdates) hit = [];
        hit = hit.slice(0, 2);                      // capped, like PostgREST
        hit.forEach((r) => Object.assign(r, value));
        return resolve({ data: hit, error: null });
      }
      if (head) return resolve({ count: hit.length, error: null });
      return resolve({ data: page ? hit.slice(page[0], page[1] + 1) : hit, error: null });
    };
    return q;
  }
  return { state, fromMock: vi.fn((t) => query(t)) };
});

vi.mock("./offlineWrap.js", () => ({ cacheableRead: (_k, fn) => fn, queueableWrite: (_k, fn) => fn }));
vi.mock("./offlineQueue.js", () => ({ registerCurrentReader: vi.fn() }));
vi.mock("./downloadPdf.js", () => ({ downloadElementAsPdf: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { onAuthStateChange: vi.fn(), getSession: vi.fn(async () => ({ data: { session: null }, error: null })) },
    from: fromMock,
    rpc: vi.fn(),
  }),
}));

async function load() {
  vi.resetModules();
  vi.stubEnv("VITE_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "public-anon-key");
  vi.stubEnv("VITE_COMPANY_SLUG", "uoa");
  return (await import("./webDatabase.js")).replacePilotDutyFromFile;
}

const FILE = "KPO_FDT.xlsx";
const xl = (date, dutyType = "flight") => ({ date, dutyType, sourceFile: FILE, source: "excel", totalFlightTime: "3:00" });
const row = (uuid, date, entry, pilot_code = "KPO") => {
  const e = { dutyType: "flight", totalFlightTime: "2:00", ...entry };
  return { uuid, pilot_code, date, duty_type: e.dutyType, entry_json: { date, ...e }, deleted_at: null };
};
const live = () => state.rows.filter((r) => !r.deleted_at && r.pilot_code === "KPO")
  .map((r) => `${r.date} ${r.duty_type} ${r.entry_json.sourceFile ? "file" : r.uuid}`).sort();

beforeEach(() => { state.rows = []; state.refuseUpdates = false; state.inserts = 0; });

describe("FDT Import and what the pilot saved", () => {
  it("replaces everything imported before, any date or file, and leaves other pilots alone", async () => {
    state.rows = [1, 2, 3, 4, 5].map((d) => row("old" + d, `2026-10-0${d}`, { sourceFile: "OLD_FDT.xlsx" }));
    state.rows.push(row("other", "2026-10-01", { sourceFile: "X" }, "WJU"));
    const res = await (await load())("kpo", [xl("2026-11-10"), xl("2026-11-13", "non_flight")]);
    expect(live()).toEqual(["2026-11-10 flight file", "2026-11-13 non_flight file"]);
    expect(state.rows.find((r) => r.uuid === "other").deleted_at).toBeNull();
    expect(res).toMatchObject({ ok: true, count: 2, removed: 5, kept: 0, from: "2026-11-10", to: "2026-11-13" });
  });

  it("a day the pilot saved is kept; a day not saved comes from the file", async () => {
    state.rows = [
      row("saved", "2026-11-10", { pilotSavedAt: "x" }),
      row("typedBefore", "2026-11-11", {}),
      row("notInFileYet", "2026-11-20", { pilotSavedAt: "x" })
    ];
    const res = await (await load())("KPO", [xl("2026-11-10"), xl("2026-11-10", "non_flight"), xl("2026-11-11"), xl("2026-11-12")]);
    expect(live()).toEqual([
      "2026-11-10 flight saved", "2026-11-10 non_flight file", "2026-11-11 flight typedBefore",
      "2026-11-12 flight file", "2026-11-20 flight notInFileYet"
    ]);
    expect(res).toMatchObject({ count: 2, removed: 0, kept: 3 });
  });

  it("a flight saved without hours, or copied by the other pilot, gives way once the file has the day", async () => {
    state.rows = [
      row("noHours", "2026-11-10", { pilotSavedAt: "x", totalFlightTime: "" }),
      row("copy", "2026-11-11", { pairCopy: { from: "WJU" } }),
      row("copySaved", "2026-11-12", { pairCopy: { from: "WJU" }, pilotSavedAt: "x" }),
      row("copyNotInFile", "2026-11-14", { pairCopy: { from: "WJU" } })
    ];
    await (await load())("KPO", [xl("2026-11-10"), xl("2026-11-11"), xl("2026-11-12")]);
    expect(live()).toEqual(["2026-11-10 flight file", "2026-11-11 flight file", "2026-11-12 flight copySaved", "2026-11-14 flight copyNotInFile"]);
  });

  it("importing the same file again changes nothing", async () => {
    state.rows = [row("saved", "2026-11-10", { pilotSavedAt: "x" })];
    const run = await load();
    await run("KPO", [xl("2026-11-10"), xl("2026-11-11")]);
    const once = live();
    await run("KPO", [xl("2026-11-10"), xl("2026-11-11")]);
    expect(live()).toEqual(once);
    expect(once).toEqual(["2026-11-10 flight saved", "2026-11-11 flight file"]);
  });

  it("writes nothing if the database refused to remove the old entries", async () => {
    state.rows = [row("a", "2026-10-01", { sourceFile: "X" }), row("b", "2026-10-02", { sourceFile: "X" })];
    state.refuseUpdates = true;
    await expect((await load())("KPO", [xl("2026-11-10")])).rejects.toThrow(/2 old Daily Duty entries for KPO could not be removed/);
    expect(state.inserts).toBe(0);
  });

  it("with a date range, removes and writes only inside it", async () => {
    state.rows = [row("in", "2026-11-05", { sourceFile: "X" }), row("out", "2026-10-05", { sourceFile: "Y" })];
    const res = await (await load())("KPO", [xl("2024-01-03"), xl("2026-11-10")], { from: "2026-11-01", to: "2026-11-30" });
    expect(live()).toEqual(["2026-10-05 flight file", "2026-11-10 flight file"]);
    expect(state.rows.find((r) => r.uuid === "out").deleted_at).toBeNull();
    expect(res).toMatchObject({ count: 1, removed: 1, limited: true });
  });
});
