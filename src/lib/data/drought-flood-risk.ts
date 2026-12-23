export type RiskLevel = 'Low' | 'Medium' | 'High';
export type MoistureLevel = 'Dry' | 'Optimal' | 'Wet';

/** Under this yearly rainfall a place is conventionally classed as desert. */
export const DESERT_RAINFALL_MM = 250;

/**
 * A simple, explainable indicator: the last 12 months of rain against the 1991-2020
 * normal, plus how wet the topsoil is now. It knows nothing about rivers, slope or
 * drainage, so it is an agricultural indicator and not a flood warning.
 */
export function assessRisk(
  rainfallMm: number,
  normalMm: number,
  moisture: MoistureLevel
): { droughtRisk: RiskLevel; floodRisk: RiskLevel; percentOfNormal: number | null } {
  const ratio = normalMm > 0 ? rainfallMm / normalMm : null;

  let droughtRisk: RiskLevel = 'Low';
  if (normalMm < DESERT_RAINFALL_MM) droughtRisk = 'High';
  else if (ratio !== null && ratio < 0.5) droughtRisk = moisture === 'Dry' ? 'High' : 'Medium';
  else if (ratio !== null && ratio < 0.8) droughtRisk = moisture === 'Wet' ? 'Low' : 'Medium';

  let floodRisk: RiskLevel = 'Low';
  // In a desert one shower can double the normal without meaning a flood.
  if (ratio !== null && ratio > 1.2 && rainfallMm >= DESERT_RAINFALL_MM) {
    if (ratio > 1.5) floodRisk = moisture === 'Wet' ? 'High' : 'Medium';
    else if (moisture === 'Wet') floodRisk = 'Medium';
  }

  return {
    droughtRisk,
    floodRisk,
    percentOfNormal: ratio === null ? null : Math.round(ratio * 100),
  };
}
