'use server';

import { z } from 'zod';
import { generateJson, USE_ONLY_GIVEN_DATA } from '@/ai/ai-utils';
import { getForecast } from '@/lib/data/open-meteo-forecast';
import { describeSoil } from '@/lib/data/soilgrids';
import {
  formatVwcPercent,
  getMoistureLevel,
  getSoilAndWeatherData,
  MOISTURE_DRY_BELOW,
  MOISTURE_WET_ABOVE,
} from '@/services/open-meteo';

export type ScheduleIrrigationInput = { latitude: number; longitude: number };

const ScheduleSchema = z.object({
  recommendation: z.string().min(1),
  nextIrrigationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  wateringDepthInches: z.coerce.number().min(0).max(6),
  notes: z.string(),
});
export type ScheduleIrrigationOutput = z.infer<typeof ScheduleSchema>;

export async function scheduleIrrigation({
  latitude,
  longitude,
}: ScheduleIrrigationInput): Promise<ScheduleIrrigationOutput> {
  const [soil, forecast, soilType] = await Promise.all([
    getSoilAndWeatherData(latitude, longitude),
    getForecast({
      latitude,
      longitude,
      daily: ['precipitation_sum', 'temperature_2m_max', 'et0_fao_evapotranspiration'],
      forecastDays: 7,
    }),
    describeSoil(latitude, longitude),
  ]);

  const { time, precipitation_sum, temperature_2m_max, et0_fao_evapotranspiration } =
    forecast.daily;
  const show = (value: number | null | undefined, unit: string) =>
    typeof value === 'number' ? `${value} ${unit}` : 'unavailable';
  const days = time
    .map(
      (day, i) =>
        `- ${day}: rain ${show(precipitation_sum[i], 'mm')}, high ${show(temperature_2m_max[i], 'C')}, reference evapotranspiration ${show(et0_fao_evapotranspiration[i], 'mm')}`
    )
    .join('\n');
  const moisture = soil.current.soil_moisture_0_to_1cm;

  const schedule = await generateJson(ScheduleSchema, {
    flow: 'irrigation',
    prompt: `You are an irrigation specialist. Plan the next watering for a field.

Location: latitude ${latitude}, longitude ${longitude}
Topsoil moisture now: ${formatVwcPercent(moisture)} by volume (${getMoistureLevel(moisture)}). Below ${MOISTURE_DRY_BELOW * 100}% is dry, above ${MOISTURE_WET_ABOVE * 100}% is wet.
Soil: ${soilType}
Forecast (evapotranspiration is water lost from soil and plants):
${days}

${USE_ONLY_GIVEN_DATA}
- Dry soil and little rain coming: irrigate on the first day.
- Enough rain coming to cover the losses: delay until after it.
- Wet soil: no irrigation; use depth 0 and the last forecast day as the date to check again.
- Base the depth on the forecast losses minus the forecast rain (25.4 mm = 1 inch).
The date must be one of the forecast days.

Format: {"recommendation": "<short instruction>", "nextIrrigationDate": "YYYY-MM-DD", "wateringDepthInches": <number>, "notes": "<reasoning citing the figures>"}`,
  });
  if (!time.includes(schedule.nextIrrigationDate)) {
    throw new Error('The AI returned an unusable answer. Please try again.');
  }
  return schedule;
}
