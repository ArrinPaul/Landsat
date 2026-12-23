import { describeSoilTexture, getSoilTexture } from '@/lib/data/soilgrids';
import { isAvailable } from '@/lib/data/measured';
import {
  getHistoricalWeather,
  getMoistureLevel,
  getSoilAndWeatherData,
} from '@/services/open-meteo';

/** The weather archive runs a few days behind; asking for later days returns blanks. */
const ARCHIVE_DELAY_DAYS = 6;
/** Below this share of valid days a total or average would mislead. */
const MIN_COVERAGE = 0.9;
const DAY_MS = 86_400_000;

const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const valid = (series: (number | null)[]) =>
  series.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));

export interface GrowingConditions {
  periodStart: string;
  periodEnd: string;
  avgTemperatureC: number;
  coldestDayC: number;
  warmestDayC: number;
  rainfallMm: number;
  soilMoisturePct: number;
  moistureLevel: 'Dry' | 'Optimal' | 'Wet';
  soilObservedAt: string;
  /** null when SoilGrids has no value or did not answer in time. */
  soilTexture: string | null;
  soilDescription: string;
}

/**
 * Measured weather for the last `days` days and current soil at one point.
 * @throws if weather or soil moisture is missing; nothing is filled in.
 */
export async function getGrowingConditions(
  latitude: number,
  longitude: number,
  days: number,
  now: Date = new Date()
): Promise<GrowingConditions> {
  const end = new Date(now.getTime() - ARCHIVE_DELAY_DAYS * DAY_MS);
  const start = new Date(end.getTime() - (days - 1) * DAY_MS);

  const [weather, soil, texture] = await Promise.all([
    getHistoricalWeather(latitude, longitude, isoDay(start), isoDay(end)),
    getSoilAndWeatherData(latitude, longitude),
    getSoilTexture(latitude, longitude),
  ]);
  const temperatures = valid(weather.daily.temperature_2m_mean);
  const rainfall = valid(weather.daily.precipitation_sum);
  if (temperatures.length < days * MIN_COVERAGE || rainfall.length < days * MIN_COVERAGE) {
    throw new Error('Not enough weather measurements are available for this location.');
  }

  const moisture = soil.current.soil_moisture_0_to_1cm;
  return {
    periodStart: isoDay(start),
    periodEnd: isoDay(end),
    avgTemperatureC: temperatures.reduce((a, b) => a + b, 0) / temperatures.length,
    coldestDayC: Math.min(...temperatures),
    warmestDayC: Math.max(...temperatures),
    rainfallMm: rainfall.reduce((a, b) => a + b, 0),
    soilMoisturePct: moisture * 100,
    moistureLevel: getMoistureLevel(moisture),
    soilObservedAt: soil.current.time,
    soilTexture: isAvailable(texture) ? texture.value.texture : null,
    soilDescription: describeSoilTexture(texture),
  };
}

/** The measurements as prompt text. */
export function describeConditions(c: GrowingConditions): string {
  return [
    `Period: ${c.periodStart} to ${c.periodEnd}`,
    `Average temperature: ${c.avgTemperatureC.toFixed(1)} C (daily averages from ${c.coldestDayC.toFixed(1)} to ${c.warmestDayC.toFixed(1)} C)`,
    `Total rainfall: ${c.rainfallMm.toFixed(0)} mm`,
    `Topsoil moisture now: ${c.soilMoisturePct.toFixed(1)}% by volume (${c.moistureLevel})`,
    `Soil: ${c.soilDescription}`,
  ]
    .map((line) => `- ${line}`)
    .join('\n');
}
