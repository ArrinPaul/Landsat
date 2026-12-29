import { describe, expect, it } from 'vitest';
import { analysisToGeoJson } from '@/lib/analysis-geometry';

const base = { satelliteSource: 'landsat', radiusMeters: 100 } as any;

describe('GeoJSON export', () => {
  it('uses the analysed point, in longitude, latitude order', () => {
    const file = analysisToGeoJson({ ...base, latitude: 30.9, longitude: 75.85 }, {});
    expect(file.features[0].geometry).toEqual({ type: 'Point', coordinates: [75.85, 30.9] });
  });

  it('uses the drawn boundary when there is one', () => {
    const polygon = [
      [1, 2],
      [3, 4],
      [5, 6],
      [1, 2],
    ];
    const file = analysisToGeoJson({ ...base, latitude: 1, longitude: 1, polygon }, {});
    expect(file.features[0].geometry).toEqual({ type: 'Polygon', coordinates: [polygon] });
  });

  it('refuses to invent a location', () => {
    expect(() => analysisToGeoJson(base, {})).toThrow();
  });
});
