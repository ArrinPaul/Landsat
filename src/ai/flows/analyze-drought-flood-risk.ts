'use server';

import { getCrossCheckedClimate } from '@/lib/data/climate-cross-check';
import {
  assessRisk,
  DESERT_RAINFALL_MM,
  type MoistureLevel,
  type RiskLevel,
} from '@/lib/data/drought-flood-risk';
import { isAvailable } from '@/lib/data/measured';
import {
  getHistoricalPrecipitation,
  getMoistureLevel,
  getSoilAndWeatherData,
} from '@/services/open-meteo';

export type DroughtFloodRiskInput = { latitude: number; longitude: number };

export type DroughtFloodRiskOutput = {
  droughtRisk: RiskLevel;
  floodRisk: RiskLevel;
  summary: string;
  rainfallMm: number;
  normalRainfallMm: number;
  moistureLevel: MoistureLevel;
  source: string;
  /** Last day of the 12-month rainfall total. */
  observedAt: string;
};

/** Calculated from measurements by fixed rules; no AI is involved. */
export async function analyzeDroughtAndFloodRisk({
  latitude,
  longitude,
}: DroughtFloodRiskInput): Promise<DroughtFloodRiskOutput> {
  const [climate, normal, soil] = await Promise.all([
    getCrossCheckedClimate(latitude, longitude),
    getHistoricalPrecipitation(latitude, longitude),
    getSoilAndWeatherData(latitude, longitude),
  ]);
  const rainfall = climate.precipitationMm;
  const normalRainfallMm = normal.yearly.precipitation_sum[0];
  if (!isAvailable(rainfall) || typeof normalRainfallMm !== 'number') {
    throw new Error('Rainfall measurements are not available for this location right now.');
  }

  const moistureLevel = getMoistureLevel(soil.current.soil_moisture_0_to_1cm);
  const risk = assessRisk(rainfall.value, normalRainfallMm, moistureLevel);
  const sentences = [
    `The last 12 months brought ${rainfall.value.toFixed(0)} mm of rain. The 1991-2020 yearly average here is ${normalRainfallMm.toFixed(0)} mm${risk.percentOfNormal === null ? '' : `, so that is ${risk.percentOfNormal}% of normal`}.`,
    `Topsoil is currently ${moistureLevel === 'Optimal' ? 'neither dry nor wet' : moistureLevel.toLowerCase()}.`,
    normalRainfallMm < DESERT_RAINFALL_MM
      ? 'This is a desert climate, so crops need irrigation even in a normal year.'
      : '',
    ...climate.notes.filter((note) => note.startsWith('precipitation')).map((n) => `Note: ${n}.`),
    'This compares rainfall and soil only. It does not account for rivers, slope or drainage.',
  ];

  return {
    droughtRisk: risk.droughtRisk,
    floodRisk: risk.floodRisk,
    summary: sentences.filter(Boolean).join(' '),
    rainfallMm: rainfall.value,
    normalRainfallMm,
    moistureLevel,
    source: rainfall.source,
    observedAt: rainfall.observedAt ?? '',
  };
}
