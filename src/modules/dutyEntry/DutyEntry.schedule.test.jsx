// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";
import { todayIso } from "../../utils/dateKeys.js";

const state = vi.hoisted(() => ({ entries: {}, schedule: null }));
const db = vi.hoisted(() => ({
  listExperience: vi.fn(async () => [{ code: "WJU", name: "Weera", position: "Captain" }, { code: "KCH", name: "K", position: "Captain" }, { code: "NSO", name: "N", position: "FO" }]),
  addDutyEntry: vi.fn(async () => {}),
  listDutyEntriesByPilot: vi.fn(async (c) => state.entries[c] || []),
  deleteDutyEntry: vi.fn(async () => {}),
  updateDutyEntry: vi.fn(async () => {}),
  getSetting: vi.fn(async (k) => (k === "daily_flight_schedule" ? state.schedule : null)),
  getPreferredPilotCode: vi.fn(async () => "WJU"),
  isSinglePilotDevice: vi.fn(() => false),
  isDemoSession: vi.fn(() => false),
}));
vi.mock("../../services/desktopDatabase.js", () => db);
vi.mock("../../utils/uiSound.js", () => ({ playOk() {}, playError() {}, playClick() {} }));
vi.mock("../../utils/clickSound.js", () => ({ playOk() {}, playError() {}, playClick() {} }));
import DutyEntry from "./DutyEntry.jsx";
import { runBeforeLogout } from "../../web/idleLogout.js";

const today = todayIso();
beforeEach(() => {
  cleanup(); localStorage.clear(); Object.values(db).forEach((f) => f.mockClear());
  window.alert = vi.fn(); Element.prototype.scrollIntoView = vi.fn();
  state.entries = {};
  state.schedule = { days: [{ date: today, flights: [
    { no: "UN03", registration: "HS-UOM", route: "VTSH-CPOC-VTSH", dep: "10:00", arr: "12:15", rs: "KCH", ls: "WJU" },
    { no: "UN01", registration: "HS-UOL", route: "VTSH-PLLQ2//-VTSH", dep: "06:30", arr: "08:55", rs: "WJU", ls: "NSO" },
    { no: "UN02", registration: "HS-UOA", route: "VTSH-BQP-VTSH", dep: "07:00", arr: "09:00", rs: "KCH", ls: "NSO" }
  ] }] };
});
const note = () => screen.queryByText(/From the Daily Flight Schedule/);
const val = (l) => screen.getByLabelText(l).value;

describe("Daily Duty - defaults from the Daily Flight Schedule", () => {
  it("fills this pilot's flights, saves nothing until Save Entry", async () => {
    const { container } = render(<DutyEntry />);
    await waitFor(() => expect(note()).toBeTruthy());
    expect([val("Flight 1 registration"), val("Flight 1 route"), val("Flight 1 role")]).toEqual(["HS-UOL", "VTSH-PLLQ2//-VTSH", "PIC"]);
    expect([val("Flight 2 registration"), val("Flight 2 route"), val("Flight 2 role")]).toEqual(["HS-UOM", "VTSH-CPOC-VTSH", "SIC"]);
    const seats = [...container.querySelectorAll(".duty-legs-row")].map((r) => [...r.querySelectorAll(".pilot-picker input")].map((x) => x.value).join("/"));
    expect(seats).toEqual(["WJU/NSO", "KCH/WJU"]);
    expect(db.addDutyEntry).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Save Entry"));
    await waitFor(() => expect(db.addDutyEntry).toHaveBeenCalledTimes(1));
    expect(db.addDutyEntry.mock.calls[0][0]).toMatchObject({ pilotCode: "WJU", date: today, schDep: "06:30", stop: "12:15", flightsPerDay: "2", registration: "HS-UOL", route: "VTSH-PLLQ2//-VTSH/VTSH-CPOC-VTSH" });
  });

  it("a day already logged (by the pilot or the FDT file) is never filled", async () => {
    state.entries = { WJU: [{ id: 1, dutyType: "flight", date: today, schDep: "06:00", stop: "08:00", legs: [] }] };
    render(<DutyEntry />);
    await waitFor(() => expect(screen.getAllByText("Edit").length).toBe(1));
    expect(note()).toBeNull();
    expect(screen.getByText(/How many flights today/)).toBeTruthy();
  });

  it("another pilot gets their own flights; a pilot not on the schedule an empty form", async () => {
    render(<DutyEntry />);
    await waitFor(() => expect(note()).toBeTruthy());
    const pick = (c) => fireEvent.change(screen.getByDisplayValue(/ — (Weera|K|N)$/), { target: { value: c } });
    pick("NSO");
    await waitFor(() => expect(val("Flight 2 registration")).toBe("HS-UOA"));
    state.schedule.days[0].flights = state.schedule.days[0].flights.filter((f) => f.rs !== "KCH");
    cleanup();
    db.getPreferredPilotCode.mockResolvedValueOnce("KCH");
    render(<DutyEntry />);
    await waitFor(() => expect(db.listDutyEntriesByPilot).toHaveBeenLastCalledWith("KCH"));
    await waitFor(() => expect(screen.getByText(/How many flights today/)).toBeTruthy());
    expect(note()).toBeNull();
  });

  it("typed values are kept, Clear empties the day and the schedule can be used again", async () => {
    render(<DutyEntry />);
    await waitFor(() => expect(note()).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Flight 1 route"), { target: { value: "VTSH-AQP-VTSH" } });
    expect(val("Flight 1 route")).toBe("VTSH-AQP-VTSH");
    fireEvent.click(screen.getByText("Clear"));
    await waitFor(() => expect(screen.getByText(/How many flights today/)).toBeTruthy());
    fireEvent.click(screen.getByText("Use Daily Flight Schedule"));
    await waitFor(() => expect(val("Flight 1 route")).toBe("VTSH-PLLQ2//-VTSH"));
  });

  it("an untouched default is not kept as a typed draft at automatic sign-out", async () => {
    render(<DutyEntry />);
    await waitFor(() => expect(note()).toBeTruthy());
    await runBeforeLogout("idle");
    expect(Object.keys(localStorage).filter((k) => k.startsWith("avicore_idle_draft"))).toEqual([]);
    fireEvent.change(screen.getByLabelText("Flight 1 Day"), { target: { value: "2:00" } });
    await runBeforeLogout("idle");
    expect(Object.keys(localStorage).filter((k) => k.startsWith("avicore_idle_draft")).length).toBe(1);
  });
  it("does not count the planned flight while a Non-Flight Duty is entered", async () => {
    render(<DutyEntry />);
    await waitFor(() => expect(note()).toBeTruthy());
    fireEvent.click(screen.getByText("Non-Flight Duty"));
    expect(screen.getByText("No duty logged yet for this date")).toBeTruthy();
  });
  it("opens on the day asked for, and correcting an FDT row makes it the pilot's own", async () => {
    state.entries = { WJU: [{ id: 7, dutyType: "flight", date: today, schDep: "06:00", stop: "08:00", sourceFile: "WJU_FDT.xlsx", source: "excel", legs: [{ registration: "HS-UOL", rs: "WJU", ls: "NSO", dayHours: "1:30" }] }] };
    state.schedule.days.push({ ...state.schedule.days[0], date: "2026-01-02" });
    render(<DutyEntry initialDate="2026-01-02" />);
    await waitFor(() => expect(note()).toBeTruthy());
    fireEvent.click(screen.getByText("Clear"));
    fireEvent.click(await screen.findByText("Edit"));
    fireEvent.click(await screen.findByText(/^(Save|Update)( Entry| Changes)?$/));
    await waitFor(() => expect(db.updateDutyEntry).toHaveBeenCalled());
    const saved = db.updateDutyEntry.mock.calls[0][2];
    expect(saved.pilotSavedAt).toBeTruthy();
    expect([saved.sourceFile, saved.source]).toEqual([undefined, undefined]);
  });
  it("nothing today but flying tomorrow: offers that day and fills it", async () => {
    const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1);
    state.schedule.days[0].date = d.toISOString().slice(0, 10);
    render(<DutyEntry />);
    fireEvent.click(await screen.findByText(/· 2 flights$/));
    await waitFor(() => expect(val("Flight 1 registration")).toBe("HS-UOL"));
    expect(note()).toBeTruthy();
  });
});
