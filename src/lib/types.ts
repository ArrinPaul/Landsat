import type { DateRange } from 'react-day-picker';
import { z } from 'zod';
import type { PredictSoilMoistureOutput } from '@/ai/flows/predict-soil-moisture';
import type { AnalyzeChangeOutput } from '@/ai/flows/analyze-change';

export const ChatMessageSchema = z.object({
  role: z.enum(['user', 'model']),
  content: z.string(),
});

export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export interface DataPoint {
  date: string; // Should be a date string that can be parsed by new Date()
  value: number | null;
}

export interface GroundTruthDataPoint {
  date: string;
  value: number;
}

export interface MetricData {
  name: string;
  timeSeries: DataPoint[];
  firstValue: number | null;
  lastValue: number | null;
  percentageChange: number | null;
  n: number;
  insight?: string;
  groundTruth?: GroundTruthDataPoint[];
}

export type { PredictSatellitePassOutput as SatellitePassData } from '@/ai/flows/predict-satellite-pass';

export interface HourlyForecast {
  time: string;
  temperature: number;
  conditions: string;
  iconName: string;
}

export interface WeatherData {
  current: {
    temperature: number;
    conditions: string;
    humidity: number;
    windSpeed: number;
    iconName: string;
  };
  forecast: HourlyForecast[];
  summary: string;
}

export type LocationMode = 'radius' | 'polygon';

export interface HistoryEntry {
  id: string;
  lat: string;
  lon: string;
  locationDesc: string;
  dateRange?: DateRange;
  timestamp: Date;
  radiusMeters?: number;
  satelliteSource?: SatelliteSource;
  mode?: LocationMode;
  /** A user-drawn boundary: closed ring of [lng, lat] pairs. */
  polygon?: [number, number][];
}

export interface Crop {
  name: string;
  reason: string;
}

export interface CropPlan {
  suitableCrops: Crop[];
  plantingWindow: {
    start: string;
    end: string;
  };
  cooperativeFarmingSuggestion: string;
}

export interface IrrigationSchedule {
  recommendation: string;
  nextIrrigationDate: string;
  wateringDepthInches: number;
  notes: string;
}

export type SoilMoisturePrediction = PredictSoilMoistureOutput;

export type { CropConditions } from '@/ai/flows/assess-growing-conditions';

export type { SuggestCropOutput } from '@/ai/flows/suggest-crop';

// New Types for Land Cover Analysis
export interface LandCoverStat {
  area: number;
}

export interface LandCoverChangeStat {
  startArea: number;
  endArea: number;
  absoluteChange: number;
  percentageChange: number;
}

export interface LandCoverAnalysis {
  vegetation: LandCoverChangeStat;
  water: LandCoverChangeStat;
  builtUp: LandCoverChangeStat;
  other: LandCoverChangeStat;
  /** null when Earth Engine could not make the picture. */
  beforeMapUrl: string | null;
  afterMapUrl: string | null;
  /** Optional sub-meter true-color NAIP thumbnail (US coverage only). */
  highResMapUrl?: string;
}

export type SatelliteSource = 'sentinel2' | 'landsat' | 'modis';

export interface TimeSeriesData {
  NDVI: DataPoint[];
  NDWI: DataPoint[];
  NDBI: DataPoint[];
  NBR: DataPoint[];
  B1: DataPoint[];
  B2: DataPoint[];
  B3: DataPoint[];
  B4: DataPoint[];
  B5: DataPoint[];
  B6: DataPoint[];
  B7: DataPoint[];
  B8: DataPoint[];
  B8A: DataPoint[];
  B9: DataPoint[];
  B11: DataPoint[];
  B12: DataPoint[];
}

export interface HistoricalDataPoint {
  date: string;
  temperature: number | null;
  precipitation: number | null;
}

export interface AnalysisResult {
  /** The days compared at each end. */
  periods?: Record<'start' | 'end', { from: string; to: string }>;
  latitude?: number;
  longitude?: number;
  satelliteSource?: SatelliteSource;
  radiusMeters?: number;
  polygon?: [number, number][];
  timeSeries: TimeSeriesData;
  landCover: LandCoverAnalysis;
  historicalWeather: HistoricalDataPoint[];
  changeAnalysis?: AnalyzeChangeOutput; // Add this line
  segmentationInference?: {
    mask: number[];
    width: number;
    height: number;
    /** Share of the area visible at both the start and the end, 0 to 1. */
    cloudFreeShare: number;
  };
  changeHeatmap?: {
    grid: number[];
    width: number;
    height: number;
  };
}

export type { DroughtFloodRiskOutput as DroughtFloodRisk } from '@/ai/flows/analyze-drought-flood-risk';

export type { AdvancedCropAdvice } from '@/ai/flows/get-advanced-crop-advice';

// New type for Scenario Analysis
export interface ScenarioAnalysis {
  scenario: string;
  likelyImpact: string;
}
