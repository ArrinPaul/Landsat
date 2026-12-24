// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const prompts: Record<string, string[]> = { groq: [], gemini: [] };
let groqWorks = true;
let answer: unknown = {};

// No cache and no metrics here: every value must come from the sources below.
vi.mock('@/lib/db', () => ({
  collection: async () => {
    throw new Error('no database in this test');
  },
}));
vi.mock('@/ai/providers', () => ({
  AIProvider: { GROQ: 'groq', HUGGINGFACE: 'huggingface' },
  generateWithFallback: async ({ prompt, providers }: any) => {
    if (providers[0] !== 'groq' || !groqWorks) throw new Error('provider down');
    prompts.groq.push(prompt);
    return { text: JSON.stringify(answer) };
  },
}));
vi.mock('@/ai/genkit', () => ({
  ai: {
    generate: async ({ prompt }: any) => {
      prompts.gemini.push(prompt);
      return { text: JSON.stringify(answer) };
    },
  },
  generateWithGeminiFallback: (run: (model: string) => unknown) => run('test-model'),
}));

import { analyzeDroughtAndFloodRisk } from '@/ai/flows/analyze-drought-flood-risk';
import { assessGrowingConditions } from '@/ai/flows/assess-growing-conditions';
import { planCrops } from '@/ai/flows/plan-crops';
import { predictSoilMoisture } from '@/ai/flows/predict-soil-moisture';
import { scheduleIrrigation } from '@/ai/flows/schedule-irrigation';
import { suggestCrop } from '@/ai/flows/suggest-crop';
import { assessRisk } from '@/lib/data/drought-flood-risk';
import { nextPass } from '@/lib/data/satellite-pass';

const FARM = { latitude: 30.9, longitude: 75.85 };
const DESERT = { latitude: 23.5, longitude: 10 };
const DAY = 86_400_000;

type World = { rainPerDay: number; normalPerDay: number; moisture: number; temperature: number };
const worlds: Record<string, World> = {
  '30.9': { rainPerDay: 2, normalPerDay: 2, moisture: 0.246, temperature: 23.4 },
  '23.5': { rainPerDay: 0.05, normalPerDay: 0.05, moisture: 0.03, temperature: 31.7 },
};
let failing: string | null = null;

const days = (from: string, to: string) => {
  const list: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += DAY) {
    list.push(new Date(t).toISOString().slice(0, 10));
  }
  return list;
};

function respond(input: string): unknown {
  const url = new URL(input);
  if (failing && url.host.includes(failing)) return null;
  const q = url.searchParams;
  const world = worlds[q.get('latitude') ?? q.get('lat') ?? ''];
  if (url.host === 'archive-api.open-meteo.com') {
    const time = days(q.get('start_date')!, q.get('end_date')!);
    const normal = q.get('start_date') === '1991-01-01';
    return {
      daily: {
        time,
        temperature_2m_mean: time.map(() => world.temperature),
        precipitation_sum: time.map(() => (normal ? world.normalPerDay : world.rainPerDay)),
      },
    };
  }
  if (url.host === 'api.open-meteo.com') {
    if (q.get('daily')?.split(',').includes('evapotranspiration')) return null; // as the real API
    const time = days('2026-01-01', '2026-01-07');
    return {
      current: { time: '2026-01-01T10:00', soil_moisture_0_to_1cm: world.moisture },
      daily: {
        time,
        precipitation_sum: time.map(() => 1.5),
        temperature_2m_max: time.map(() => 27.5),
        et0_fao_evapotranspiration: time.map(() => 4.2),
      },
    };
  }
  return null; // NASA POWER and SoilGrids: down
}

beforeEach(() => {
  prompts.groq = [];
  prompts.gemini = [];
  groqWorks = true;
  failing = null;
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation(() => {});
  }
  vi.stubGlobal('fetch', async (input: string) => {
    const body = respond(String(input));
    return body
      ? Response.json(body)
      : new Response('{}', { status: 400, statusText: 'Bad Request' });
  });
});

describe('the AI is given the measurements', () => {
  const plan = {
    suitableCrops: [{ name: 'Wheat', reason: 'r' }],
    plantingWindow: { start: 'a', end: 'b' },
    cooperativeFarmingSuggestion: 's',
  };

  it('crop plan', async () => {
    answer = plan;
    await planCrops(FARM);
    expect(prompts.groq[0]).toContain('23.4 C');
    expect(prompts.groq[0]).toContain('24.6%');
    expect(prompts.groq[0]).toContain('730 mm');
  });

  it('irrigation, including the forecast', async () => {
    answer = {
      recommendation: 'r',
      nextIrrigationDate: '2026-01-02',
      wateringDepthInches: 1,
      notes: 'n',
    };
    await scheduleIrrigation(FARM);
    expect(prompts.groq[0]).toContain('24.6%');
    expect(prompts.groq[0]).toContain('4.2 mm');
  });

  it('sends every provider the same text', async () => {
    answer = plan;
    await planCrops(FARM);
    groqWorks = false;
    await planCrops(FARM);
    expect(prompts.gemini[0]).toBe(prompts.groq[0]);
  });

  it('asks for the chosen language, and never lets the AI state the soil', async () => {
    answer = {
      suggestedCrop: 'Wheat',
      reasoning: 'r',
      alternativeCrop: 'Mustard',
      soilTexture: 'Invented loam',
      moistureLevel: 'Wet',
    };
    const result = await suggestCrop({ ...FARM, climateDescription: 'x', language: 'hi' });
    expect(prompts.groq[0]).toContain('Hindi');
    expect(result.soilTexture).toBeNull();
    expect(result.moistureLevel).toBe('Optimal');
  });

  it('rejects an irrigation date outside the forecast', async () => {
    answer = {
      recommendation: 'r',
      nextIrrigationDate: '2031-01-01',
      wateringDepthInches: 1,
      notes: 'n',
    };
    await expect(scheduleIrrigation(FARM)).rejects.toThrow(/unusable/);
  });
});

describe('results follow the place', () => {
  it('a farm and a desert differ', async () => {
    answer = { comment: 'c' };
    const [farm, desert] = await Promise.all(
      [FARM, DESERT].map((place) => assessGrowingConditions({ ...place, cropType: 'Rice' }))
    );
    expect(farm.rainfallMm).toBeGreaterThan(300);
    expect(desert.rainfallMm).toBeLessThan(20);
    expect((await analyzeDroughtAndFloodRisk(FARM)).droughtRisk).toBe('Low');
    expect((await analyzeDroughtAndFloodRisk(DESERT)).droughtRisk).toBe('High');
  });

  it('soil moisture is a percentage that matches its own summary', async () => {
    const result = await predictSoilMoisture(FARM);
    expect(result.volumetricWaterContent).toBeCloseTo(24.6);
    expect(result.summary).toContain('24.6%');
  });
});

describe('a failed source never becomes a number', () => {
  it.each([
    ['archive-api.open-meteo.com', () => assessGrowingConditions({ ...FARM, cropType: 'Rice' })],
    ['archive-api.open-meteo.com', () => analyzeDroughtAndFloodRisk(FARM)],
    ['api.open-meteo.com', () => predictSoilMoisture(FARM)],
    ['api.open-meteo.com', () => scheduleIrrigation(FARM)],
  ])('%s down', async (host, run) => {
    failing = host;
    await expect(run()).rejects.toThrow();
  });

  it('says so over water instead of reporting 0% soil moisture', async () => {
    worlds['30.9'].moisture = 0;
    await expect(predictSoilMoisture(FARM)).rejects.toThrow(/water/);
    worlds['30.9'].moisture = 0.246;
  });

  it('still shows measurements when only the AI is down', async () => {
    answer = 'not the expected shape';
    const result = await assessGrowingConditions({ ...FARM, cropType: 'Rice' });
    expect(result.comment).toBeNull();
    expect(result.avgTemperatureC).toBeCloseTo(23.4);
  });
});

describe('drought and flood rules', () => {
  it.each([
    [400, 1000, 'Dry', 'High', 'Low'],
    [400, 1000, 'Wet', 'Medium', 'Low'],
    [700, 1000, 'Optimal', 'Medium', 'Low'],
    [1000, 1000, 'Optimal', 'Low', 'Low'],
    [1300, 1000, 'Wet', 'Low', 'Medium'],
    [1600, 1000, 'Wet', 'Low', 'High'],
    [30, 10, 'Wet', 'High', 'Low'],
    [0, 0, 'Dry', 'High', 'Low'],
  ] as const)('%d mm against %d mm, %s soil', (rain, normal, soil, drought, flood) => {
    expect(assessRisk(rain, normal, soil)).toMatchObject({
      droughtRisk: drought,
      floodRisk: flood,
    });
  });
});

describe('next satellite pass', () => {
  const now = Date.parse('2026-01-20T00:00:00Z');
  const at = (day: string) => Date.parse(`${day}T05:30:00Z`);
  const repeat = { A: 16, B: 10 };

  it('adds whole cycles to the last image of each track and picks the soonest', () => {
    const images = [
      { satellite: 'A', track: '1', time: at('2025-12-20') },
      { satellite: 'A', track: '1', time: at('2026-01-05') },
      { satellite: 'B', track: '7', time: at('2026-01-04') },
      { satellite: 'Unknown', track: '9', time: at('2026-01-19') },
    ];
    expect(nextPass(images, repeat, now)).toEqual({
      satellite: 'A',
      time: at('2026-01-21'),
      basedOn: at('2026-01-05'),
    });
  });

  it('is unknown without images, and never in the past', () => {
    expect(nextPass([], repeat, now)).toBeNull();
    const old = nextPass([{ satellite: 'B', track: '1', time: at('2025-11-01') }], repeat, now);
    expect(old!.time).toBeGreaterThan(now);
  });
});
