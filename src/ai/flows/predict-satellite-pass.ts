'use server';

import ee from '@google/earthengine';
import { getCache, setCache } from '@/ai/cache';
import { nextPass, type Acquisition } from '@/lib/data/satellite-pass';
import { connectEarthEngine, evaluateWithRetry } from '@/lib/earth-engine';

export type PredictSatellitePassInput = { latitude: number; longitude: number };

export type PredictSatellitePassOutput = {
  satelliteName: string;
  /** ISO time of the estimated pass. */
  passTime: string;
  /** ISO time of the real image the estimate is based on. */
  basedOnImage: string;
};

const REPEAT_DAYS: Record<string, number> = {
  LANDSAT_8: 16,
  LANDSAT_9: 16,
  'Sentinel-2A': 10,
  'Sentinel-2B': 10,
  'Sentinel-2C': 10,
};
/** Long enough to see every track, short enough to leave out retired satellites. */
const LOOKBACK_DAYS = 45;

const SOURCES = [
  { collection: 'LANDSAT/LC08/C02/T1_RT_TOA', satellite: 'SPACECRAFT_ID', track: 'WRS_PATH' },
  { collection: 'LANDSAT/LC09/C02/T1_TOA', satellite: 'SPACECRAFT_ID', track: 'WRS_PATH' },
  {
    collection: 'COPERNICUS/S2_HARMONIZED',
    satellite: 'SPACECRAFT_NAME',
    track: 'SENSING_ORBIT_NUMBER',
  },
];

async function recentImages(latitude: number, longitude: number): Promise<Acquisition[]> {
  await connectEarthEngine();
  const now = Date.now();
  const point = ee.Geometry.Point([longitude, latitude]);
  const lists = await Promise.all(
    SOURCES.map(async ({ collection, satellite, track }) => {
      const images = ee
        .ImageCollection(collection)
        .filterBounds(point)
        .filterDate(now - LOOKBACK_DAYS * 86_400_000, now);
      const [satellites, tracks, times] = await evaluateWithRetry(
        ee.List(
          [satellite, track, 'system:time_start'].map((property) =>
            images.aggregate_array(property)
          )
        ),
        'recent image dates',
        1
      );
      return (times as number[]).map((time, i) => ({
        satellite: String(satellites[i]),
        track: String(tracks[i]),
        time,
      }));
    })
  );
  return lists.flat();
}

export async function predictSatellitePass({
  latitude,
  longitude,
}: PredictSatellitePassInput): Promise<PredictSatellitePassOutput> {
  const cacheKey = `satellite-images-${latitude.toFixed(2)}-${longitude.toFixed(2)}`;
  const cached = getCache<Acquisition[]>(cacheKey);
  const images = cached.state === 'hit' ? cached.data : await recentImages(latitude, longitude);
  if (cached.state !== 'hit') setCache(cacheKey, images);

  const pass = nextPass(images, REPEAT_DAYS, Date.now());
  if (!pass) {
    throw new Error('No recent satellite images of this location, so no pass can be estimated.');
  }
  return {
    satelliteName: pass.satellite.replace('LANDSAT_', 'Landsat '),
    passTime: new Date(pass.time).toISOString(),
    basedOnImage: new Date(pass.basedOn).toISOString(),
  };
}
