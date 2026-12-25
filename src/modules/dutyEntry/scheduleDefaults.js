// Daily Duty form values from the UOA Daily Flight Schedule (flightSchedule.js).
// Pure functions - when to use them is decided in DutyEntry.jsx.
import { totalsFromLegs } from "./legTotals.js";
import { upCode } from "./pairing.js";
import { aircraftTypeForRegistration } from "../../utils/fleetConfig.js";

const MAX_FLIGHTS = 8;

// `planned` = this pilot's flights that day, first departure first. Captain
// sits RS, co-pilot LS. Hours, T/O, LDG and I.App stay blank for the pilot.
export function scheduleFlight(blank, planned, { me, date, fleet, blankLeg }) {
  const flights = planned.slice(0, MAX_FLIGHTS);
  const legs = flights.map((f) => {
    const leg = { ...blankLeg(null, me), registration: f.registration, rs: f.rs, ls: f.ls, route: f.route };
    leg.aircraftType = aircraftTypeForRegistration(f.registration, fleet) || leg.aircraftType;
    // The schedule names the captain, so two captains flying together are not both PIC.
    leg.role = upCode(f.rs) === upCode(me) ? "PIC" : "SIC";
    return leg;
  });
  return {
    ...blank, date, legs,
    schDep: flights[0].dep,
    stop: flights[flights.length - 1].arr,
    flightsPerDay: String(legs.length),
    flightType: legs[0].flightType,
    aircraftType: legs[0].aircraftType,
    registration: legs[0].registration,
    route: legs.map((l) => l.route).filter(Boolean).join("/"),
    ...totalsFromLegs(legs)
  };
}

export const sameExceptDate = (a, b) => JSON.stringify({ ...a, date: "" }) === JSON.stringify({ ...b, date: "" });
