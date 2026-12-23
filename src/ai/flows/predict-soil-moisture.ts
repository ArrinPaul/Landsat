'use server';

import { describeSoil } from '@/lib/data/soilgrids';
import { formatVwcPercent, getMoistureLevel, getSoilAndWeatherData } from '@/services/open-meteo';

export type PredictSoilMoistureInput = { latitude: number; longitude: number };

export type PredictSoilMoistureOutput = {
  /** Percent of soil volume that is water, e.g. 24.6. */
  volumetricWaterContent: number;
  summary: string;
  source: string;
  observedAt: string;
};

const ADVICE = {
  Dry: 'The topsoil is dry. Most crops would need irrigation.',
  Optimal: 'Topsoil moisture is in a good range for plant growth.',
  Wet: 'The topsoil is very wet. Avoid irrigation and watch for waterlogging.',
};

export async function predictSoilMoisture({
  latitude,
  longitude,
}: PredictSoilMoistureInput): Promise<PredictSoilMoistureOutput> {
  const [data, soil] = await Promise.all([
    getSoilAndWeatherData(latitude, longitude),
    describeSoil(latitude, longitude),
  ]);
  const vwc = data.current.soil_moisture_0_to_1cm;
  return {
    volumetricWaterContent: vwc * 100,
    summary: `${ADVICE[getMoistureLevel(vwc)]} Water content: ${formatVwcPercent(vwc)}. Soil: ${soil}.`,
    source: 'Open-Meteo weather model, top 1 cm of soil',
    observedAt: `${data.current.time.replace('T', ' ')} UTC`,
  };
}
