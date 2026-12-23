// A.5 Certified letter from the AOC for Flight Experience (CAAT, TCAR PEL
// Part FCL) - Reports → "Flight Experience Letter".
//
// 23 Dec 2026 (Capt. Weera): the body now follows CAAT's form "หนังสือรับรอง
// ประสบการณ์การปฏิบัติการบิน (สำหรับการขอรับการทดสอบความเชี่ยวชาญ Licence
// Proficiency Check)" - licence type / expiry, language level / expiry, hours
// on type and a table of the last 10 flights - on the company's own UOA
// letterhead (header and footer unchanged). The template is rebuilt by
// scripts/a5-template/build_a5_template.py.
//
// Capt. Weera supplied the Word letter the company sends to CAAT; the text in
// red was what changes per letter. That letter is kept as a template
// (src/modules/statistics/templates/aoc-flight-experience-letter.docx) with
// each red field replaced by a {{TOKEN}}, and this file works out the values:
// the certifier and the pilot's Thai name are typed in by the admin, every
// figure comes from AviCore (Pilot Experience baseline + Daily Duty).
//
// The figures use the same rules as Pilot Experience Summary
// (experienceCombine.js), cut off at the "as of" date, so the letter and the
// summary page agree when both are taken on the same day.

import { combineExperience, combineAircraftRows, parseUpdateDate, decimalToHHMM } from "./experienceCombine.js";
import { normalizeAircraftRow } from "./timeMath.js";
import { entryAircraftType, normalizeType } from "./aircraftType.js";
import { countSectors } from "./fatigueMonitor.js";

export const RECENCY_DAYS = 90;
// The letter says "มีจำนวนเที่ยวบินมากกว่า 10 Route Sector" as fixed text.
export const MIN_SECTORS = 10;

export const COMPANY_TH = "ยูไนเต็ด ออฟชอร์ เอวิเอชั่น จำกัด";
export const LAST_FLIGHTS = 10;
export const DEFAULT_LICENCE_TYPE = "ATPL(H)";
export const DEFAULT_CERT_DEPT = "ฝ่ายปฏิบัติการบิน";

export const THAI_TITLES = ["นาย", "นาง", "นางสาว", "ร.ต.อ.", "น.ต.", "น.อ.", "พล.อ.ต."];
export const CERTIFIER_POSITIONS = ["ผู้จัดการฝ่ายฝึกอบรมนักบิน", "หัวหน้านักบิน", "ผู้จัดการฝ่ายปฏิบัติการบิน"];
export const DEFAULT_CERTIFIER_POSITION = CERTIFIER_POSITIONS[0];
export const PILOT_ROLES = {
  Captain: "นักบินผู้ควบคุมอากาศยาน (PIC)",
  SFO: "นักบินผู้ช่วย (Co-pilot)",
  FO: "นักบินผู้ช่วย (Co-pilot)"
};

const THAI_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

const pad = (n) => String(n).padStart(2, "0");
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function isoAddDays(iso, n) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return isoOf(d);
}

// "2026-12-23" -> { day: "23", month: "ธันวาคม", year: "2569" } for the
// form's "วันที่ … เดือน … พ.ศ. …" line.
export function thaiDateParts(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { day: "", month: "", year: "" };
  return { day: String(Number(m[3])), month: THAI_MONTHS[Number(m[2]) - 1], year: String(Number(m[1]) + 543) };
}

// "2026-12-17" -> "17/12/2569", for the flights table.
export function thaiShortDate(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${Number(m[1]) + 543}` : "";
}

// A Training-record value (ISO date, Date, "For life") as the letter writes it.
export function expiryText(v) {
  if (!v) return "";
  if (v instanceof Date && !isNaN(v)) return thaiDate(isoOf(v));
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return thaiDate(s.slice(0, 10));
  return s;
}

// "2026-12-17" -> "17 ธันวาคม 2569" (Buddhist Era), as written in the letter.
export function thaiDate(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  return `${Number(m[3])} ${THAI_MONTHS[Number(m[2]) - 1]} ${Number(m[1]) + 543}`;
}

// The 90-day window the template used: 18 Sep 2569 - 17 Dec 2569 for a
// letter as of 17 Dec, i.e. the start is the as-of date minus 90 days.
export function recencyWindow(asOfIso) {
  return { from: isoAddDays(asOfIso, -RECENCY_DAYS), to: asOfIso };
}

const toMin = (s) => {
  const [h, m] = String(s || "").split(":");
  return (parseInt(h, 10) || 0) * 60 + (parseInt(m, 10) || 0);
};
export const minToHhmm = (min) => `${Math.floor(min / 60)}:${pad(Math.round(min % 60))}`;

// Flight minutes on one aircraft type in one entry. Daily Duty entries with
// typed flights count only those flights; anything else (FDT imports) counts
// whole under its type (entryAircraftType - the company's type when unset).
function entryMinutesOnType(entry, type) {
  const typedLegs = (entry?.legs || []).filter((l) => l?.aircraftType);
  if (typedLegs.length) {
    return typedLegs
      .filter((l) => normalizeType(l.aircraftType) === type)
      .reduce((s, l) => s + toMin(l.dayHours) + toMin(l.nightHours), 0);
  }
  return normalizeType(entryAircraftType(entry)) === type ? toMin(entry.totalFlightTime) : 0;
}

function entrySectorsOnType(entry, type) {
  const legs = (entry?.legs || []).filter((l) => !l?.aircraftType || normalizeType(l.aircraftType) === type);
  const fromLegs = legs.reduce((s, l) => s + countSectors(l?.route), 0);
  if (fromLegs) return fromLegs;
  if (normalizeType(entryAircraftType(entry)) !== type) return 0;
  // No route written down: one flight is at least one sector.
  return countSectors(entry.route) || Math.max(1, (entry.legs || []).length);
}

// Flight time and sectors on `aircraftType` for flights dated from..to inclusive.
export function recentOnType(entries, aircraftType, from, to) {
  const type = normalizeType(aircraftType);
  let minutes = 0, sectors = 0, flights = 0;
  for (const e of entries || []) {
    if (e?.dutyType !== "flight" || !e.date || e.date < from || e.date > to) continue;
    const m = entryMinutesOnType(e, type);
    if (!m) continue;
    minutes += m;
    sectors += entrySectorsOnType(e, type);
    flights += 1;
  }
  return { minutes, hours: minToHhmm(minutes), sectors, flights };
}

// The last `n` flights up to the as-of date for the form's table, newest
// first. A Daily Duty entry with flights typed in (legs) gives one row per
// flight, with that flight's role, route, hours and aircraft type; an older
// entry without legs is one row from the entry itself. With `aircraftType`
// set, only flights on that type are listed (the LPC is for one type).
export function lastFlights(entries, aircraftType, asOfIso, n = LAST_FLIGHTS) {
  const type = aircraftType ? normalizeType(aircraftType) : null;
  const rows = [];
  for (const e of entries || []) {
    if (e?.dutyType !== "flight" || !e.date || (asOfIso && e.date > asOfIso)) continue;
    const legs = (e.legs || []).filter(Boolean);
    if (legs.length) {
      legs.forEach((l, i) => {
        const t = l.aircraftType || entryAircraftType(e);
        if (type && normalizeType(t) !== type) return;
        const min = toMin(l.dayHours) + toMin(l.nightHours);
        rows.push({ date: e.date, order: i, role: l.role || e.roles?.[0]?.role || "",
          route: l.route || "", minutes: min || (legs.length === 1 ? toMin(e.totalFlightTime) : 0), type: t });
      });
    } else {
      const t = entryAircraftType(e);
      if (type && normalizeType(t) !== type) continue;
      rows.push({ date: e.date, order: 0, role: e.roles?.[0]?.role || "", route: e.route || "",
        minutes: toMin(e.totalFlightTime), type: t });
    }
  }
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.order - a.order);
  return rows.slice(0, n).map((r) => ({ ...r, hours: minToHhmm(r.minutes) }));
}

// Aircraft types the pilot has a baseline row for (rotary first), for the picker.
export function experienceTypes(record) {
  const groups = ["rotaryMulti", "rotarySingle", "fixedMulti", "fixedSingle"];
  const seen = new Set();
  const out = [];
  for (const g of groups) {
    for (const row of record?.experienceBase?.[g] || []) {
      const t = String(normalizeAircraftRow(row)[0] || "").trim();
      if (t && !seen.has(normalizeType(t))) { seen.add(normalizeType(t)); out.push(t); }
    }
  }
  return out;
}

// Every figure the letter states, for one pilot as of one date.
export function letterFigures(record, entries, aircraftType, asOfIso) {
  const upTo = (entries || []).filter((e) => !e?.date || e.date <= asOfIso);
  const combined = combineExperience(record, upTo);
  const updateDate = parseUpdateDate(record?.profile?.update);
  const type = normalizeType(aircraftType);
  let typeTotal = 0;
  let typeFound = false;
  for (const g of ["rotarySingle", "rotaryMulti", "fixedSingle", "fixedMulti"]) {
    const rows = (record?.experienceBase?.[g] || []).map(normalizeAircraftRow);
    for (const c of combineAircraftRows(rows, upTo, updateDate)) {
      if (normalizeType(c.row[0]) === type) { typeTotal += c.totalDecimal; typeFound = true; }
    }
  }
  const period = recencyWindow(asOfIso);
  return {
    typeFound,
    typeTotal: decimalToHHMM(typeTotal),
    grandTotal: decimalToHHMM(combined.current.grand),
    baselineDate: record?.profile?.update || "",
    window: period,
    recent: recentOnType(upTo, aircraftType, period.from, period.to)
  };
}

const joinName = (title, name) => [String(title || "").trim(), String(name || "").trim()].filter(Boolean).join(" ");

// {{TOKEN}} -> text, for the template. Every value is plain text.
export function letterValues({ letterNo, letterDate, certifier, pilot, licence, pilotRole, aircraftType, figures, asOf,
  licenceType, licenceExpiry, elpLevel, elpExpiry, flights }) {
  const certName = joinName(certifier?.title, certifier?.name);
  const d = thaiDateParts(letterDate);
  const rows = {};
  for (let i = 0; i < LAST_FLIGHTS; i++) {
    const f = (flights || [])[i];
    rows[`F${i + 1}_ROLE`] = f?.role || "";
    rows[`F${i + 1}_ROUTE`] = f?.route || "";
    rows[`F${i + 1}_HOURS`] = f ? f.hours : "";
    rows[`F${i + 1}_DATE`] = f ? thaiShortDate(f.date) : "";
    rows[`F${i + 1}_TYPE`] = f?.type || "";
  }
  return {
    DAY: d.day,
    MONTH: d.month,
    YEAR_BE: d.year,
    CERT_DEPT: certifier?.department || "",
    COMPANY: COMPANY_TH,
    LICENCE_TYPE: licenceType || "",
    LICENCE_EXPIRY: licenceExpiry || "",
    ELP_LEVEL: elpLevel || "",
    ELP_EXPIRY: elpExpiry || "",
    ...rows,
    LETTER_NO: letterNo || "",
    LETTER_DATE: thaiDate(letterDate),
    CERT_NAME: certName,
    CERT_SIG_NAME: certName,
    CERT_POSITION: certifier?.position || "",
    PILOT_NAME: joinName(pilot?.title, pilot?.name),
    LICENCE: licence || "",
    PILOT_ROLE: pilotRole || "",
    TYPE: aircraftType || "",
    TYPE_TOTAL: figures?.typeTotal || "",
    GRAND_TOTAL: figures?.grandTotal || "",
    AS_OF: thaiDate(asOf),
    FROM: thaiDate(figures?.window?.from),
    TO: thaiDate(figures?.window?.to),
    RECENT_HOURS: figures?.recent?.hours || ""
  };
}

const xmlEscape = (s) => String(s ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Fills a WordprocessingML part. Unknown tokens are left as they are, so a
// missing value is visible in the letter rather than silently blank.
export function fillTemplateXml(xml, values) {
  return String(xml).replace(/\{\{([A-Z0-9_]+)\}\}/g, (all, key) =>
    Object.prototype.hasOwnProperty.call(values, key) ? xmlEscape(values[key]) : all);
}

// Things to fix before the letter goes out. Empty = ready.
export function letterProblems({ certifier, pilot, licence, figures, licenceExpiry, elpLevel, elpExpiry, flights }) {
  const out = [];
  if (!String(certifier?.department || "").trim()) out.push("ใส่หน่วยงานผู้รับรอง");
  if (!String(certifier?.name || "").trim()) out.push("ใส่ชื่อผู้รับรอง");
  if (!String(certifier?.position || "").trim()) out.push("ใส่ตำแหน่งผู้รับรอง");
  if (!String(pilot?.name || "").trim()) out.push("ใส่ชื่อนักบิน");
  if (!String(licence || "").trim()) out.push("ไม่มีเลขที่ใบอนุญาตใน Pilot Experience");
  if (figures && !figures.typeFound) out.push("ไม่มีแบบอากาศยานนี้ใน Pilot Experience ของนักบิน");
  if (licenceExpiry !== undefined && !String(licenceExpiry || "").trim()) out.push("ใส่วันหมดอายุใบอนุญาต");
  if (elpLevel !== undefined && !String(elpLevel || "").trim()) out.push("ใส่ระดับความสามารถทางภาษา");
  if (elpExpiry !== undefined && !String(elpExpiry || "").trim()) out.push("ใส่วันหมดอายุความสามารถทางภาษา");
  return out;
}
