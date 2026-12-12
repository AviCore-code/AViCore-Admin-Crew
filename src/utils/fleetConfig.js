// Fleet roster (aircraft types + tail registrations). Company-editable at
// Settings > Fleet Configuration and synced to every device.
export const DEFAULT_FLEET_CONFIG = {
  schemaVersion: 4,
  aircraftTypes: ["AW139", "R44", "R66"],
  registrations: [],
  registrationsByType: {
    R44: ["HS-PDG", "N-9081N"],
    R66: ["N-9466N"]
  }
};

// "R44", "R-44" and "R 44" all mean the same type. The canonical spelling is
// "R44", which is what the dropdowns and saved entries should use.
export function canonicalAircraftType(type) {
  const compact = String(type || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (compact === "R44") return "R44";
  if (compact === "R66") return "R66";
  return type;
}

export function withFleetDefaults(saved) {
  if (!saved) return DEFAULT_FLEET_CONFIG;

  // Upgrade existing installations once. Schema 4 restores R44 as the canonical
  // spelling (earlier versions saved "R-44") and keeps R66; after that, users
  // can add or remove entries normally in Fleet Configuration.
  if ((saved.schemaVersion || 0) < 4) {
    const baseTypes = ["AW139", "R44", "R66"];
    const savedTypes = [...new Set((saved.aircraftTypes || []).map(canonicalAircraftType))];
    const aircraftTypes = [
      ...baseTypes,
      ...savedTypes.filter((type) => !baseTypes.includes(type))
    ];
    const registrationsByType = { ...(saved.registrationsByType || {}) };
    const legacyR44 = Object.keys(registrationsByType)
      .filter((type) => type !== "R44" && canonicalAircraftType(type) === "R44");
    const r44Registrations = [
      ...(registrationsByType.R44 || []),
      ...legacyR44.flatMap((type) => registrationsByType[type] || [])
    ];
    legacyR44.forEach((type) => delete registrationsByType[type]);
    return {
      ...saved,
      schemaVersion: 4,
      aircraftTypes,
      registrations: saved.registrations || [],
      registrationsByType: {
        ...registrationsByType,
        R44: [...new Set([...r44Registrations, "HS-PDG", "N-9081N"])],
        R66: [...new Set([...(registrationsByType.R66 || []), "N-9466N"])]
      }
    };
  }

  return {
    ...DEFAULT_FLEET_CONFIG,
    ...saved,
    aircraftTypes: saved.aircraftTypes?.length ? saved.aircraftTypes : DEFAULT_FLEET_CONFIG.aircraftTypes,
    registrations: saved.registrations || DEFAULT_FLEET_CONFIG.registrations,
    registrationsByType: saved.registrationsByType || DEFAULT_FLEET_CONFIG.registrationsByType
  };
}

export function registrationsForAircraft(fleet, aircraftType) {
  return fleet?.registrationsByType?.[canonicalAircraftType(aircraftType)] || fleet?.registrations || [];
}

const normalizeRegistration = (value) => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function aircraftTypeForRegistration(registration, fleet = DEFAULT_FLEET_CONFIG) {
  const wanted = normalizeRegistration(registration);
  if (!wanted) return "";
  for (const [type, registrations] of Object.entries(fleet?.registrationsByType || {})) {
    if ((registrations || []).some((item) => normalizeRegistration(item) === wanted)) return canonicalAircraftType(type);
  }
  return "";
}
