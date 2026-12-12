// Fleet roster (aircraft types + tail registrations). Company-editable at
// Settings > Fleet Configuration and synced to every device.
export const DEFAULT_FLEET_CONFIG = {
  schemaVersion: 3,
  aircraftTypes: ["AW139", "R66"],
  registrations: [],
  registrationsByType: {
    R66: ["N-9466N"]
  }
};

export function withFleetDefaults(saved) {
  if (!saved) return DEFAULT_FLEET_CONFIG;

  // Upgrade existing installations once. Schema 3 drops R44 (type and its
  // registrations) from configurations saved by earlier versions; after that,
  // users can add or remove entries normally in Fleet Configuration.
  if ((saved.schemaVersion || 0) < 3) {
    // Saved values may be spelled "R44" or "R-44".
    const isR44 = (type) => String(type || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() === "R44";
    const registrationsByType = Object.fromEntries(
      Object.entries(saved.registrationsByType || {}).filter(([type]) => !isR44(type))
    );
    return {
      ...saved,
      schemaVersion: 3,
      aircraftTypes: [...new Set([...(saved.aircraftTypes || []), "AW139", "R66"])]
        .filter((type) => !isR44(type)),
      registrations: saved.registrations || [],
      registrationsByType: {
        ...registrationsByType,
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
  return fleet?.registrationsByType?.[aircraftType] || fleet?.registrations || [];
}

const normalizeRegistration = (value) => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function aircraftTypeForRegistration(registration, fleet = DEFAULT_FLEET_CONFIG) {
  const wanted = normalizeRegistration(registration);
  if (!wanted) return "";
  for (const [type, registrations] of Object.entries(fleet?.registrationsByType || {})) {
    if ((registrations || []).some((item) => normalizeRegistration(item) === wanted)) return type;
  }
  return "";
}
