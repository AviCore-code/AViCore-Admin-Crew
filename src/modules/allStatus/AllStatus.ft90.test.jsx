// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { DEFAULT_FTL_LIMITS, withFtlDefaults } from "../../utils/ftlLimits.js";

// Capt. Weera, 23 Nov 2026: FT >= 50h in 90 days (customer requirement) is
// monitored on All Status, after FT 365D.
const limits = withFtlDefaults(DEFAULT_FTL_LIMITS);
const stats = (ft90d) => ({ dt7d: 0, dt14d: 0, dt28d: 0, ft7d: 0, ft28d: 0, ft365d: 100, ft90d,
  toDay90: 5, toNight90: 0, landDay90: 5, landNight90: 0, iApp180: 10 });
const row = (code, ft90d) => ({ pilot: { code, name: code }, entries: [], stats: stats(ft90d), recoveryRest: { status: "ok" }, status: "ok" });

vi.mock("../../utils/statusCompute.js", async (importOriginal) => ({
  ...(await importOriginal()),
  loadAllPilotStatusRows: vi.fn(async () => ({ rows: [row("AAA", 32.5), row("BBB", 61), row("CCC", 0)], limits }))
}));
vi.mock("../../services/desktopDatabase.js", async (importOriginal) => ({
  ...(await importOriginal()), getSetting: vi.fn(async () => null), exportLogbookPdf: vi.fn(),
  listTraining: vi.fn(async () => [{ code: "AAA", record: {} }, { code: "CCC", record: { alertsOff: true } }])
}));

import AllStatus from "./AllStatus.jsx";
afterEach(cleanup);

describe("All Status: FT 90D minimum", () => {
  it("has an FT 90D column after FT 365D, yellow when under 50h", async () => {
    const { container } = render(<AllStatus />);
    await screen.findByText(/AAA/);
    const heads = [...container.querySelectorAll(".allstatus-head span")].map((s) => s.textContent);
    expect(heads.indexOf("FT 90D (≥)")).toBe(heads.indexOf("FT 365D") + 1);
    const cells = [...container.querySelectorAll(".allstatus-row-btn")].map((b) => b.children[9]);
    expect(cells[0].textContent).toBe("32:30 / ≥50:00");
    expect(cells[0].className).toMatch(/warn/);
    expect(cells[1].className).toMatch(/ok/);
  });

  it("hides pilots unticked on Training -> Track Record, and says who", async () => {
    const { container } = render(<AllStatus />);
    await screen.findByText(/AAA/);
    await screen.findByText(/Not shown \(no alerts/);
    const names = [...container.querySelectorAll(".allstatus-name")].map((n) => n.textContent);
    expect(names).toEqual(["AAA — AAA", "BBB — BBB"]);
    expect(screen.getByText(/Not shown/).textContent).toMatch(/CCC$/);
  });
});
