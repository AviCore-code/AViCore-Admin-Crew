import { useEffect, useMemo, useState } from "react";
import { listExperience, loadExperience, listDutyEntriesByPilot, getSetting, saveSetting, isDemoSession } from "../../services/desktopDatabase.js";
import { DEFAULT_AIRCRAFT_TYPE } from "../../utils/aircraftType.js";
import {
  THAI_TITLES, CERTIFIER_POSITIONS, DEFAULT_CERTIFIER_POSITION, PILOT_ROLES, MIN_SECTORS, RECENCY_DAYS,
  isoOf, thaiDate, experienceTypes, letterFigures, letterValues, letterProblems
} from "../../utils/flightExperienceLetter.js";
import { buildLetterDocx, downloadBlob } from "./flightExperienceLetterDocx.js";
import "./FlightExperienceLetter.css";

// Every field but Pilot can be typed freely (lists are suggestions only).
// Reports → Flight Experience Letter: the A.5 "Certified letter from AOC for
// Flight Experiences" sent to CAAT. The admin picks the pilot and types who
// certifies it; the licence number and every hour figure come from AviCore
// (see src/utils/flightExperienceLetter.js), and the Word letter is filled
// from the company's own template so it reads exactly as before.
//
// The pilot name defaults to the English name on the pilot record; the
// certifier and any edited pilot name are remembered in the "flight_experience_letter" setting:
// per pilot code, and a list of certifiers to choose from next time.

const SETTING_KEY = "flight_experience_letter";
const today = () => isoOf(new Date());
const blankCertifier = { title: "นาย", name: "", position: DEFAULT_CERTIFIER_POSITION };

export default function FlightExperienceLetter() {
  const [pilots, setPilots] = useState([]);
  const [code, setCode] = useState("");
  const [record, setRecord] = useState(null);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState({ certifiers: [], pilotNames: {}, lastLetterNo: "" });

  const [certifier, setCertifier] = useState(blankCertifier);
  const [pilotName, setPilotName] = useState({ title: "", name: "" });
  const [letterNo, setLetterNo] = useState("");
  const [letterDate, setLetterDate] = useState(today);
  const [asOf, setAsOf] = useState(today);
  const [aircraftType, setAircraftType] = useState(DEFAULT_AIRCRAFT_TYPE);
  const [pilotRole, setPilotRole] = useState(PILOT_ROLES.Captain);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listExperience().then((list) => setPilots(list || []));
    getSetting(SETTING_KEY).then((s) => {
      const v = { certifiers: [], pilotNames: {}, lastLetterNo: "", ...(s || {}) };
      setSaved(v);
      if (v.certifiers[0]) setCertifier({ ...blankCertifier, ...v.certifiers[0] });
      setLetterNo(v.lastLetterNo || `UOA-${String(new Date().getFullYear() + 543).slice(-2)}-`);
    });
  }, []);

  useEffect(() => {
    const pilot = pilots.find((p) => p.code === code);
    setRecord(null);
    setEntries([]);
    if (!pilot) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([loadExperience(pilot.licence), listDutyEntriesByPilot(code)])
      .then(([rec, list]) => {
        if (cancelled) return;
        setRecord(rec);
        setEntries(list || []);
        const types = experienceTypes(rec);
        setAircraftType(types.includes(DEFAULT_AIRCRAFT_TYPE) || !types.length ? DEFAULT_AIRCRAFT_TYPE : types[0]);
        setPilotRole(PILOT_ROLES[rec?.profile?.position] || PILOT_ROLES.Captain);
        // English name from the pilot record for now (Capt. Weera, 17 Dec
        // 2026: "ชื่อนักบิน เอาเป็น ภาษาอังกฤษก่อน"); a name typed and saved
        // here for this pilot still wins, so a Thai one can be added later.
        setPilotName(saved.pilotNames?.[code] || { title: "", name: rec?.profile?.name || pilot.name || "" });
      })
      .catch((err) => !cancelled && setMsg(`Could not load ${code}: ${err.message}`))
      .finally(() => !cancelled && setLoading(false));
    setPilotName({ title: "", name: "" });
    return () => { cancelled = true; };
  }, [code, pilots]); // eslint-disable-line react-hooks/exhaustive-deps

  const types = useMemo(() => experienceTypes(record), [record]);
  const figures = useMemo(
    () => (record && asOf ? letterFigures(record, entries, aircraftType, asOf) : null),
    [record, entries, aircraftType, asOf]
  );
  const licence = record?.profile?.licence || "";
  const values = letterValues({ letterNo, letterDate, certifier, pilot: pilotName, licence, pilotRole, aircraftType, figures, asOf });
  const problems = record ? letterProblems({ certifier, pilot: pilotName, licence, figures }) : [];
  const fewSectors = figures && figures.recent.sectors <= MIN_SECTORS;

  function pickCertifier(name) {
    const found = saved.certifiers.find((c) => c.name === name);
    setCertifier(found ? { ...blankCertifier, ...found } : { ...certifier, name });
  }

  async function remember() {
    const certifiers = [certifier, ...saved.certifiers.filter((c) => c.name !== certifier.name)].slice(0, 10);
    const next = {
      ...saved,
      certifiers,
      pilotNames: { ...saved.pilotNames, [code]: pilotName },
      lastLetterNo: letterNo
    };
    setSaved(next);
    try { await saveSetting(SETTING_KEY, next); } catch { /* the letter still downloads */ }
  }

  async function handleWord() {
    if (isDemoSession()) { alert("Demo account — export is disabled."); return; }
    setBusy(true);
    setMsg("");
    try {
      const blob = await buildLetterDocx(values);
      const safeNo = String(letterNo || "").replace(/[^A-Za-z0-9_-]+/g, "-");
      downloadBlob(blob, `A5_Flight_Experience_Letter_${code}_${safeNo || asOf}.docx`);
      await remember();
      setMsg("Word file downloaded.");
    } catch (err) {
      setMsg(`Could not make the letter: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fel-page">
      <div className="fel-form no-print">
        <section className="fel-card">
          <div className="fel-card-title">นักบินที่ถูกรับรอง</div>
          <label>Pilot
            <select value={code} onChange={(e) => setCode(e.target.value)}>
              <option value="">— Select pilot —</option>
              {pilots.map((p) => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
            </select>
          </label>
          <label>คำนำหน้า
            <input value={pilotName.title} onChange={(e) => setPilotName({ ...pilotName, title: e.target.value })} list="fel-titles" placeholder="—" />
          </label>
          <label className="wide">ชื่อ-สกุล (จาก AviCore — แก้ได้)
            <input value={pilotName.name} onChange={(e) => setPilotName({ ...pilotName, name: e.target.value })} placeholder="Pilot name" />
          </label>
          <label className="wide">ตำแหน่งนักบิน
            <input value={pilotRole} onChange={(e) => setPilotRole(e.target.value)} list="fel-roles" />
            <datalist id="fel-roles">{[...new Set(Object.values(PILOT_ROLES))].map((r) => <option key={r} value={r} />)}</datalist>
          </label>
          <label>แบบอากาศยาน
            <input value={aircraftType} onChange={(e) => setAircraftType(e.target.value)} list="fel-types" />
            <datalist id="fel-types">{(types.length ? types : [DEFAULT_AIRCRAFT_TYPE]).map((t) => <option key={t} value={t} />)}</datalist>
          </label>
        </section>

        <section className="fel-card">
          <div className="fel-card-title">ผู้รับรอง</div>
          <label>คำนำหน้า
            <input value={certifier.title} onChange={(e) => setCertifier({ ...certifier, title: e.target.value })} list="fel-titles" />
            <datalist id="fel-titles">{THAI_TITLES.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <label className="wide">ชื่อ-สกุล
            <input value={certifier.name} onChange={(e) => pickCertifier(e.target.value)} list="fel-certifiers" placeholder="เช่น ยงยุทธ์ ลัทธปรีชา" />
            <datalist id="fel-certifiers">{saved.certifiers.map((c) => <option key={c.name} value={c.name}>{c.position}</option>)}</datalist>
          </label>
          <label className="wide">ตำแหน่ง
            <input value={certifier.position} onChange={(e) => setCertifier({ ...certifier, position: e.target.value })} list="fel-positions" />
            <datalist id="fel-positions">{CERTIFIER_POSITIONS.map((p) => <option key={p} value={p} />)}</datalist>
          </label>
        </section>

        <section className="fel-card">
          <div className="fel-card-title">หนังสือ</div>
          <label>ที่ (เลขที่หนังสือ)
            <input value={letterNo} onChange={(e) => setLetterNo(e.target.value)} />
          </label>
          <label>วันที่หนังสือ
            <input type="date" value={letterDate} onChange={(e) => setLetterDate(e.target.value)} />
          </label>
          <label>ชั่วโมงบิน ณ วันที่
            <input type="date" value={asOf} max={today()} onChange={(e) => setAsOf(e.target.value)} />
          </label>
          <div className="fel-actions">
            <button className="primary" onClick={handleWord} disabled={!record || busy || problems.length > 0}>
              {busy ? "Preparing…" : "Download Word (.docx)"}
            </button>
          </div>
        </section>
      </div>

      {msg && <div className="settings-msg no-print">{msg}</div>}
      {loading && <div className="fel-note">Loading {code}…</div>}
      {!code && <div className="fel-note">เลือกนักบินเพื่อสร้างหนังสือรับรองชั่วโมงบิน (A.5)</div>}
      {code && !loading && !record && <div className="settings-msg error">No Pilot Experience record for {code} — add it under Pilot Experience first.</div>}

      {record && figures && (
        <>
          <div className="fel-figures">
            <div><span>Licence No.</span><b>{licence || "—"}</b></div>
            <div><span>{aircraftType} total</span><b>{figures.typeTotal}</b></div>
            <div><span>Grand total</span><b>{figures.grandTotal}</b></div>
            <div><span>{RECENCY_DAYS} days on {aircraftType}</span><b>{figures.recent.hours}</b></div>
            <div className={fewSectors ? "warn" : ""}><span>Route sectors ({RECENCY_DAYS} d)</span><b>{figures.recent.sectors}</b></div>
          </div>
          <div className="fel-note">
            Pilot Experience baseline {figures.baselineDate || "—"} + Daily Duty flights up to {thaiDate(asOf)}.
            ช่วง {RECENCY_DAYS} วัน: {thaiDate(figures.window.from)} – {thaiDate(figures.window.to)}.
          </div>
          {fewSectors && (
            <div className="settings-msg error">
              หนังสือระบุ "มีจำนวนเที่ยวบินมากกว่า {MIN_SECTORS} Route Sector" แต่ข้อมูลใน AviCore ช่วง {RECENCY_DAYS} วันมี {figures.recent.sectors} sector — ตรวจสอบก่อนส่ง
            </div>
          )}
          {problems.length > 0 && <div className="settings-msg error">ยังขาด: {problems.join(" · ")}</div>}

          <LetterPreview v={values} />
        </>
      )}
    </div>
  );
}

// On-screen preview only, same wording as the Word template. The Word file is
// what gets signed and sent.
function LetterPreview({ v }) {
  const F = ({ k }) => <span className={v[k] ? "fel-var" : "fel-var empty"}>{v[k] || "……………"}</span>;
  return (
    <div className="fel-letter">
      <div className="fel-row"><span>ที่ <F k="LETTER_NO" /></span></div>
      <div className="fel-date"><F k="LETTER_DATE" /></div>
      <p>เรื่อง&nbsp;&nbsp;หนังสือรับรองชั่วโมงบินหรือประสบการณ์การปฏิบัติงาน</p>
      <p>เรียน&nbsp;&nbsp;ผู้จัดการฝ่ายมาตรฐานสถาบันฝึกอบรมและผู้ประจำหน้าที่ สำนักงานการบินพลเรือนแห่งประเทศไทย</p>
      <p className="fel-body">
        ข้าพเจ้า <F k="CERT_NAME" /> ตำแหน่ง <F k="CERT_POSITION" /> บริษัท ยูไนเต็ด ออฟชอร์ เอวิเอชั่น จำกัด ขอรับรองว่า <F k="PILOT_NAME" /> ผู้ถือใบอนุญาตนักบินพาณิชย์เอกเฮลิคอปเตอร์ เลขที่ <F k="LICENCE" /> ตำแหน่ง <F k="PILOT_ROLE" /> โดยมีชั่วโมงบินรวมทั้งหมดกับเฮลิคอปเตอร์แบบ <F k="TYPE" /> จำนวน <F k="TYPE_TOTAL" /> ชั่วโมง และชั่วโมงบินรวมทั้งหมด จำนวน <F k="GRAND_TOTAL" /> ชั่วโมง ณ วันที่ <F k="AS_OF" />
      </p>
      <p className="fel-body">
        และขอรับรองว่านักบินดังกล่าวได้ทำการบินล่าสุด ในช่วงเวลา 90 วัน ตั้งแต่วันที่ <F k="FROM" /> ถึงวันที่ <F k="TO" /> โดยมีชั่วโมงบินกับเฮลิคอปเตอร์แบบ <F k="TYPE" /> จำนวน <F k="RECENT_HOURS" /> ชั่วโมง และมีจำนวนเที่ยวบินมากกว่า 10 Route Sector
      </p>
      <p className="fel-body">
        บริษัทฯ ขอรับรองว่าข้อมูลดังกล่าวข้างต้น เป็นความจริงทุกประการ และรับรองว่าคุณสมบัติครบถ้วนตามที่กำหนดไว้ในกฎหมาย หรือกฎระเบียบ กพท. ตาม TCAR PEL Part FCL
      </p>
      <div className="fel-sign">
        <div>ขอแสดงความนับถือ</div>
        <div className="fel-sign-space" />
        <div>(<F k="CERT_SIG_NAME" />)</div>
        <div><F k="CERT_POSITION" /></div>
        <div>บริษัท ยูไนเต็ด ออฟชอร์ เอวิเอชั่น จำกัด</div>
      </div>
    </div>
  );
}
