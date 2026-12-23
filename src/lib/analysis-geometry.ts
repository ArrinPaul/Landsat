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

/** The periods compared at the start and end, as text. */
export function comparedPeriods(result: AnalysisResult): { first?: string; last?: string } {
  const text = (p?: { from: string; to: string }) =>
    p && (p.from === p.to ? p.from : `${p.from} to ${p.to}`);
  return { first: text(result.periods?.start), last: text(result.periods?.end) };
}
