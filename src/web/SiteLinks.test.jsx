// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import SiteLinks, { SITE_LINKS } from "./SiteLinks.jsx";
import AdminLoginShell from "./AdminLoginShell.jsx";
import CrewLoginShell from "./CrewLoginShell.jsx";

afterEach(cleanup);

describe("site links: new avicore.pro address + Firebase address", () => {
  it("admin shows avicore.pro/admin first, then avicore-admin.web.app", () => {
    render(<SiteLinks app="admin" />);
    const links = screen.getAllByRole("link").filter((a) => !a.href.startsWith("mailto:"));
    expect(links.map((a) => a.textContent)).toEqual(["avicore.pro/admin", "avicore-admin.web.app"]);
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["https://avicore.pro/admin/", "https://avicore-admin.web.app/"]);
  });

  it("crew shows avicore.pro/crew and avicore-crew.web.app", () => {
    expect(SITE_LINKS.crew.map((l) => l.href)).toEqual(["https://avicore.pro/crew/", "https://avicore-crew.web.app/"]);
  });

  it("both sign-in screens carry their own pair", () => {
    render(<AdminLoginShell><div /></AdminLoginShell>);
    expect(screen.getByText("avicore.pro/admin")).toBeTruthy();
    cleanup();
    render(<CrewLoginShell><div /></CrewLoginShell>);
    expect(screen.getByText("avicore-crew.web.app")).toBeTruthy();
  });

  it("carries the copyright line with the email", () => {
    render(<SiteLinks app="crew" />);
    expect(screen.getByText(/Copyright 2026 @ Capt\.Weera Juntaklud/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "wjuntaklud@gmail.com" }).getAttribute("href")).toBe("mailto:wjuntaklud@gmail.com");
  });
});
