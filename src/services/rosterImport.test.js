import {describe,it,expect} from 'vitest';
import * as XLSX from 'xlsx';
import fs from 'node:fs';
import {parseRosterWorkbook} from './rosterImport.js';
function workbook(codes=['SKL',null,' ']) {
 const ws=XLSX.utils.aoa_to_sheet([['BASE','NO.','NAME','CODE',new Date('2026-09-01T00:00:00Z'),new Date('2026-09-02T00:00:00Z'),new Date('2026-09-03T00:00:00Z')],['SKL',1,'Test Pilot','ABC',...codes],['Legend',null,'Ignore','XXX','OFF']],{cellDates:true});
 return {SheetNames:['RR 2026'],Sheets:{'RR 2026':ws}};
}
describe('roster Excel replacement',()=>{
 it('includes blank cells as deletions and excludes legend rows',()=>{
  const p=parseRosterWorkbook(workbook(),'RR 2026');
  expect(p.entries).toHaveLength(3);
  expect(p.entries.map(e=>e.clearExisting)).toEqual([false,true,true]);
  expect(p.pilots).toHaveLength(1);
 });
 it('allows a fully blank schedule to clear all its existing days',()=>{
  expect(parseRosterWorkbook(workbook([null,null,null]),'RR 2026').entries.every(e=>e.clearExisting)).toBe(true);
 });
 it('upserts new schedules and deletion markers together, and can restore a cleared day',async()=>{
  const source=fs.readFileSync(new URL('./webDatabase.js',import.meta.url),'utf8');
  const fn=source.slice(source.indexOf('async function rawImportRosterMany('),source.indexOf('async function rawDeleteRosterEntry('));
  let written=[];const sb={from:(table)=>{expect(table).toBe('Admin_pilot_roster');return {upsert:async(rows)=>{written=rows;return {error:null}}}}};
  // fetchAllRows / rosterRowUuid: helpers the slice now uses to retire older
  // duplicate rows after a write - none exist here, so nothing is retired.
  const run=new Function('requireSupabase','getDeviceId','currentCompanyId','fetchAllRows','rosterRowUuid',fn+'; return rawImportRosterMany;')(()=>sb,()=> 'test',async()=> 'company',async()=>[],(c,d)=>`${c}_${d}`);
  await run(parseRosterWorkbook(workbook(),'RR 2026').entries);
  expect(written[0].deleted_at).toBeNull();expect(written[1].deleted_at).toBeTruthy();
  expect(written.every(r=>r.company_id==='company')).toBe(true);
  await run(parseRosterWorkbook(workbook(['OFF','SKL','OFF']),'RR 2026').entries);
  expect(written.every(r=>r.deleted_at===null)).toBe(true);
 });
});


import { guessRosterSheet } from "./rosterImport.js";
describe("guessRosterSheet", () => {
  const names = ["2025", "RR (DEMO)", "RR 2026", "HR (3)", "RR 2026_Add Training", "Pilot schedule 2027", "RR 2026_Add Training (SIM)", "RR 2026_Add Training (MP)", "ADMIN 2026"];
  it("pre-selects RR <latest year>_Add Training (MP)", () => {
    expect(guessRosterSheet(names, "2026-12-23")).toBe("RR 2026_Add Training (MP)");
  });
  it("falls back to _Add Training, then RR <year>, then the first sheet", () => {
    expect(guessRosterSheet(names.filter((n) => !n.includes("(MP)")), "2026-12-23")).toBe("RR 2026_Add Training");
    expect(guessRosterSheet(["x", "RR 2025", "RR 2026"], "2026-12-23")).toBe("RR 2026");
    expect(guessRosterSheet(["Sheet1", "Sheet2"])).toBe("Sheet1");
  });
  it("a newer year wins over an older MP sheet", () => {
    expect(guessRosterSheet(["RR 2026_Add Training (MP)", "RR 2027"], "2027-01-05")).toBe("RR 2027");
    // ...but in December 2026 the 2026 sheet is still the one in use
    expect(guessRosterSheet(["RR 2026_Add Training (MP)", "Pilot schedule 2027"], "2026-12-23")).toBe("RR 2026_Add Training (MP)");
  });
});

import { rosterSheetsByYear } from "./rosterImport.js";
describe("rosterSheetsByYear (Auto Import, Dec 2026)", () => {
  // Tab names as in NEW Pilot Schedule 2026.xlsx, Dec 2026.
  const names = ["HR (3)", "RR 2026", "RR 2026_Add Training", "Pilot schedule 2027", "RR 2026_Add Training (SIM)", "RR 2026_Add Training (MP)", "RR 2026_Add Training (mooping)", "RR 2025", "ADMIN 2026"];
  it("2026 from the MP sheet, 2027 from 'Pilot schedule 2027'", () => {
    expect(rosterSheetsByYear(names, "2026-12-23")).toEqual([
      { sheet: "RR 2026_Add Training (MP)", year: 2026 },
      { sheet: "Pilot schedule 2027", year: 2027 },
    ]);
  });
  it("never picks the (mooping) or (SIM) copies", () => {
    const noMp = names.filter((n) => !n.includes("(MP)"));
    expect(rosterSheetsByYear(noMp, "2026-12-23")[0]).toEqual({ sheet: "RR 2026_Add Training", year: 2026 });
  });
  it("once 2027 starts, 2026 is no longer imported", () => {
    expect(rosterSheetsByYear(names, "2027-01-02")).toEqual([{ sheet: "Pilot schedule 2027", year: 2027 }]);
  });
});
