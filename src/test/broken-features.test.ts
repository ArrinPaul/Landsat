// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

const time = Array.from(
  { length: 48 },
  (_, i) => `2026-01-0${i < 24 ? 1 : 2}T${String(i % 24).padStart(2, '0')}:00`
);
const getForecast = vi.fn(async (_input: unknown) => ({
  current: {
    time: '2026-01-01T22:45',
    temperature_2m: 10,
    relative_humidity_2m: 50,
    wind_speed_10m: 5,
    weather_code: 0,
  },
  hourly: { time, temperature_2m: time.map((_, i) => i), weather_code: time.map(() => 0) },
}));
vi.mock('@/ai/cache', () => ({ getCache: async () => null, setCache: async () => {} }));
vi.mock('@/lib/data/open-meteo-forecast', () => ({
  getForecast: (input: unknown) => getForecast(input),
}));

import { getWeatherReport } from '@/ai/flows/get-weather-report';
import { ComputeMetricsInputActionSchema } from '@/lib/action-schemas';
import { formatArea, settle } from '@/lib/utils';

describe('hourly forecast', () => {
  it("shows the next 12 hours on the location's clock, past midnight", async () => {
    const { forecast } = await getWeatherReport({ latitude: 40, longitude: -100 });
    expect(forecast.map((hour) => hour.temperature)).toEqual(
      Array.from({ length: 12 }, (_, i) => 23 + i)
    );
    expect(forecast.slice(0, 3).map((hour) => hour.time)).toEqual(['11 PM', '12 AM', '1 AM']);
  });
});

describe('analysis dates', () => {
  const input = { latitude: 1, longitude: 1, radiusMeters: 500, satelliteSource: 'sentinel2' };
  const accepts = (startDate: string, endDate: string) =>
    ComputeMetricsInputActionSchema.safeParse({ ...input, startDate, endDate }).success;

  it('must be in order and not in the future', () => {
    expect(accepts('2025-01-01', '2025-03-01')).toBe(true);
    expect(accepts('2025-03-01', '2025-01-01')).toBe(false);
    expect(accepts('2999-01-01', '2999-03-01')).toBe(false);
  });
});

it('a dropped connection becomes an error the page can show', async () => {
  expect(await settle(Promise.resolve({ data: 1, error: null }))).toEqual({ data: 1, error: null });
  expect(await settle(Promise.reject(new Error('fetch failed')))).toMatchObject({ data: null });
});

it('a field is shown in hectares, not as 0.00 km²', () => {
  expect(formatArea(0.004)).toBe('0.4 ha');
  expect(formatArea(12.345)).toBe('12.35 km²');
});
