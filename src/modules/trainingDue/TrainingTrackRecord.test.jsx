// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import TrainingTrackRecord, { trackDate, trackGroup } from "./TrainingTrackRecord.jsx";
import { computeTrainingRow, withTrainingThresholdDefaults } from "../../utils/trainingDue.js";

afterEach(cleanup);

// Capt. Weera, 23 Nov 2026: the Training Track workbook's sheet - every pilot
// x every item, due dates, yellow / red, Caution row underneath.
const TODAY = new Date(2026, 10, 23, 12);   // midday: the day count uses UTC calendar days
const thresholds = withTrainingThresholdDefaults();
const row = (code, name, record) => ({ code, name, record, computed: computeTrainingRow(record, thresholds, [], TODAY) });

describe("Training Track Record", () => {
  it("dates read like the workbook, positions group Captains before Co-pilots", () => {
    expect(trackDate(new Date(2031, 9, 26))).toBe("26-Oct-31");
    expect([trackGroup("Captain"), trackGroup("SFO"), trackGroup("FO"), trackGroup("")]).toEqual([0, 1, 1, 2]);
  });

  it("one row per pilot, coloured cells, For life, and the Caution row", () => {
    const rows = [
      row("PME", "Pornboon", { passport: "2031-10-26", medical: "2027-08-20", night: "2026-12-20", icaoEnglish: "For life" }),
      row("WJU", "Weera", { passport: "2036-07-01", medical: "2027-11-01", night: "2026-11-22", icaoEnglish: "2029-03-21" })
    ];
    const positions = new Map([["WJU", "Captain"], ["PME", "SFO"]]);
    const { container } = render(<TrainingTrackRecord rows={rows} thresholds={thresholds} disabledItems={[]} positions={positions} />);
    const bodyRows = [...container.querySelectorAll("tbody tr")];
    const labels = bodyRows.map((tr) => tr.firstChild.textContent);
    expect(labels).toEqual(["Captain (1)", "WJU", "Co-pilot (1)", "PME", "Caution"]);   // Captains first
    // Only items somebody has: Passport, Medical, Night, ICAO English.
    expect([...container.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(["Pilot ●", "Passport", "Medical", "Night (90D)", "ICAO Eng"]);
    const pme = bodyRows[3].querySelectorAll("td");
    expect(pme[0].textContent).toBe("26-Oct-31");
    expect(pme[0].className).toMatch(/ok/);
    expect(pme[2].className).toMatch(/warn/);                 // night due within 30 days
    expect(pme[3].textContent).toBe("For life");
    const wju = bodyRows[1].querySelectorAll("td");
    expect(wju[2].className).toMatch(/exc/);                  // night overdue is red on this sheet, like the workbook
    expect(computeTrainingRow(rows[1].record, thresholds, [], TODAY).perItem.night.status).toBe("warn");   // alert level stays yellow
    expect(screen.getByText("200 Days")).toBeTruthy();         // passport caution
  });

  it("an expired item is red", () => {
    const rows = [row("NSO", "Natthawat", { medical: "2026-10-09" })];
    const { container } = render(<TrainingTrackRecord rows={rows} thresholds={thresholds} disabledItems={[]} positions={new Map()} />);
    const cell = container.querySelector("tbody td.trackrec-cell");
    expect(cell.className).toMatch(/exc/);
    expect(cell.textContent).toBe("9-Oct-26");
  });

  it("click a column heading to sort by it (soonest first, again to reverse), Pilot for the usual order", () => {
    const rows = [
      row("AAA", "A", { medical: "2027-08-20" }),
      row("BBB", "B", { medical: "2026-10-09" }),     // expired
      row("CCC", "C", { medical: "2026-12-01" }),     // due soon
      row("DDD", "D", {})                             // no data
    ];
    const { container } = render(<TrainingTrackRecord rows={rows} thresholds={thresholds} disabledItems={[]} positions={new Map()} />);
    const order = () => [...container.querySelectorAll("tbody tr:not(.trackrec-group):not(.trackrec-caution) th")].map((th) => th.textContent);
    expect(order()).toEqual(["AAA", "BBB", "CCC", "DDD"]);
    fireEvent.click(screen.getByText("Medical"));
    expect(order()).toEqual(["BBB", "CCC", "AAA", "DDD"]);          // expired, soon, later; no data last
    expect(screen.getByText(/Medical/).textContent).toMatch(/▲/);
    fireEvent.click(screen.getByText(/Medical/));
    expect(order()).toEqual(["AAA", "CCC", "BBB", "DDD"]);          // reversed; no data still last
    fireEvent.click(screen.getByText(/Pilot/));
    expect(order()).toEqual(["AAA", "BBB", "CCC", "DDD"]);
  });
});

import { buildTrainingRecommendations, isItemMonitoredFor, isMonitoredInSet } from "../../utils/trainingDue.js";
import { withKeptTrainingFields } from "../../services/webDatabase.js";
import { vi } from "vitest";

// Capt. Weera, 23 Nov 2026: untick a pilot -> nothing about them warns.
describe("No alerts for a pilot (tick on Track Record)", () => {
  const expired = { medical: "2026-10-09", passport: "2026-12-01" };

  it("nothing warns: monitored checks, overall status and the recommendations (Dashboard / LINE)", () => {
    const off = { ...expired, alertsOff: true };
    expect(isItemMonitoredFor(off, "medical", [])).toBe(false);
    expect(isMonitoredInSet(off, "medical", new Set(["medical"]))).toBe(false);
    expect(computeTrainingRow(off, thresholds, [], TODAY).status).toBe("ok");
    expect(buildTrainingRecommendations({ code: "MHU", name: "M", record: off }, thresholds, [], TODAY)).toEqual([]);
    expect(buildTrainingRecommendations({ code: "NSO", name: "N", record: expired }, thresholds, [], TODAY).length).toBeGreaterThan(0);
  });

  it("the tick saves it, and the row turns grey with the dates still shown", () => {
    const toggle = vi.fn();
    const rows = [row("NSO", "N", expired), row("MHU", "M", { ...expired, alertsOff: true })];
    const { container } = render(<TrainingTrackRecord rows={rows} thresholds={thresholds} disabledItems={[]} positions={new Map()} onToggleAlerts={toggle} />);
    expect(screen.getByLabelText("Alerts for NSO").checked).toBe(true);
    expect(screen.getByLabelText("Alerts for MHU").checked).toBe(false);
    const mhuCells = [...container.querySelectorAll("tr.trackrec-off td")];
    expect(mhuCells.every((td) => /muted/.test(td.className))).toBe(true);
    expect(mhuCells.map((td) => td.textContent)).toContain("9-Oct-26");
    fireEvent.click(screen.getByLabelText("Alerts for NSO"));
    expect(toggle).toHaveBeenCalledWith(expect.objectContaining({ code: "NSO" }), true);
  });

  it("a Training Excel import keeps the tick", () => {
    expect(withKeptTrainingFields({ medical: "2027-01-01" }, { alertsOff: true, docs: { medical: "x" } }))
      .toEqual({ medical: "2027-01-01", alertsOff: true, docs: { medical: "x" } });
    expect(withKeptTrainingFields({ medical: "2027-01-01" }, { alertsOff: null })).toEqual({ medical: "2027-01-01" });
  });
});

import { ftCell } from "./TrainingTrackRecord.jsx";
// Capt. Weera, 23 Nov 2026: monitor FT >= 50h in 90 days on Track Record too.
describe("FT 90D column (customer minimum 50h)", () => {
  it("yellow when short, with the hours short; sortable", () => {
    expect(ftCell(32.5, 50)).toMatchObject({ text: "32:30", status: "warn" });
    expect(ftCell(55, 50)).toMatchObject({ text: "55:00", status: "ok" });
    expect(ftCell(null, 50).status).toBe("unknown");
    const rows = [row("AAA", "A", { medical: "2027-08-20" }), row("BBB", "B", { medical: "2027-08-20" })];
    const ft90 = new Map([["AAA", 61], ["BBB", 20.25]]);
    const { container } = render(<TrainingTrackRecord rows={rows} thresholds={thresholds} disabledItems={[]} positions={new Map()} ft90={ft90} ft90Min={50} />);
    expect(screen.getByText(/FT 90D \(≥50\)/)).toBeTruthy();
    const order = () => [...container.querySelectorAll("tbody tr:not(.trackrec-group):not(.trackrec-caution) th")].map((th) => th.textContent);
    fireEvent.click(screen.getByText(/FT 90D/));
    expect(order()).toEqual(["BBB", "AAA"]);                  // least flown first
    expect(container.querySelector("td.trackrec-ft.warn").textContent).toBe("20:15");
  });
});
