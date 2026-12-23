import type { AnalysisResult } from '@/lib/types';

/** The analysed area as a GeoJSON file: the drawn boundary, or the centre point. */
export function analysisToGeoJson(result: AnalysisResult, properties: Record<string, unknown>) {
  const { latitude, longitude, polygon, radiusMeters } = result;
  if (!polygon && (latitude === undefined || longitude === undefined)) {
    throw new Error('This analysis has no stored location.');
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: polygon
          ? { type: 'Polygon', coordinates: [polygon] }
          : { type: 'Point', coordinates: [longitude, latitude] },
        properties: {
          ...properties,
          satelliteSource: result.satelliteSource,
          ...(polygon ? {} : { radiusMeters }),
        },
      },
    ],
  };
}

/** Dates of the first and last satellite image actually used. */
export function imageDates(result: AnalysisResult): { first?: string; last?: string } {
  const dates = result.timeSeries.NDVI.map((point) => point.date.slice(0, 10));
  return { first: dates[0], last: dates[dates.length - 1] };
}
