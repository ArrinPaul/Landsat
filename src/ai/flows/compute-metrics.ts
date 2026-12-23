'use server';

/**
 * @fileOverview A flow for computing environmental metrics using Google Earth Engine.
 * This has been refactored to support asynchronous job processing.
 * - startMetricsComputation - Kicks off a new analysis job.
 * - getMetricsResult - Fetches the result of a completed job.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import ee from '@google/earthengine';
import { getHistoricalWeather } from '@/services/open-meteo';
import type { HistoricalDataPoint } from '@/lib/types';
import { analyzeChange, AnalyzeChangeOutput } from '@/ai/flows/analyze-change';
import { logger } from '@/lib/logger';
import { connectEarthEngine, evaluateWithRetry } from '@/lib/earth-engine';
import { redactSensitive } from '@/lib/security';
import { getPercentageChange } from '@/ai/flows/compute-metrics-helpers';
import { enqueueJob, queueDepth } from '@/lib/job-queue';
import { getSupabase } from '@/lib/supabase';

// Use Supabase for job results to support serverless deployments.
const JOBS_TABLE = 'analysis_jobs';

// In-memory fallback for local development or when Supabase is unavailable
const memoryJobs = (globalThis as any).memoryJobs || new Map<string, any>();
(globalThis as any).memoryJobs = memoryJobs;

/** Jobs this process is working on. */
const runningJobs: Set<string> = ((globalThis as any).runningJobs ??= new Set<string>());
/** Far longer than any analysis takes; an older pending job was abandoned. */
const JOB_EXPIRES_MS = 10 * 60_000;
const INTERRUPTED = 'The analysis was interrupted by a server restart. Please run it again.';

type JobOutcome =
  | { status: 'completed'; data: unknown; completed_at: string }
  | { status: 'error'; error: string; failed_at: string };

async function saveJob(jobId: string, outcome: JobOutcome): Promise<void> {
  if (!memoryJobs.has(jobId)) {
    const { error } = await getSupabase().from(JOBS_TABLE).update(outcome).eq('id', jobId);
    if (!error) return;
    logger.error('metrics_job_save_failed', {
      scope: 'ai.flows.compute-metrics',
      jobId,
      error: redactSensitive(error.message),
    });
  }
  // The page can still read the outcome from this process.
  memoryJobs.set(jobId, outcome);
}

/** Works on a job in the background. */
function runJob(jobId: string, input: ComputeMetricsInput): void {
  runningJobs.add(jobId);
  enqueueJob(() => computeMetricsFlow(input, jobId))
    .catch((e: unknown) => {
      logger.error('metrics_background_flow_failed', {
        scope: 'ai.flows.compute-metrics',
        jobId,
        queueDepth: queueDepth(),
        error: redactSensitive(e instanceof Error ? e.message : String(e)),
      });
    })
    .finally(() => runningJobs.delete(jobId));
}

const DataPointSchema = z.object({
  date: z.string(),
  value: z.number().nullable(),
});

const LandCoverChangeStatSchema = z.object({
  startArea: z.number(),
  endArea: z.number(),
  absoluteChange: z.number(),
  percentageChange: z.number(),
});

const SatelliteSourceSchema = z.enum(['sentinel2', 'landsat', 'modis']);
export type SatelliteSource = z.infer<typeof SatelliteSourceSchema>;

// [longitude, latitude], matching GeoJSON coordinate order.
const LngLatSchema = z.tuple([z.number(), z.number()]);
const PolygonRingSchema = z.array(LngLatSchema).min(4);

const ComputeMetricsInputSchema = z.object({
  latitude: z.number().describe('The latitude of the location.'),
  longitude: z.number().describe('The longitude of the location.'),
  startDate: z.string().describe('The start date of the date range (YYYY-MM-DD).'),
  endDate: z.string().describe('The end date of the date range (YYYY-MM-DD).'),
  // Radius (meters) of the area of interest around the point. Defaults to a tight, field-scale
  // footprint rather than an entire city. Ignored when `polygon` is provided.
  radiusMeters: z.number().min(10).max(2000).default(100),
  satelliteSource: SatelliteSourceSchema.default('sentinel2'),
  // A user-drawn boundary (closed ring of [lng, lat] pairs). When present, this replaces the
  // radius-based circle as the area of interest.
  polygon: PolygonRingSchema.optional(),
});
export type ComputeMetricsInput = z.infer<typeof ComputeMetricsInputSchema>;

const timeSeriesSchema = z.object({
  NDVI: z.array(DataPointSchema).describe('The computed time-series data for NDVI.'),
  NDWI: z.array(DataPointSchema).describe('The computed time-series data for NDWI.'),
  NDBI: z.array(DataPointSchema).describe('The computed time-series data for NDBI.'),
  NBR: z.array(DataPointSchema).describe('The computed time-series data for NBR.'),
  B1: z.array(DataPointSchema),
  B2: z.array(DataPointSchema),
  B3: z.array(DataPointSchema),
  B4: z.array(DataPointSchema),
  B5: z.array(DataPointSchema),
  B6: z.array(DataPointSchema),
  B7: z.array(DataPointSchema),
  B8: z.array(DataPointSchema),
  B8A: z.array(DataPointSchema),
  B9: z.array(DataPointSchema),
  B11: z.array(DataPointSchema),
  B12: z.array(DataPointSchema),
});

const HistoricalDataPointSchema = z.object({
  date: z.string(),
  temperature: z.number().nullable(),
  precipitation: z.number().nullable(),
});

// Define the schema for the change analysis output (simplified version of what's in analyze-change.ts)
const ChangeAnalysisSchema = z.object({
  classification: z.enum(['Normal', 'Transitional', 'Concerning', 'Critical']),
  explanation: z.string(),
  recommendedAction: z.string(),
});

const ComputeMetricsOutputSchema = z.object({
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  satelliteSource: SatelliteSourceSchema.optional(),
  radiusMeters: z.number().optional(),
  polygon: PolygonRingSchema.optional(),
  /** The days compared at each end. */
  periods: z
    .object({
      start: z.object({ from: z.string(), to: z.string() }),
      end: z.object({ from: z.string(), to: z.string() }),
    })
    .optional(),
  timeSeries: timeSeriesSchema,
  landCover: z.object({
    vegetation: LandCoverChangeStatSchema,
    water: LandCoverChangeStatSchema,
    builtUp: LandCoverChangeStatSchema,
    other: LandCoverChangeStatSchema,
    /** null when the picture could not be made. */
    beforeMapUrl: z.string().url().nullable(),
    afterMapUrl: z.string().url().nullable(),
    highResMapUrl: z
      .string()
      .url()
      .optional()
      .describe(
        'An optional sub-meter true-color NAIP thumbnail (US coverage only) of the area of interest.'
      ),
  }),
  historicalWeather: z.array(HistoricalDataPointSchema),
  changeAnalysis: ChangeAnalysisSchema.optional(),
  segmentationInference: z
    .object({
      mask: z.array(z.number().int()),
      width: z.number().int(),
      height: z.number().int(),
      cloudFreeShare: z.number(),
    })
    .optional(),
  changeHeatmap: z
    .object({
      grid: z.array(z.number()),
      width: z.number().int(),
      height: z.number().int(),
    })
    .optional(),
});
export type ComputeMetricsOutput = z.infer<typeof ComputeMetricsOutputSchema>;

const StartComputationOutputSchema = z.object({
  jobId: z.string(),
});
export type StartComputationOutput = z.infer<typeof StartComputationOutputSchema>;

const JobResultOutputSchema = z.object({
  status: z.enum(['pending', 'completed', 'error']),
  result: ComputeMetricsOutputSchema.optional(),
  error: z.string().optional(),
});
export type JobResultOutput = z.infer<typeof JobResultOutputSchema>;

// This function starts the computation and immediately returns a job ID.
export async function startMetricsComputation(
  input: ComputeMetricsInput
): Promise<StartComputationOutput> {
  const jobId = `job-${crypto.randomUUID()}`;

  try {
    const supabase = getSupabase();
    // Jobs nobody came back for would otherwise stay "pending" forever.
    await supabase
      .from(JOBS_TABLE)
      .update({ status: 'error', error: INTERRUPTED, failed_at: new Date().toISOString() })
      .eq('status', 'pending')
      .lt('created_at', new Date(Date.now() - JOB_EXPIRES_MS).toISOString());
    // Initialize job in Supabase
    const { error: insertError } = await supabase.from(JOBS_TABLE).insert({
      id: jobId,
      status: 'pending',
      created_at: new Date().toISOString(),
      input: input,
    });
    if (insertError) {
      console.error('Failed to insert job into Supabase, falling back to memory:', insertError);
      memoryJobs.set(jobId, { status: 'pending', input });
    }
  } catch (err) {
    console.error('Supabase not available, using memory store:', err);
    memoryJobs.set(jobId, { status: 'pending', input });
  }

  runJob(jobId, input);

  return { jobId };
}

// This function retrieves the result of a computation.
export async function getMetricsResult(jobId: string): Promise<JobResultOutput> {
  try {
    if (memoryJobs.has(jobId)) {
      const job = memoryJobs.get(jobId);
      if (job.status === 'completed') return { status: 'completed', result: job.data };
      if (job.status === 'error') return { status: 'error', error: job.error };
      return { status: 'pending' };
    }

    const supabase = getSupabase();
    const { data: job, error } = await supabase
      .from(JOBS_TABLE)
      .select('*')
      .eq('id', jobId)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!job) return { status: 'error', error: 'Job not found.' };

    if (job.status === 'completed') {
      return { status: 'completed', result: job.data };
    }

    if (job.status === 'error') {
      return { status: 'error', error: job.error };
    }

    if (!runningJobs.has(jobId)) {
      if (Date.now() - Date.parse(job.created_at) > JOB_EXPIRES_MS) {
        return { status: 'error', error: INTERRUPTED };
      }
      // The server restarted while this job ran, so do it again from its saved input.
      // shortcut: with several server instances both would run it; add a claim column then.
      runJob(jobId, job.input);
    }
    return { status: 'pending' };
  } catch (error: any) {
    const safeError = redactSensitive(error?.message || String(error));
    logger.error('metrics_result_fetch_failed', {
      scope: 'ai.flows.compute-metrics',
      jobId,
      error: safeError,
    });
    // Not a verdict on the job: the page asks again.
    throw new Error('Could not check the analysis.');
  }
}

// Canonical output band slots (B1..B12, matching the original Sentinel-2 band names). Each
// satellite source maps whichever of its own native bands are the closest optical match into
// these slots; slots a source has no equivalent for are simply left empty for that run.
const CANONICAL_BANDS = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B8A', 'B9', 'B11', 'B12'];

interface SatelliteConfig {
  scale: number;
  getCollection: (areaOfInterest: any, startDate: string, endDate: string) => any;
  // Native band name for each canonical slot this source supports.
  bandMap: Partial<Record<string, string>>;
  // Native band names used for the NDVI/NDWI/NDBI/NBR normalized-difference indices.
  indexBands: {
    ndvi: [string, string];
    ndwi: [string, string];
    ndbi: [string, string];
    nbr: [string, string];
  };
  trueColor: { bands: [string, string, string]; min: number; max: number };
  cloudProperty?: string;
  cloudThreshold?: number;
  // Raw digital numbers become reflectance (roughly 0 to 1): DN * scale + offset.
  reflectanceScale: { scale: number; offset: number };
  // 1 where the pixel is usable, 0 under cloud, cloud shadow, cirrus or fill.
  clearSky: (image: any) => any;
}

const SATELLITE_CONFIGS: Record<SatelliteSource, SatelliteConfig> = {
  // 10m/pixel, revisit ~5 days. Best default balance of resolution and revisit frequency.
  sentinel2: {
    scale: 10,
    reflectanceScale: { scale: 0.0001, offset: 0 },
    // Scene classification: 0 no data, 1 defective, 3 shadow, 8 and 9 cloud, 10 cirrus.
    clearSky: (image) => image.select('SCL').remap([0, 1, 3, 8, 9, 10], [0, 0, 0, 0, 0, 0], 1),
    cloudProperty: 'CLOUDY_PIXEL_PERCENTAGE',
    cloudThreshold: 75,
    getCollection: (areaOfInterest, startDate, endDate) =>
      ee
        .ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
        .filterBounds(areaOfInterest)
        .filterDate(startDate, endDate),
    bandMap: {
      B1: 'B1',
      B2: 'B2',
      B3: 'B3',
      B4: 'B4',
      B5: 'B5',
      B6: 'B6',
      B7: 'B7',
      B8: 'B8',
      B8A: 'B8A',
      B9: 'B9',
      B11: 'B11',
      B12: 'B12',
    },
    indexBands: { ndvi: ['B8', 'B4'], ndwi: ['B3', 'B8'], ndbi: ['B11', 'B8'], nbr: ['B8', 'B12'] },
    trueColor: { bands: ['B4', 'B3', 'B2'], min: 0, max: 0.3 },
  },
  // 30m/pixel, revisit ~8 days combining Landsat 8 + 9. Longest historical heritage of any
  // free optical archive, and adds a shortwave-infrared perspective Sentinel-2 also has but at
  // coarser native resolution.
  landsat: {
    scale: 30,
    // QA_PIXEL bits 0-4: fill, dilated cloud, cirrus, cloud, cloud shadow.
    clearSky: (image) => image.select('QA_PIXEL').bitwiseAnd(0b11111).eq(0),
    cloudProperty: 'CLOUD_COVER',
    cloudThreshold: 75,
    reflectanceScale: { scale: 0.0000275, offset: -0.2 },
    getCollection: (areaOfInterest, startDate, endDate) =>
      ee
        .ImageCollection('LANDSAT/LC09/C02/T1_L2')
        .merge(ee.ImageCollection('LANDSAT/LC08/C02/T1_L2'))
        .filterBounds(areaOfInterest)
        .filterDate(startDate, endDate),
    bandMap: {
      B1: 'SR_B1',
      B2: 'SR_B2',
      B3: 'SR_B3',
      B4: 'SR_B4',
      B5: 'SR_B5',
      B6: 'SR_B6',
      B7: 'SR_B7',
    },
    indexBands: {
      ndvi: ['SR_B5', 'SR_B4'],
      ndwi: ['SR_B3', 'SR_B5'],
      ndbi: ['SR_B6', 'SR_B5'],
      nbr: ['SR_B5', 'SR_B7'],
    },
    trueColor: { bands: ['SR_B4', 'SR_B3', 'SR_B2'], min: 0, max: 0.3 },
  },
  // ~500m/pixel, daily revisit. Coarse resolution but a real second/independent sensor with
  // the densest historical time-series of the three, useful for long-baseline trend context.
  modis: {
    scale: 500,
    // state_1km bits 0-1: 0 is clear. Bit 2: cloud shadow. Bits 8-9: cirrus.
    clearSky: (image) => image.select('state_1km').bitwiseAnd(0b1100000111).eq(0),
    getCollection: (areaOfInterest, startDate, endDate) =>
      ee
        .ImageCollection('MODIS/061/MOD09GA')
        .filterBounds(areaOfInterest)
        .filterDate(startDate, endDate),
    bandMap: {
      B2: 'sur_refl_b04',
      B3: 'sur_refl_b03',
      B4: 'sur_refl_b01',
      B5: 'sur_refl_b02',
      B6: 'sur_refl_b06',
      B7: 'sur_refl_b07',
    },
    indexBands: {
      ndvi: ['sur_refl_b02', 'sur_refl_b01'],
      ndwi: ['sur_refl_b04', 'sur_refl_b02'],
      ndbi: ['sur_refl_b06', 'sur_refl_b02'],
      nbr: ['sur_refl_b02', 'sur_refl_b07'],
    },
    trueColor: { bands: ['sur_refl_b01', 'sur_refl_b04', 'sur_refl_b03'], min: 0, max: 0.3 },
    reflectanceScale: { scale: 0.0001, offset: 0 },
  },
};

// Picks a thumbnail resolution scaled to the source's native pixel size, with a floor high
// enough to stay sharp in the UI's largest map cards (the before/after comparison slider in
// gis-dashboard.tsx renders at up to ~660px wide) and a ceiling to keep thumbnail payloads
// reasonable. The true-color image is bilinear-resampled (see createTrueColorImage) before this
// thumbnail is generated, so requesting more pixels than the sensor natively has still produces
// a smoothly interpolated image rather than blocky nearest-neighbor squares - the floor exists
// to avoid the browser upscaling a too-small image and looking soft/pixelated, not to avoid
// oversampling itself.
function pickThumbDimension(areaDiameterMeters: number, nativeResolutionMeters: number): number {
  const idealPixels = (areaDiameterMeters * 2) / nativeResolutionMeters;
  return Math.round(Math.min(1024, Math.max(640, idealPixels)));
}

const NO_DATA = -1;
/** With less than half the area visible, area totals say more about clouds than land. */
const MIN_CLEAR_SHARE = 0.5;
const DAY_MS = 86_400_000;

const addDays = (day: string, count: number) =>
  new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);

/** Days compared at each end: a third of the range, from 1 up to 30, so they never overlap. */
function comparisonWindowDays(start: string, end: string): number {
  const days = (Date.parse(end) - Date.parse(start)) / DAY_MS + 1;
  return Math.min(30, Math.max(1, Math.floor(days / 3)));
}

/** A picture is a nice extra: if it cannot be made, the measurements still count. */
function getThumbnailUrl(image: any, region: any, dimension: number): Promise<string | null> {
  return new Promise((resolve) => {
    image.getThumbURL(
      { dimensions: dimension, region, format: 'png' },
      (url: string | null, error?: string) => {
        if (error) {
          logger.error('thumbnail_failed', {
            scope: 'ai.flows.compute-metrics',
            error: redactSensitive(String(error)),
          });
        }
        resolve(url || null);
      }
    );
  });
}

// Sub-meter true-color aerial imagery (USDA NAIP), US coverage only. Purely additive: when the
// area of interest falls outside NAIP coverage or no scene is available, this resolves to null
// instead of failing the whole analysis.
async function tryGetNaipThumbnail(
  areaOfInterest: any,
  radiusMeters: number
): Promise<string | null> {
  try {
    const naip = ee.ImageCollection('USDA/NAIP/DOQQ').filterBounds(areaOfInterest);
    const size = await evaluateWithRetry(naip.size(), 'NAIP availability check', 1);
    if (!size) return null;

    const mostRecent = naip.sort('system:time_start', false).first();
    // NAIP is natively ~0.6-1m/pixel - bilinear resample smooths the upsampling for small AOIs.
    const vis = mostRecent
      .resample('bilinear')
      .visualize({ bands: ['R', 'G', 'B'], min: 0, max: 255 });
    const dim = pickThumbDimension(radiusMeters * 2, 1);
    return await getThumbnailUrl(vis, areaOfInterest, dim);
  } catch (err) {
    logger.error('naip_thumbnail_failed', {
      scope: 'ai.flows.compute-metrics',
      error: redactSensitive(err instanceof Error ? err.message : String(err)),
    });
    return null;
  }
}

const EARTH_RADIUS_METERS = 6371000;

function haversineMeters(a: [number, number], b: [number, number]): number {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

// A single "effective radius" for a hand-drawn polygon, reused everywhere the circle-based
// radiusMeters currently drives thumbnail resolution and classification-grid density: half the
// haversine distance across the polygon's lng/lat bounding box diagonal.
function polygonBoundingRadiusMeters(coords: [number, number][]): number {
  const lons = coords.map((c) => c[0]);
  const lats = coords.map((c) => c[1]);
  const sw: [number, number] = [Math.min(...lons), Math.min(...lats)];
  const ne: [number, number] = [Math.max(...lons), Math.max(...lats)];
  return haversineMeters(sw, ne) / 2;
}

// Planar shoelace-formula area approximation (fine at city/parcel scale) used only to reject
// absurdly large hand-drawn polygons before they ever reach Earth Engine.
function polygonAreaSqKm(coords: [number, number][]): number {
  const avgLat = coords.reduce((sum, c) => sum + c[1], 0) / coords.length;
  const metersPerDegLon = 111320 * Math.cos((avgLat * Math.PI) / 180);
  const metersPerDegLat = 110540;
  const projected = coords.map(([lon, lat]) => [lon * metersPerDegLon, lat * metersPerDegLat]);

  let area = 0;
  for (let i = 0; i < projected.length; i++) {
    const [x1, y1] = projected[i];
    const [x2, y2] = projected[(i + 1) % projected.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area / 2) / 1e6;
}

const MAX_POLYGON_AREA_SQ_KM = 100;

function centroidOf(coords: [number, number][]): [number, number] {
  const lon = coords.reduce((sum, c) => sum + c[0], 0) / coords.length;
  const lat = coords.reduce((sum, c) => sum + c[1], 0) / coords.length;
  return [lon, lat];
}

async function runEeAnalysis(input: ComputeMetricsInput): Promise<any> {
  await connectEarthEngine();

  const source = input.satelliteSource ?? 'sentinel2';
  const config = SATELLITE_CONFIGS[source];

  let point: any;
  let areaOfInterest: any;
  let radiusMeters: number;

  if (input.polygon) {
    const areaSqKm = polygonAreaSqKm(input.polygon);
    if (areaSqKm > MAX_POLYGON_AREA_SQ_KM) {
      throw new Error(
        `The drawn boundary is too large (~${areaSqKm.toFixed(1)} km²). Please draw a smaller area (up to ${MAX_POLYGON_AREA_SQ_KM} km²).`
      );
    }
    const [centroidLon, centroidLat] = centroidOf(input.polygon);
    point = ee.Geometry.Point([centroidLon, centroidLat]);
    areaOfInterest = ee.Geometry.Polygon([input.polygon]);
    radiusMeters = polygonBoundingRadiusMeters(input.polygon);
  } else {
    radiusMeters = input.radiusMeters ?? 100;
    point = ee.Geometry.Point([input.longitude, input.latitude]);
    areaOfInterest = point.buffer(radiusMeters); // Tight, field-scale area of interest.
  }

  // filterDate leaves out the end day, so ask for one more.
  const lastDay = addDays(input.endDate, 1);
  let collection = config.getCollection(areaOfInterest, input.startDate, lastDay);
  if (config.cloudProperty) {
    collection = collection.filter(ee.Filter.lt(config.cloudProperty, config.cloudThreshold));
  }

  const size = await evaluateWithRetry(collection.size(), 'size evaluation');
  if (size === 0) {
    throw new Error(
      'No valid satellite imagery found for the selected location, date range, and cloud cover settings. Try expanding the date range, choosing a different satellite source, or increasing the radius.'
    );
  }

  // Map each canonical slot to its native band for this source; slots without a match are skipped.
  const nativeToCanonical: Record<string, string> = {};
  Object.entries(config.bandMap).forEach(([canonical, native]) => {
    if (native) nativeToCanonical[native] = canonical;
  });
  const nativeBands = Object.values(config.bandMap).filter((b): b is string => !!b);

  const { scale: dnScale, offset: dnOffset } = config.reflectanceScale;
  const applyScale = (image: any) =>
    image.addBands(image.select(nativeBands).multiply(dnScale).add(dnOffset), undefined, true);

  const withMetrics = collection.map((rawImage: any) => {
    const image = applyScale(rawImage).updateMask(config.clearSky(rawImage));
    const ndvi = image.normalizedDifference(config.indexBands.ndvi).rename('NDVI');
    const ndwi = image.normalizedDifference(config.indexBands.ndwi).rename('NDWI');
    const ndbi = image.normalizedDifference(config.indexBands.ndbi).rename('NDBI');
    const nbr = image.normalizedDifference(config.indexBands.nbr).rename('NBR');
    return image.addBands([ndvi, ndwi, ndbi, nbr]).copyProperties(rawImage, ['system:time_start']);
  });

  // For a drawn polygon, average over the whole shape (a real area signal); for a circle,
  // sampling the center pixel is representative enough and cheaper.
  const timeSeriesGeometry = input.polygon ? areaOfInterest : point;

  const chartData = withMetrics
    .select(['NDVI', 'NDWI', 'NDBI', 'NBR', ...nativeBands])
    .map((image: any) => {
      const mean = image.reduceRegion({
        reducer: ee.Reducer.mean(),
        geometry: timeSeriesGeometry,
        scale: config.scale,
        maxPixels: 1e9,
        bestEffort: true,
        tileScale: 4,
      });
      const featureProps: any = {
        'system:time_start': image.get('system:time_start'),
        NDVI: mean.get('NDVI'),
        NDWI: mean.get('NDWI'),
        NDBI: mean.get('NDBI'),
        NBR: mean.get('NBR'),
      };
      nativeBands.forEach((native) => {
        featureProps[nativeToCanonical[native]] = mean.get(native);
      });
      return ee.Feature(null, featureProps);
    });

  // Compare the clear pixels of a short period at each end, not two single images: one
  // cloudy scene used to turn farmland into "water".
  const windowDays = comparisonWindowDays(input.startDate, input.endDate);
  const periods = {
    start: { from: input.startDate, to: addDays(input.startDate, windowDays - 1) },
    end: { from: addDays(input.endDate, 1 - windowDays), to: input.endDate },
  };
  const composite = (images: any, period: { from: string; to: string }) =>
    images.filterDate(period.from, addDays(period.to, 1)).median();

  const [startCount, endCount] = await Promise.all(
    [periods.start, periods.end].map((period) =>
      evaluateWithRetry(
        withMetrics.filterDate(period.from, addDays(period.to, 1)).size(),
        'image count'
      )
    )
  );
  if (!startCount || !endCount) {
    const { from, to } = startCount ? periods.end : periods.start;
    throw new Error(
      `No usable satellite image between ${from} and ${to}. Try a longer date range or another satellite.`
    );
  }

  // Keep only pixels seen at both ends, so the two areas cover the same ground.
  const startComposite = composite(withMetrics, periods.start);
  const endComposite = composite(withMetrics, periods.end);
  const seenAtBothEnds = startComposite
    .select('NDVI')
    .mask()
    .and(endComposite.select('NDVI').mask());
  const firstImage = startComposite.updateMask(seenAtBothEnds);
  const lastImage = endComposite.updateMask(seenAtBothEnds);
  const clearShare = await evaluateWithRetry(
    seenAtBothEnds
      .unmask(0)
      .rename('seen')
      .reduceRegion({
        reducer: ee.Reducer.mean(),
        geometry: areaOfInterest,
        scale: config.scale,
        bestEffort: true,
        maxPixels: 1e9,
      })
      .get('seen'),
    'clear-sky check'
  );
  if (typeof clearShare !== 'number' || clearShare < MIN_CLEAR_SHARE) {
    throw new Error(
      `Clouds hide too much of this area: only ${Math.round((clearShare || 0) * 100)}% was visible at both the start and the end. Try a longer or different date range.`
    );
  }

  // Grid scale for the classification/change-magnitude sample grids: aim for roughly a 20x20
  // grid across the area of interest, but never finer than the source's native pixel size.
  const gridScale = Math.max(config.scale, (radiusMeters * 2) / 20);

  // Real per-pixel land-cover classification grid for the end date, built from the
  // same NDVI/NDWI/NDBI thresholds used for the area stats below (0=other, 1=vegetation,
  // 2=built-up, 3=water, -1=no clear image) - sampled at a coarse scale so it stays a small, fast payload.
  const classImage = classifyLandCover(lastImage).reproject({ crs: 'EPSG:4326', scale: gridScale });
  const classGridSample = classImage.sampleRectangle({
    region: areaOfInterest,
    defaultValue: NO_DATA,
  });

  // Real per-pixel change magnitude between the start and end images (mean absolute
  // difference across NDVI/NDWI/NDBI), sampled at the same grid - not a synthetic pattern.
  const changeImage = lastImage
    .select(['NDVI', 'NDWI', 'NDBI'])
    .subtract(firstImage.select(['NDVI', 'NDWI', 'NDBI']))
    .abs()
    .reduce(ee.Reducer.mean())
    .rename('changeMag')
    .reproject({ crs: 'EPSG:4326', scale: gridScale });
  const changeGridSample = changeImage.sampleRectangle({
    region: areaOfInterest,
    defaultValue: NO_DATA,
  });

  // Split into separate evaluate() calls (rather than one combined ee.Dictionary) so a single
  // heavy computation timing out doesn't sink the whole job, and each piece can retry on its own.
  const [
    timeSeries,
    landCoverStart,
    landCoverEnd,
    regionGeoJSON,
    classGrid,
    changeGrid,
    highResMapUrl,
  ] = await Promise.all([
    evaluateWithRetry(chartData.toList(chartData.size()), 'time series evaluation'),
    evaluateWithRetry(
      calculateLandCoverStats(firstImage, areaOfInterest, config.scale),
      'start land cover evaluation'
    ),
    evaluateWithRetry(
      calculateLandCoverStats(lastImage, areaOfInterest, config.scale),
      'end land cover evaluation'
    ),
    evaluateWithRetry(areaOfInterest, 'region geometry evaluation'),
    evaluateWithRetry(classGridSample.get('classId'), 'class grid evaluation'),
    evaluateWithRetry(changeGridSample.get('changeMag'), 'change grid evaluation'),
    tryGetNaipThumbnail(areaOfInterest, radiusMeters),
  ]);

  if (!timeSeries || !Array.isArray(timeSeries))
    throw new Error('No time-series data returned from Earth Engine.');
  if (!landCoverStart || !landCoverEnd)
    throw new Error(
      'Could not compute land cover analysis. The area might be too small or lack valid imagery at the start/end dates.'
    );
  if (!regionGeoJSON) throw new Error('Could not evaluate the region geometry for map generation.');

  const result: any = {
    periods,
    clearShare,
    timeSeries,
    landCoverStart,
    landCoverEnd,
    regionGeoJSON,
    classGrid,
    changeGrid,
    satelliteSource: source,
    radiusMeters,
    polygon: input.polygon,
  };
  if (highResMapUrl) result.highResMapUrl = highResMapUrl;

  // Resample before compositing: a composite has no pixel grid of its own to smooth.
  const smooth = collection.map((image: any) =>
    applyScale(image).updateMask(config.clearSky(image)).resample('bilinear')
  );
  const dimension = pickThumbDimension(radiusMeters * 2, config.scale);
  const thumbnail = (period: { from: string; to: string }) =>
    getThumbnailUrl(
      composite(smooth, period).visualize({ ...config.trueColor, gamma: 1.4 }),
      regionGeoJSON,
      dimension
    );
  [result.beforeMapUrl, result.afterMapUrl] = await Promise.all([
    thumbnail(periods.start),
    thumbnail(periods.end),
  ]);

  return result;
}

// Shared NDVI/NDWI/NDBI thresholds: single source of truth for what counts as
// vegetation/water/built-up/other, used both for the area stats and the pixel-grid classification.
const classifyLandCover = (image: any) => {
  const ndvi = image.select('NDVI');
  const ndwi = image.select('NDWI');
  const ndbi = image.select('NDBI');

  const water = ndwi.gt(0.0);
  const vegetation = ndvi.gt(0.2).and(water.not());
  const builtUp = ndbi.gt(0.0).and(vegetation.not()).and(water.not());

  // classId: 0 = other, 1 = vegetation, 2 = built-up, 3 = water
  return ee
    .Image(0)
    .updateMask(ndvi.mask())
    .where(vegetation, 1)
    .where(builtUp, 2)
    .where(water, 3)
    .rename('classId')
    .toInt();
};

const calculateLandCoverStats = (image: any, areaOfInterest: any, scale: number) => {
  const ndvi = image.select('NDVI');
  const ndwi = image.select('NDWI');
  const ndbi = image.select('NDBI');

  const water = ndwi.gt(0.0);
  const vegetation = ndvi.gt(0.2).and(water.not());
  const builtUp = ndbi.gt(0.0).and(vegetation.not()).and(water.not());
  const other = water.not().and(vegetation.not()).and(builtUp.not());

  const areaImage = ee.Image.pixelArea().divide(1e6); // to sq km

  const calculateArea = (cover: any) =>
    cover
      .multiply(areaImage)
      .reduceRegion({
        reducer: ee.Reducer.sum(),
        geometry: areaOfInterest,
        scale,
        maxPixels: 1e10,
        bestEffort: true,
        tileScale: 4,
      })
      .get(cover.bandNames().get(0));

  return ee.Dictionary({
    vegetation: calculateArea(vegetation),
    water: calculateArea(water),
    builtUp: calculateArea(builtUp),
    other: calculateArea(other),
  });
};

const computeMetricsFlow = async (input: ComputeMetricsInput, jobId: string) => {
  try {
    const [eeData, weatherData] = await Promise.all([
      runEeAnalysis(input),
      getHistoricalWeather(input.latitude, input.longitude, input.startDate, input.endDate).catch(
        (error: unknown) => {
          logger.warn('historical_weather_unavailable', {
            scope: 'ai.flows.compute-metrics',
            error: redactSensitive(error instanceof Error ? error.message : String(error)),
          });
          return null;
        }
      ),
    ]);

    const historicalWeatherResult: HistoricalDataPoint[] = weatherData
      ? weatherData.daily.time.map((date, index) => ({
          date: date,
          temperature: weatherData.daily.temperature_2m_mean[index],
          precipitation: weatherData.daily.precipitation_sum[index],
        }))
      : [];

    const allBands = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B8A', 'B9', 'B11', 'B12'];
    const timeSeriesResult: any = {
      NDVI: [],
      NDWI: [],
      NDBI: [],
      NBR: [],
      ...Object.fromEntries(allBands.map((band) => [band, []])),
    };

    eeData.timeSeries.forEach((feature: any) => {
      // Clouds hid the place on that day.
      if (typeof feature.properties.NDVI !== 'number') return;
      const date = new Date(feature.properties['system:time_start']).toISOString();
      timeSeriesResult.NDVI.push({ date, value: feature.properties.NDVI ?? null });
      timeSeriesResult.NDWI.push({ date, value: feature.properties.NDWI ?? null });
      timeSeriesResult.NDBI.push({ date, value: feature.properties.NDBI ?? null });
      timeSeriesResult.NBR.push({ date, value: feature.properties.NBR ?? null });
      allBands.forEach((band) => {
        // Bands the current satellite source has no native equivalent for simply never appear
        // as feature properties (see nativeToCanonical in runEeAnalysis) - skip them entirely
        // rather than pushing synthetic null points.
        if (band in feature.properties) {
          timeSeriesResult[band].push({ date, value: feature.properties[band] ?? null });
        }
      });
    });

    Object.keys(timeSeriesResult).forEach((key) => {
      timeSeriesResult[key].sort(
        (a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime()
      );
    });

    const start = eeData.landCoverStart;
    const end = eeData.landCoverEnd;

    if (!start || !end) {
      throw new Error(
        'Land cover data could not be computed for the start or end of the date range.'
      );
    }

    const landCoverAnalysis = {
      vegetation: {
        startArea: start.vegetation,
        endArea: end.vegetation,
        absoluteChange: end.vegetation - start.vegetation,
        percentageChange: getPercentageChange(start.vegetation, end.vegetation),
      },
      water: {
        startArea: start.water,
        endArea: end.water,
        absoluteChange: end.water - start.water,
        percentageChange: getPercentageChange(start.water, end.water),
      },
      builtUp: {
        startArea: start.builtUp,
        endArea: end.builtUp,
        absoluteChange: end.builtUp - start.builtUp,
        percentageChange: getPercentageChange(start.builtUp, end.builtUp),
      },
      other: {
        startArea: start.other,
        endArea: end.other,
        absoluteChange: end.other - start.other,
        percentageChange: getPercentageChange(start.other, end.other),
      },
      beforeMapUrl: eeData.beforeMapUrl,
      afterMapUrl: eeData.afterMapUrl,
      ...(eeData.highResMapUrl ? { highResMapUrl: eeData.highResMapUrl } : {}),
    };

    // Prepare data for AI Change Analysis
    const metricsForAI = ['NDVI', 'NDWI', 'NDBI', 'NBR'].map((name) => {
      const values: any[] = timeSeriesResult[name];
      if (values.length === 0)
        return { name, value: null, change: null, trend: 'unknown' as const };

      const firstVal = values[0].value;
      const lastVal = values[values.length - 1].value;
      if (firstVal === null || lastVal === null)
        return { name, value: lastVal, change: null, trend: 'unknown' as const };
      const change = lastVal - firstVal;

      let trend: 'increasing' | 'decreasing' | 'stable' | 'unknown' = 'stable';
      if (change > 0.05) trend = 'increasing';
      else if (change < -0.05) trend = 'decreasing';

      return {
        name,
        value: lastVal,
        change,
        trend,
      };
    });

    // Run AI Change Analysis
    let changeAnalysisResult: AnalyzeChangeOutput | undefined;
    try {
      changeAnalysisResult = await analyzeChange({
        location: {
          latitude: input.latitude,
          longitude: input.longitude,
        },
        dateRange: {
          start: input.startDate,
          end: input.endDate,
        },
        metrics: metricsForAI,
      });
    } catch (aiError) {
      console.error('AI Change Analysis Failed:', aiError);
      // We continue without the analysis result, rather than failing the whole job.
    }

    // Real classification grid sampled directly from the same NDVI/NDWI/NDBI thresholds used for
    // landCoverAnalysis above (see classifyLandCover in this file) - no model, no synthetic data.
    const classGrid: number[][] = Array.isArray(eeData.classGrid) ? eeData.classGrid : [];
    const gridHeight = classGrid.length;
    const gridWidth = gridHeight > 0 ? classGrid[0].length : 0;
    const mask = classGrid.flat();

    const segmentationInference =
      gridWidth > 0 && gridHeight > 0
        ? {
            mask,
            width: gridWidth,
            height: gridHeight,
            cloudFreeShare: eeData.clearShare,
          }
        : undefined;

    // Real per-pixel change-magnitude grid (mean |NDVI/NDWI/NDBI difference| between the start and
    // end images), normalized 0-1 against its own max so the heatmap has visual contrast.
    const rawChangeGrid: number[][] = Array.isArray(eeData.changeGrid) ? eeData.changeGrid : [];
    const changeHeight = rawChangeGrid.length;
    const changeWidth = changeHeight > 0 ? rawChangeGrid[0].length : 0;
    const flatChange = rawChangeGrid.flat();
    const maxChange = flatChange.reduce((max, v) => Math.max(max, v), 0);
    const relative = (v: number) => (v === NO_DATA ? NO_DATA : maxChange > 0 ? v / maxChange : 0);
    const changeHeatmap =
      changeWidth > 0 && changeHeight > 0
        ? {
            grid: flatChange.map(relative),
            width: changeWidth,
            height: changeHeight,
          }
        : undefined;

    const finalResult = {
      latitude: input.latitude,
      longitude: input.longitude,
      satelliteSource: eeData.satelliteSource,
      radiusMeters: eeData.radiusMeters,
      polygon: eeData.polygon,
      periods: eeData.periods,
      timeSeries: timeSeriesResult,
      landCover: landCoverAnalysis,
      historicalWeather: historicalWeatherResult,
      changeAnalysis: changeAnalysisResult,
      segmentationInference,
      changeHeatmap,
    };

    await saveJob(jobId, {
      status: 'completed',
      data: finalResult,
      completed_at: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error(`Error in computeMetricsFlow for job ${jobId}:`, error);
    await saveJob(jobId, {
      status: 'error',
      error: error.message || 'An unknown error occurred during computation.',
      failed_at: new Date().toISOString(),
    });
  }
};
