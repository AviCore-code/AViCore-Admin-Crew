// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { DEFAULT_FTL_LIMITS, withFtlDefaults } from "../../utils/ftlLimits.js";

// Capt. Weera, 23 Nov 2026: a pilot unticked on Training -> Track Record (on
// leave without pay) is cut from the Dashboard - no counts, no warnings.
const limits = withFtlDefaults(DEFAULT_FTL_LIMITS);
const stats = { dt7d: 0, dt14d: 0, dt28d: 0, ft7d: 0, ft28d: 0, ft365d: 0, ft90d: 0,
  toDay90: 0, toNight90: 0, landDay90: 0, landNight90: 0, iApp180: 0 };
const row = (code, name) => ({ pilot: { code, name }, entries: [], stats, recoveryRest: { status: "ok" }, status: "warn" });

vi.mock("../../utils/statusCompute.js", async (importOriginal) => ({
  ...(await importOriginal()),
  loadAllPilotStatusRows: vi.fn(async () => ({ rows: [row("KTH", "Krittee"), row("WJU", "Weera")], limits }))
}));
vi.mock("../../services/desktopDatabase.js", async (importOriginal) => ({
  ...(await importOriginal()),
  getSetting: vi.fn(async () => null), saveSetting: vi.fn(async () => {}), getEmailConfig: vi.fn(async () => ({ enabled: false })),
  sendEmail: vi.fn(), exportLogbookPdf: vi.fn(),
  listTraining: vi.fn(async () => [
    { code: "KTH", name: "Krittee", record: { alertsOff: true, medical: "2026-01-01" } },
    { code: "WJU", name: "Weera", record: { medical: "2026-01-01" } }
  ])
}));

import Dashboard from "./Dashboard.jsx";
afterEach(cleanup);

describe("Dashboard leaves out pilots with no alerts", () => {
  it("warns about WJU but not KTH, and counts only WJU", async () => {
    const { container } = render(<Dashboard />);
    await screen.findAllByText(/WJU/);
    const text = container.textContent;
    expect(text).not.toMatch(/KTH/);
    expect(text).toMatch(/WJU — Weera: Flight Time 90D/);
  });
});
