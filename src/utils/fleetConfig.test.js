import { describe, expect, it } from "vitest";
import { DEFAULT_FLEET_CONFIG, canonicalAircraftType, withFleetDefaults } from "./fleetConfig.js";

describe("fleet configuration defaults", () => {
  it("offers AW139, R44 and R66", () => {
    expect(DEFAULT_FLEET_CONFIG.aircraftTypes).toEqual(["AW139", "R44", "R66"]);
    expect(DEFAULT_FLEET_CONFIG.registrationsByType.R44).toEqual(["HS-PDG", "N-9081N"]);
  });

  it("treats R-44, R 44 and R44 as the same type", () => {
    expect(canonicalAircraftType("R-44")).toBe("R44");
    expect(canonicalAircraftType("R 44")).toBe("R44");
    expect(canonicalAircraftType("R44")).toBe("R44");
    expect(canonicalAircraftType("AW139")).toBe("AW139");
  });

  it("restores a saved R-44 as the R44 entry", () => {
    const upgraded = withFleetDefaults({
      aircraftTypes: ["AW139", "R-44"],
      registrations: ["HS-UOA"]
    });
    expect(upgraded.schemaVersion).toBe(4);
    expect(upgraded.aircraftTypes).toEqual(["AW139", "R44", "R66"]);
    expect(upgraded.registrations).toEqual(["HS-UOA"]);
    expect(upgraded.registrationsByType.R44).toEqual(["HS-PDG", "N-9081N"]);
    expect(upgraded.registrationsByType.R66).toEqual(["N-9466N"]);
  });

  it("merges an old R-44 registration list into R44", () => {
    const upgraded = withFleetDefaults({
      schemaVersion: 2,
      aircraftTypes: ["AW139", "R-44", "R66"],
      registrationsByType: { "R-44": ["HS-PDG"], R66: ["N-9466N"] }
    });
    expect(upgraded.aircraftTypes).toEqual(["AW139", "R44", "R66"]);
    expect(upgraded.registrationsByType).toEqual({
      R44: ["HS-PDG", "N-9081N"],
      R66: ["N-9466N"]
    });
  });

  it("lists the three company types in order even if the saved order differs", () => {
    const upgraded = withFleetDefaults({
      schemaVersion: 3,
      aircraftTypes: ["R66", "AW139"],
      registrationsByType: {}
    });
    expect(upgraded.aircraftTypes).toEqual(["AW139", "R44", "R66"]);
  });

  it("keeps entries the company changes after the upgrade", () => {
    const saved = { schemaVersion: 4, aircraftTypes: ["AW139", "R66"], registrationsByType: {} };
    expect(withFleetDefaults(saved).aircraftTypes).toEqual(["AW139", "R66"]);
  });
});
