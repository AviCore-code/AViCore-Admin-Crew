import { useEffect, useMemo, useState } from "react";
import { listExperience, loadExperience, listDutyEntriesByPilot, listTraining, getSetting, saveSetting, isDemoSession } from "../../services/desktopDatabase.js";
import { DEFAULT_AIRCRAFT_TYPE } from "../../utils/aircraftType.js";
import {
  THAI_TITLES, CERTIFIER_POSITIONS, DEFAULT_CERTIFIER_POSITION, LAST_FLIGHTS, DEFAULT_LICENCE_TYPE, DEFAULT_CERT_DEPT,
  isoOf, thaiDate, expiryText, experienceTypes, letterFigures, letterValues, letterProblems, lastFlights
} from "../../utils/flightExperienceLetter.js";
import { buildLetterDocx, downloadBlob } from "./flightExperienceLetterDocx.js";
import "./FlightExperienceLetter.css";

// Reports → Flight Experience Letter (A.5). Since 23 Dec 2026 the letter is
// CAAT's "หนังสือรับรองประสบการณ์การปฏิบัติการบิน (สำหรับการขอรับการทดสอบความ
// เชี่ยวชาญ Licence Proficiency Check)" on the UOA letterhead. The admin picks
// the pilot; AviCore fills in the licence number, hours on type and the last
// 10 flights (Daily Duty), and the licence / ICAO English expiry from the
// pilot's Training record. Every field can still be typed over.
//
// Remembered in the "flight_experience_letter" setting: the certifiers typed
// before, and per pilot code the name, licence type and language level.

const SETTING_KEY = "flight_experience_letter";
const LANG_LEVELS = ["4", "5", "6"];
const LICENCE_TYPES = ["ATPL(H)", "CPL(H)", "MPL", "ATPL(A)", "CPL(A)"];
const today = () => isoOf(new Date());
const blankCertifier = { title: "นาย", name: "", position: DEFAULT_CERTIFIER_POSITION, department: DEFAULT_CERT_DEPT };

export default function FlightExperienceLetter() {
  const [pilots, setPilots] = useState([]);
  const [code, setCode] = useState("");
  const [record, setRecord] = useState(null);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState({ certifiers: [], pilotNames: {}, pilotInfo: {} });

  const [certifier, setCertifier] = useState(blankCertifier);
  const [pilotName, setPilotName] = useState({ title: "", name: "" });
  const [letterDate, setLetterDate] = useState(today);
  const [asOf, setAsOf] = useState(today);
  const [aircraftType, setAircraftType] = useState(DEFAULT_AIRCRAFT_TYPE);
  const [licenceType, setLicenceType] = useState(DEFAULT_LICENCE_TYPE);
  const [licenceExpiry, setLicenceExpiry] = useState("");
  const [elpLevel, setElpLevel] = useState("");
  const [elpExpiry, setElpExpiry] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listExperience().then((list) => setPilots(list || []));
    getSetting(SETTING_KEY).then((s) => {
      const v = { certifiers: [], pilotNames: {}, pilotInfo: {}, ...(s || {}) };
      setSaved(v);
      if (v.certifiers[0]) setCertifier({ ...blankCertifier, ...v.certifiers[0] });
    });
  }, []);

  useEffect(() => {
    const pilot = pilots.find((p) => p.code === code);
    setRecord(null);
    setEntries([]);
    if (!pilot) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([loadExperience(pilot.licence), listDutyEntriesByPilot(code), listTraining().catch(() => [])])
      .then(([rec, list, training]) => {
        if (cancelled) return;
        setRecord(rec);
        setEntries(list || []);
        const types = experienceTypes(rec);
        setAircraftType(types.includes(DEFAULT_AIRCRAFT_TYPE) || !types.length ? DEFAULT_AIRCRAFT_TYPE : types[0]);
        // English name from the pilot record (Capt. Weera, 17 Dec 2026); a
        // name typed and saved here for this pilot still wins.
        setPilotName(saved.pilotNames?.[code] || { title: "", name: rec?.profile?.name || pilot.name || "" });
        const info = saved.pilotInfo?.[code] || {};
        setLicenceType(info.licenceType || DEFAULT_LICENCE_TYPE);
        setElpLevel(info.elpLevel || "");
        // Expiry dates from the pilot's Training record (Thai License, ICAO English).
        const tr = (training || []).find((t) => String(t?.code || "").toUpperCase() === String(code).toUpperCase())?.record || {};
        setLicenceExpiry(expiryText(tr.thaiLicense));
        setElpExpiry(expiryText(tr.icaoEnglish));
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
  const flights = useMemo(() => lastFlights(entries, aircraftType, asOf), [entries, aircraftType, asOf]);
  const licence = record?.profile?.licence || "";
  const values = letterValues({ letterDate, certifier, pilot: pilotName, licence, aircraftType, figures, asOf,
    licenceType, licenceExpiry, elpLevel, elpExpiry, flights });
  const problems = record ? letterProblems({ certifier, pilot: pilotName, licence, figures, licenceExpiry, elpLevel, elpExpiry, flights }) : [];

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
      pilotInfo: { ...(saved.pilotInfo || {}), [code]: { licenceType, elpLevel } }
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
      downloadBlob(blob, `A5_LPC_Flight_Experience_${code}_${letterDate}.docx`);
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
          <label>แบบอากาศยาน
            <input value={aircraftType} onChange={(e) => setAircraftType(e.target.value)} list="fel-types" />
            <datalist id="fel-types">{(types.length ? types : [DEFAULT_AIRCRAFT_TYPE]).map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <label>ประเภทใบอนุญาต
            <input value={licenceType} onChange={(e) => setLicenceType(e.target.value)} list="fel-lictypes" />
            <datalist id="fel-lictypes">{LICENCE_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <label>ใบอนุญาตมีอายุถึง (จาก Training)
            <input value={licenceExpiry} onChange={(e) => setLicenceExpiry(e.target.value)} placeholder="เช่น 6 มิถุนายน 2573" />
          </label>
          <label>ระดับภาษา (ICAO)
            <input value={elpLevel} onChange={(e) => setElpLevel(e.target.value)} list="fel-elp" placeholder="4 / 5 / 6" />
            <datalist id="fel-elp">{LANG_LEVELS.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <label>ภาษามีผลถึง (จาก Training)
            <input value={elpExpiry} onChange={(e) => setElpExpiry(e.target.value)} placeholder="เช่น 21 มีนาคม 2572" />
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
          <label className="wide">หน่วยงาน
            <input value={certifier.department || ""} onChange={(e) => setCertifier({ ...certifier, department: e.target.value })} placeholder={DEFAULT_CERT_DEPT} />
          </label>
        </section>

        <section className="fel-card">
          <div className="fel-card-title">หนังสือ</div>
          <label>วันที่หนังสือ
            <input type="date" value={letterDate} onChange={(e) => setLetterDate(e.target.value)} />
          </label>
          <label>ชั่วโมงบิน / เที่ยวบิน ณ วันที่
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
      {!code && <div className="fel-note">เลือกนักบินเพื่อสร้างหนังสือรับรองประสบการณ์การปฏิบัติการบิน (A.5 — Licence Proficiency Check)</div>}
      {code && !loading && !record && <div className="settings-msg error">No Pilot Experience record for {code} — add it under Pilot Experience first.</div>}

      {record && figures && (
        <>
          <div className="fel-figures">
            <div><span>Licence No.</span><b>{licence || "—"}</b></div>
            <div><span>{aircraftType} total</span><b>{figures.typeTotal}</b></div>
            <div className={flights.length < LAST_FLIGHTS ? "warn" : ""}><span>Flights in table</span><b>{flights.length} / {LAST_FLIGHTS}</b></div>
          </div>
          <div className="fel-note">
            Pilot Experience baseline {figures.baselineDate || "—"} + Daily Duty flights up to {thaiDate(asOf)} ·
            ตาราง: {LAST_FLIGHTS} เที่ยวบินล่าสุดกับ {aircraftType}
          </div>
          {flights.length < LAST_FLIGHTS && (
            <div className="settings-msg error">
              พบเที่ยวบินกับ {aircraftType} ใน AviCore เพียง {flights.length} เที่ยว (ฟอร์มกำหนด {LAST_FLIGHTS} เส้นทางล่าสุด) — ตรวจสอบก่อนส่ง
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
  const rows = Array.from({ length: LAST_FLIGHTS }, (_, i) => i + 1);
  return (
    <div className="fel-letter">
      <div className="fel-title">หนังสือรับรองประสบการณ์การปฏิบัติการบิน</div>
      <div className="fel-subtitle">(สำหรับการขอรับการทดสอบความเชี่ยวชาญ Licence Proficiency Check)</div>
      <div className="fel-date">วันที่ <F k="DAY" /> เดือน <F k="MONTH" /> พ.ศ. <F k="YEAR_BE" /></div>
      <p>เรื่อง&nbsp;&nbsp;รับรองประสบการณ์การปฏิบัติการบิน</p>
      <p>เรียน&nbsp;&nbsp;ผู้จัดการฝ่ายมาตรฐานสถาบันฝึกอบรมและผู้ประจำหน้าที่ สำนักงานการบินพลเรือนแห่งประเทศไทย</p>
      <p className="fel-body">
        ข้าพเจ้า <F k="CERT_NAME" /> ตำแหน่ง <F k="CERT_POSITION" /> หน่วยงาน <F k="CERT_DEPT" /> ขอรับรองว่า <F k="PILOT_NAME" /> เป็นพนักงานของบริษัท <F k="COMPANY" /> มีคุณสมบัติสำหรับการขอทดสอบความเชี่ยวชาญเพื่อต่ออายุศักยทำการในใบอนุญาตผู้ประจำหน้าที่ ดังนี้
      </p>
      <p className="fel-body">
        1. ถือใบอนุญาตนักบินประเภท <F k="LICENCE_TYPE" /> เลขที่ <F k="LICENCE" /> โดยใบอนุญาตฯ มีอายุถึง <F k="LICENCE_EXPIRY" /> และมีความสามารถทางภาษาระดับ <F k="ELP_LEVEL" /> ที่มีผลใช้บังคับถึง <F k="ELP_EXPIRY" /> โดยมีชั่วโมงบินรวมทั้งหมดกับเครื่องบินแบบ <F k="TYPE" /> จำนวน <F k="TYPE_TOTAL" /> ชั่วโมง และทำการบิน 10 เส้นทางล่าสุด โดยมีรายละเอียด ดังนี้
      </p>
      <table className="fel-table">
        <thead>
          <tr><th colSpan={6}>จำนวนชั่วโมงปฏิบัติการบิน (ชั่วโมง)</th></tr>
          <tr><th>ลำดับ</th><th>หน้าที่</th><th>เส้นทางบิน</th><th>จำนวน (ชั่วโมง)</th><th>วันที่ทำการบิน</th><th>เครื่องบิน/เฮลิคอปเตอร์แบบ<br />(Aircraft / Helicopter Model)</th></tr>
        </thead>
        <tbody>
          {rows.map((n) => (
            <tr key={n}>
              <td>{n}</td><td>{v[`F${n}_ROLE`]}</td><td>{v[`F${n}_ROUTE`]}</td>
              <td>{v[`F${n}_HOURS`]}</td><td>{v[`F${n}_DATE`]}</td><td>{v[`F${n}_TYPE`]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="fel-body">2. ขอรับรองการไม่เกิดเหตุการณ์อุบัติเหตุหรืออุบัติการณ์รุนแรงในระหว่างการปฏิบัติการบิน</p>
      <p className="fel-body">3. ขอรับรองว่ามีคุณสมบัติครบถ้วนตามที่กำหนดไว้ในกฎหมาย หรือระเบียบ กพท. ที่เกี่ยวข้องกับการขอทดสอบความเชี่ยวชาญเพื่อต่ออายุศักยทำการในใบอนุญาตผู้ประจำหน้าที่ตาม TCAR PEL Part FCL</p>
      <p className="fel-body">จึงเรียนมาเพื่อทราบ ต่อไปด้วย จะเป็นพระคุณยิ่ง</p>
      <div className="fel-sign">
        <div>ขอแสดงความนับถือ</div>
        <div className="fel-sign-space" />
        <div>(<F k="CERT_SIG_NAME" />)</div>
        <div>ตำแหน่ง <F k="CERT_POSITION" /></div>
        <div>ประทับตราบริษัท:</div>
      </div>
    </div>
  );
}
