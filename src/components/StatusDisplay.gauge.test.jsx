// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { Bar, CurrencySection } from "./StatusDisplay.jsx";
import { setStatusDisplayStyle, getStatusDisplayStyle, gaugeTick } from "../utils/statusDisplayStyle.js";

const limits = { takeoffLandingMin90d: 3, iappMin180d: 5, ifrMin180d: 3, ft90dMin: 50 };
const stats = { toDay90: 50, toNight90: 1, landDay90: 63, landNight90: 1, iApp180: 3, ifr180: 10.5, ft90d: 105.08 };

beforeEach(() => { localStorage.clear(); });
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
    expect(localStorage.getItem("avicore_status_display")).toBe("gauge");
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
    localStorage.setItem("avicore_status_display", "pie");
    expect(getStatusDisplayStyle()).toBe("bar");
  });

  it("ticks sit on the dial between its two ends", () => {
    const a = gaugeTick(0).outer, b = gaugeTick(1).outer, m = gaugeTick(0.5).outer;
    expect(a[1]).toBeCloseTo(b[1], 6);                 // ends level
    expect(m[1]).toBeLessThan(a[1]);                    // middle at the top
  });
});
