import { describe, expect, it } from "vitest";
import { DEFAULT_FLEET_CONFIG, withFleetDefaults } from "./fleetConfig.js";

describe("fleet configuration defaults", () => {
  it("offers AW139 and R66 but not R44", () => {
    expect(DEFAULT_FLEET_CONFIG.aircraftTypes).toEqual(["AW139", "R66"]);
    expect(DEFAULT_FLEET_CONFIG.registrationsByType.R44).toBeUndefined();
  });

  it("drops a saved R-44 type from an older configuration", () => {
    const upgraded = withFleetDefaults({
      aircraftTypes: ["AW139", "R-44"],
      registrations: ["HS-UOA"]
    });
    expect(upgraded.schemaVersion).toBe(3);
    expect(upgraded.aircraftTypes).toEqual(["AW139", "R66"]);
    expect(upgraded.registrations).toEqual(["HS-UOA"]);
    expect(upgraded.registrationsByType.R66).toEqual(["N-9466N"]);
  });

  it("drops a saved R44 type and its registrations", () => {
    const upgraded = withFleetDefaults({
      schemaVersion: 2,
      aircraftTypes: ["AW139", "R44", "R66"],
      registrationsByType: { R44: ["HS-PDG"], R66: ["N-9466N"] }
    });
    expect(upgraded.aircraftTypes).toEqual(["AW139", "R66"]);
    expect(upgraded.registrationsByType).toEqual({ R66: ["N-9466N"] });
  });

  it("keeps an R44 type the company adds after the upgrade", () => {
    const saved = { schemaVersion: 3, aircraftTypes: ["AW139", "R66", "R44"], registrationsByType: {} };
    expect(withFleetDefaults(saved).aircraftTypes).toEqual(["AW139", "R66", "R44"]);
  });
});
