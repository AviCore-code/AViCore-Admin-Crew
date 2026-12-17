import { describe, it, expect } from "vitest";
import {
  thaiDate, recencyWindow, recentOnType, letterFigures, letterValues, fillTemplateXml, letterProblems, experienceTypes
} from "./flightExperienceLetter.js";

const record = {
  profile: { code: "WJU", name: "Weera Jantaklad", licence: "TH.FCL.0001873", position: "Captain", update: "1-Dec-2026" },
  experienceBase: {
    totals: { pic: "9000:00", picus: "0:00", sic: "1000:00", grand: "10000:00" },
    rotaryMulti: [["AW139", "4000:00", "0:00", "100:00", "4100:00"], ["S-76", "500:00", "0:00", "0:00", "500:00"]]
  }
};
const flight = (date, ft, extra = {}) => ({
  dutyType: "flight", date, totalFlightTime: ft, route: "SGZ-PLA-SGZ",
  roles: [{ role: "PIC", dayHours: ft, nightHours: "0:00" }], ...extra
});

describe("flight experience letter", () => {
  it("writes dates in Thai Buddhist Era", () => {
    expect(thaiDate("2026-12-17")).toBe("17 ธันวาคม 2569");
    expect(thaiDate("2026-09-18")).toBe("18 กันยายน 2569");
    expect(thaiDate("")).toBe("");
  });

  it("uses the same 90-day window as the template (18 Sep - 17 Dec)", () => {
    expect(recencyWindow("2026-12-17")).toEqual({ from: "2026-09-18", to: "2026-12-17" });
  });

  it("sums recent hours and sectors on the type, inside the window only", () => {
    const entries = [
      flight("2026-09-17", "5:00"),            // before the window
      flight("2026-09-18", "1:30"),
      flight("2026-12-17", "2:45"),
      flight("2026-12-18", "9:00"),            // after
      flight("2026-11-01", "3:00", { aircraftType: "S-76" }),
      { dutyType: "standby", date: "2026-11-02" }
    ];
    const r = recentOnType(entries, "AW 139", "2026-09-18", "2026-12-17");
    expect(r.hours).toBe("4:15");
    expect(r.sectors).toBe(4);
  });

  it("counts only the typed legs of a mixed-type day", () => {
    const e = flight("2026-12-01", "3:00", {
      legs: [
        { aircraftType: "AW139", route: "SGZ-PLA", dayHours: "1:00", nightHours: "0:00", role: "PIC" },
        { aircraftType: "S-76", route: "PLA-SGZ", dayHours: "2:00", nightHours: "0:00", role: "PIC" }
      ]
    });
    expect(recentOnType([e], "AW139", "2026-11-01", "2026-12-17")).toMatchObject({ hours: "1:00", sectors: 1 });
  });

  it("totals = baseline + flights after the update date, up to the as-of date", () => {
    const entries = [flight("2026-11-30", "9:00"), flight("2026-12-10", "2:00"), flight("2026-12-20", "4:00")];
    const f = letterFigures(record, entries, "AW139", "2026-12-17");
    expect(f.typeFound).toBe(true);
    expect(f.typeTotal).toBe("4102:00");
    expect(f.grandTotal).toBe("10002:00");
    expect(f.recent.hours).toBe("11:00");
  });

  it("lists the pilot's aircraft types", () => {
    expect(experienceTypes(record)).toEqual(["AW139", "S-76"]);
  });

  it("fills tokens with escaped text and leaves unknown ones visible", () => {
    const v = letterValues({
      letterNo: "UOA-26-398", letterDate: "2026-12-17", asOf: "2026-12-17", aircraftType: "AW139",
      certifier: { title: "นาย", name: "ยงยุทธ์ ลัทธปรีชา", position: "ผู้จัดการฝ่ายฝึกอบรมนักบิน" },
      pilot: { title: "", name: "Weera <J> & Co" }, licence: "TH.FCL.0001873", pilotRole: "PIC",
      figures: letterFigures(record, [], "AW139", "2026-12-17")
    });
    expect(v.CERT_NAME).toBe("นาย ยงยุทธ์ ลัทธปรีชา");
    expect(v.PILOT_NAME).toBe("Weera <J> & Co");
    expect(v.FROM).toBe("18 กันยายน 2569");
    const xml = fillTemplateXml("<w:t>{{PILOT_NAME}} {{CERT_NAME}} {{NOPE}}</w:t>", v);
    expect(xml).toBe("<w:t>Weera &lt;J&gt; &amp; Co นาย ยงยุทธ์ ลัทธปรีชา {{NOPE}}</w:t>");
  });

  it("flags what is missing", () => {
    expect(letterProblems({ certifier: { name: "", position: "x" }, pilot: { name: "A" }, licence: "L", figures: { typeFound: true } }))
      .toEqual(["ใส่ชื่อผู้รับรอง"]);
  });
});
