// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { Bar, CurrencySection, GaugeOverview } from "./StatusDisplay.jsx";
import { setOwnStatusStyle, getStatusDisplayStyle, gaugeTick, saveCompanyStatusStyle, refreshCompanyStatusStyle, _resetStatusStyleFetch } from "../utils/statusDisplayStyle.js";
import { getSetting } from "../services/desktopDatabase.js";
const setStatusDisplayStyle = setOwnStatusStyle;

const limits = { takeoffLandingMin90d: 3, iappMin180d: 5, ifrMin180d: 3, ft90dMin: 50 };
const stats = { toDay90: 50, toNight90: 1, landDay90: 63, landNight90: 1, iApp180: 3, ifr180: 10.5, ft90d: 105.08 };

beforeEach(() => { localStorage.clear(); _resetStatusStyleFetch(); });
afterEach(cleanup);

describe("status display style: bars or gauges", () => {
  it("defaults to the original horizontal bars", () => {
    expect(getStatusDisplayStyle()).toBe("bar");
    const { container } = render(<Bar label="DT 14D" value={26.78} limit={{ warn: 99, max: 110 }} />);
    expect(container.querySelector(".mystatus-bar-track")).toBeTruthy();
    expect(container.querySelector(".mystatus-gauge")).toBeNull();
  });

  it("switching to gauges redraws without a reload and is remembered", () => {
    const { container } = render(<Bar label="DT 14D" value={26.78} limit={{ warn: 99, max: 110 }} />);
    act(() => setStatusDisplayStyle("gauge"));
    expect(container.querySelector(".mystatus-gauge")).toBeTruthy();
    expect(container.querySelector(".mystatus-bar-track")).toBeNull();
    expect(screen.getByText("26:47")).toBeTruthy();
    expect(screen.getByText("/ 110:00")).toBeTruthy();
    expect(localStorage.getItem("avicore_status_display_own")).toBe("gauge");
    expect(container.querySelector(".mystatus-gauge-fill").getAttribute("stroke-dasharray")).toMatch(/^24\.3\d* 100$/);
  });

  it("T/O, L/D and I.APP become gauges too, below-minimum in amber", () => {
    setStatusDisplayStyle("gauge");
    const { container } = render(<CurrencySection stats={stats} limits={limits} />);
    expect(container.querySelectorAll(".mystatus-gauge")).toHaveLength(5);
    const iapp = screen.getByRole("img", { name: /I\.APP \(180D\): 3/ });
    expect(iapp.querySelector(".mystatus-gauge-fill").classList.contains("warn")).toBe(true);
    expect(screen.getByRole("img", { name: /T\/O \(90D\): 51/ }).querySelector(".mystatus-gauge-fill").classList.contains("ok")).toBe(true);
  });

  it("an unknown saved value falls back to bars", () => {
    localStorage.setItem("avicore_status_display_own", "pie");
    expect(getStatusDisplayStyle()).toBe("bar");
  });

  it("ticks sit on the dial between its two ends", () => {
    const a = gaugeTick(0).outer, b = gaugeTick(1).outer, m = gaugeTick(0.5).outer;
    expect(a[1]).toBeCloseTo(b[1], 6);                 // ends level
    expect(m[1]).toBeLessThan(a[1]);                    // middle at the top
  });

  it("Admin's company style is the Crew default; an own pick overrides; 'Admin default' follows again", async () => {
    await saveCompanyStatusStyle("gauge");
    expect(await getSetting("status_display_style")).toBe("gauge");
    expect(getStatusDisplayStyle()).toBe("gauge");          // crew with no own pick follows Admin
    setOwnStatusStyle("bar");
    expect(getStatusDisplayStyle()).toBe("bar");            // own pick wins
    setOwnStatusStyle(null);
    expect(getStatusDisplayStyle()).toBe("gauge");          // back to Admin default
  });

  it("a crew device picks up Admin's style from the server and redraws", async () => {
    const { container } = render(<Bar label="DT 7D" value={10} limit={{ warn: 54, max: 60 }} />);
    expect(container.querySelector(".mystatus-gauge")).toBeNull();
    localStorage.setItem("appSetting_status_display_style", JSON.stringify("gauge")); // Admin saved it elsewhere
    await act(async () => { await refreshCompanyStatusStyle(); });
    expect(container.querySelector(".mystatus-gauge")).toBeTruthy();
  });

  it("the old 1.0.420 per-browser pick no longer overrides Admin", () => {
    localStorage.setItem("avicore_status_display", "gauge");
    expect(getStatusDisplayStyle()).toBe("bar");
  });

  it("gauge overview: one row of 12 dials in All Status column order, tinted per group", () => {
    const lim = { ...limits, recoveryRestCycleMaxHours: 168, recoveryRestCycleWarnHours: 132,
      dt7d: { warn: 54, max: 60 }, dt14d: { warn: 99, max: 110 }, dt28d: { warn: 171, max: 190 },
      ft7d: { warn: 30.6, max: 34 }, ft28d: { warn: 99, max: 110 }, ft365d: { warn: 900, max: 1000 } };
    const st = { ...stats, dt7d: 0, dt14d: 26.78, dt28d: 49.82, ft7d: 31.5, ft28d: 28.97, ft365d: 1012.25 };
    const { container } = render(<GaugeOverview stats={st} limits={lim} recoveryRest={{ hoursSinceLastRest: 61.5, ongoing: false, status: "ok" }} />);
    const dials = [...container.querySelectorAll(".mystatus-strip > .mystatus-gauge")];
    expect(dials.map((d) => d.getAttribute("aria-label").split(":")[0])).toEqual(
      ["168H CYCLE", "DT 7D", "DT 14D", "DT 28D", "FT 7D", "FT 28D", "FT 365D", "FT 90D", "T/O 90D", "L/D 90D", "I.APP 180D", "IFR 180D"]);
    expect(dials.map((d) => [...d.classList].find((c) => c.startsWith("g-")))).toEqual(
      ["g-cyc", "g-dt", "g-dt", "g-dt", "g-ft", "g-ft", "g-ft", "g-cur", "g-cur", "g-cur", "g-cur", "g-cur"]);
    expect(dials[6].querySelector(".mystatus-gauge-fill").classList.contains("exc")).toBe(true);   // FT 365D over
    expect(dials[10].querySelector(".mystatus-gauge-fill").classList.contains("warn")).toBe(true); // I.APP below min
  });
});
