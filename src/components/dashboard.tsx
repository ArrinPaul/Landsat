'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import {} from 'next/link';
import { addDays, format, formatISO } from 'date-fns';
import type { DateRange } from 'react-day-picker';
import { InputPanel } from '@/components/input-panel';
import { SummaryCards } from '@/components/summary-cards';
import { MetricsTable } from '@/components/metrics-table';
import { Visualizations } from '@/components/visualizations';
import { WeatherReport } from '@/components/weather-report';
import { LandCoverAnalysis } from '@/components/land-cover-analysis';
import { HISTORY_STORAGE_KEY } from '@/lib/local-data';
import { useToast } from '@/hooks/use-toast';
import type {
  GroundTruthDataPoint,
  SatellitePassData,
  WeatherData,
  HistoryEntry,
  AnalysisResult,
  SatelliteSource,
  LocationMode,
} from '@/lib/types';
import {
  appendUserHistoryAction,
  listUserHistoryAction,
  predictSatellitePassAction,
  getWeatherReportAction,
  startMetricsComputationAction,
  getMetricsResultAction,
} from '@/lib/actions';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card';
import { Map, Loader2, AlertTriangle } from 'lucide-react';
import { settle } from '@/lib/utils';
import { useLanguage } from '@/hooks/use-language';
import { Chatbot } from './chatbot';
import { MonitoringCard } from './monitoring-card';
import { ChangeInsightCard } from './change-insight-card';
import { Progress } from '@/components/ui/progress';
import { GISDashboard } from '@/components/gis-dashboard';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PredictTabContent } from '@/components/predict-content';
import { CropAdvisorTabContent } from '@/components/crop-advisor-content';

type ComputationStatus = 'idle' | 'computing' | 'polling' | 'completed' | 'error';

type StoredHistoryEntry = {
  id: string;
  lat: string;
  lon: string;
  locationDesc: string;
  timestamp: string;
  dateFrom?: string;
  dateTo?: string;
  radiusMeters?: number;
  satelliteSource?: SatelliteSource;
  mode?: LocationMode;
  polygon?: [number, number][];
};

export function Dashboard() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [lat, setLat] = useState('40.7128');
  const [lon, setLon] = useState('-74.0060');
  const [locationDesc, setLocationDesc] = useState('New York City');
  const [radiusMeters, setRadiusMeters] = useState(100);
  const [satelliteSource, setSatelliteSource] = useState<SatelliteSource>('sentinel2');
  const [mode, setMode] = useState<LocationMode>('radius');
  const [polygon, setPolygon] = useState<[number, number][] | null>(null);
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: addDays(new Date(), -365),
    to: new Date(),
  });
  const [groundTruthData, setGroundTruthData] = useState<GroundTruthDataPoint[] | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [errorState, setErrorState] = useState<string | null>(null);
  const [computationStatus, setComputationStatus] = useState<ComputationStatus>('idle');
  const [progress, setProgress] = useState(0);
  const [selectedMetric, setSelectedMetric] = useState<string>('NDVI');
  const [nextPass, setNextPass] = useState<SatellitePassData | null>(null);
  const [isFetchingPass, setIsFetchingPass] = useState(false);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [isFetchingWeather, setIsFetchingWeather] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    // Read first: the effect below saves the still empty list over it.
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    void (async () => {
      const remoteHistory = await settle(listUserHistoryAction('dashboard', 10));
      if (remoteHistory.data && remoteHistory.data.length > 0) {
        const restoredRemote = remoteHistory.data
          .map((item) => {
            const payload = item.payload as Record<string, string | undefined>;
            return {
              id: item.id,
              lat: payload.lat || '0',
              lon: payload.lon || '0',
              locationDesc: payload.locationDesc || 'Unknown',
              timestamp: new Date(item.createdAt),
              dateRange: {
                from: payload.dateFrom ? new Date(payload.dateFrom) : undefined,
                to: payload.dateTo ? new Date(payload.dateTo) : undefined,
              },
              radiusMeters: payload.radiusMeters ? Number(payload.radiusMeters) : undefined,
              satelliteSource: payload.satelliteSource as SatelliteSource | undefined,
              mode: payload.mode as LocationMode | undefined,
              polygon: Array.isArray((item.payload as any).polygon)
                ? (item.payload as any).polygon
                : undefined,
            } as HistoryEntry;
          })
          .filter((entry) => !!entry.dateRange?.from && !!entry.dateRange?.to);

        setHistory(restoredRemote);
        return;
      }

      if (!raw) {
        return;
      }
      try {
        const parsed = JSON.parse(raw) as StoredHistoryEntry[];
        const restored: HistoryEntry[] = parsed.map((entry) => ({
          id: entry.id,
          lat: entry.lat,
          lon: entry.lon,
          locationDesc: entry.locationDesc,
          timestamp: new Date(entry.timestamp),
          dateRange: {
            from: entry.dateFrom ? new Date(entry.dateFrom) : undefined,
            to: entry.dateTo ? new Date(entry.dateTo) : undefined,
          },
          radiusMeters: entry.radiusMeters,
          satelliteSource: entry.satelliteSource,
          mode: entry.mode,
          polygon: entry.polygon,
        }));
        setHistory(restored.filter((entry) => !!entry.dateRange?.from && !!entry.dateRange?.to));
      } catch {
        window.localStorage.removeItem(HISTORY_STORAGE_KEY);
      }
    })();
  }, []);

  useEffect(() => {
    const serializable: StoredHistoryEntry[] = history.map((entry) => ({
      id: entry.id,
      lat: entry.lat,
      lon: entry.lon,
      locationDesc: entry.locationDesc,
      timestamp: entry.timestamp.toISOString(),
      dateFrom: entry.dateRange?.from?.toISOString(),
      dateTo: entry.dateRange?.to?.toISOString(),
      radiusMeters: entry.radiusMeters,
      satelliteSource: entry.satelliteSource,
      mode: entry.mode,
      polygon: entry.polygon,
    }));
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(serializable));
  }, [history]);

  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const pollingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
      if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);
    };
  }, []);

  const pollForResults = useCallback(
    async (
      jobId: string,
      currentLat: string,
      currentLon: string,
      currentLocationDesc: string,
      currentDateRangeFrom: Date,
      currentDateRangeTo: Date
    ) => {
      if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
      if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);

      const pollStartTime = Date.now();
      const MAX_FAILED_POLLS = 6; // 30 seconds, longer than a redeploy's switch-over
      let failedPolls = 0;
      const POLLING_TIMEOUT = 120000; // 2 minutes

      pollingTimeoutRef.current = setTimeout(() => {
        if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
        setErrorState('Analysis is taking longer than expected. Please try again later.');
        setComputationStatus('error');
        toast({
          title: 'Polling Timeout',
          description: 'Did not get a result within 2 minutes.',
          variant: 'destructive',
        });
      }, POLLING_TIMEOUT);

      pollingIntervalRef.current = setInterval(async () => {
        const elapsedTime = Date.now() - pollStartTime;
        setProgress(Math.min(95, (elapsedTime / POLLING_TIMEOUT) * 100)); // Cap progress at 95% until completion

        const response = await getMetricsResultAction(
          jobId,
          parseFloat(currentLat),
          parseFloat(currentLon),
          currentLocationDesc,
          formatISO(currentDateRangeFrom, { representation: 'date' }),
          formatISO(currentDateRangeTo, { representation: 'date' })
        ).catch(() => null);
        // A lost or refused check is not a failed analysis: ask again before giving up.
        failedPolls = response?.data ? 0 : failedPolls + 1;
        if (!response || (response.error && failedPolls < MAX_FAILED_POLLS)) return;

        if (response.data) {
          if (response.data.status === 'completed') {
            if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
            if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);
            setProgress(100);
            setAnalysisResult(response.data.result || null);
            setComputationStatus('completed');
            toast({
              title: t('dashboard.compute.success.title'),
              description: t('dashboard.compute.success.description'),
            });
          } else if (response.data.status === 'error') {
            if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
            if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);
            setErrorState(response.data.error || 'An unknown error occurred.');
            setComputationStatus('error');
            toast({
              title: t('dashboard.error.compute.title'),
              description: response.data.error,
              variant: 'destructive',
            });
          }
        } else if (response.error) {
          if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
          if (pollingTimeoutRef.current) clearTimeout(pollingTimeoutRef.current);
          setErrorState(response.error);
          setComputationStatus('error');
        }
      }, 5000); // Poll every 5 seconds
    },
    [toast, t]
  );

  const handleCompute = useCallback(async () => {
    if (mode === 'polygon' && (!polygon || polygon.length < 4)) {
      toast({
        title: 'No boundary drawn',
        description: 'Draw a boundary on the map before computing metrics.',
        variant: 'destructive',
      });
      return;
    }
    if (mode === 'radius' && (!lat || !lon)) {
      toast({
        title: t('dashboard.error.invalidCoords.title'),
        description: t('dashboard.error.invalidCoords.description'),
        variant: 'destructive',
      });
      return;
    }
    if (!dateRange || !dateRange.from || !dateRange.to) {
      toast({
        title: t('dashboard.error.noDate.title'),
        description: t('dashboard.error.noDate.description'),
        variant: 'destructive',
      });
      return;
    }

    // Point-based calls (weather, satellite pass, crop advisor) always need a single lat/lon -
    // when drawing a boundary, use the polygon's centroid.
    const effectiveLat =
      mode === 'polygon' && polygon
        ? (polygon.reduce((sum, [, plat]) => sum + plat, 0) / polygon.length).toFixed(6)
        : lat;
    const effectiveLon =
      mode === 'polygon' && polygon
        ? (polygon.reduce((sum, [plon]) => sum + plon, 0) / polygon.length).toFixed(6)
        : lon;

    setComputationStatus('computing');
    setProgress(5);
    setAnalysisResult(null);
    setErrorState(null);
    setNextPass(null);
    setWeather(null);

    const newHistoryEntry: HistoryEntry = {
      id: new Date().toISOString(),
      lat: effectiveLat,
      lon: effectiveLon,
      locationDesc,
      dateRange,
      timestamp: new Date(),
      radiusMeters,
      satelliteSource,
      mode,
      polygon: mode === 'polygon' ? (polygon ?? undefined) : undefined,
    };
    setHistory((prev) => [newHistoryEntry, ...prev.slice(0, 9)]);
    void settle(
      appendUserHistoryAction('dashboard', {
        lat: effectiveLat,
        lon: effectiveLon,
        locationDesc,
        dateFrom: dateRange.from?.toISOString(),
        dateTo: dateRange.to?.toISOString(),
        radiusMeters,
        satelliteSource,
        mode,
        polygon: mode === 'polygon' ? polygon : undefined,
      })
    );

    // Don't await ancillary data, let it fetch in the background
    setIsFetchingPass(true);
    predictSatellitePassAction({
      latitude: parseFloat(effectiveLat),
      longitude: parseFloat(effectiveLon),
    })
      .then((res) => setNextPass(res.data))
      .catch((err) => console.error('Failed to fetch satellite pass:', err))
      .finally(() => setIsFetchingPass(false));

    setIsFetchingWeather(true);
    getWeatherReportAction({
      latitude: parseFloat(effectiveLat),
      longitude: parseFloat(effectiveLon),
    })
      .then((res) => setWeather(res.data))
      .catch((err) => console.error('Failed to fetch weather report:', err))
      .finally(() => setIsFetchingWeather(false));

    setProgress(15);

    const result = await settle(
      startMetricsComputationAction({
        latitude: parseFloat(effectiveLat),
        longitude: parseFloat(effectiveLon),
        startDate: formatISO(dateRange.from, { representation: 'date' }),
        endDate: formatISO(dateRange.to, { representation: 'date' }),
        radiusMeters,
        satelliteSource,
        ...(mode === 'polygon' && polygon ? { polygon } : {}),
      })
    );

    if (result.error || !result.data) {
      setErrorState(result.error || t('dashboard.error.compute.description'));
      setComputationStatus('error');
      toast({
        title: 'Failed to Start Computation',
        description: result.error || t('dashboard.error.compute.description'),
        variant: 'destructive',
      });
    } else {
      setComputationStatus('polling');
      setProgress(25);
      pollForResults(
        result.data.jobId,
        effectiveLat,
        effectiveLon,
        locationDesc,
        dateRange.from,
        dateRange.to
      );
    }
  }, [
    lat,
    lon,
    locationDesc,
    dateRange,
    radiusMeters,
    satelliteSource,
    mode,
    polygon,
    toast,
    t,
    pollForResults,
  ]);

  const handleHistorySelect = (entry: HistoryEntry) => {
    setLat(entry.lat);
    setLon(entry.lon);
    setLocationDesc(entry.locationDesc);
    setDateRange(entry.dateRange);
    if (entry.radiusMeters) setRadiusMeters(entry.radiusMeters);
    if (entry.satelliteSource) setSatelliteSource(entry.satelliteSource);
    setMode(entry.mode ?? 'radius');
    setPolygon(entry.polygon ?? null);
    toast({
      title: t('dashboard.history.toast.title'),
      description: t('dashboard.history.toast.description', { location: entry.locationDesc }),
    });
  };

  const dateRangeString =
    dateRange?.from && dateRange?.to
      ? `${format(dateRange.from, 'LLL dd, y')} - ${format(dateRange.to, 'LLL dd, y')}`
      : 'N/A';

  const isProcessing = computationStatus === 'computing' || computationStatus === 'polling';

  const renderContent = () => {
    if (isProcessing) {
      const messages = {
        computing: 'Connecting to satellite data stream...',
        polling: 'Analyzing environmental metrics...',
      };
      return (
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col items-center justify-center h-48 gap-4">
              <Loader2 className="h-12 w-12 animate-spin text-primary" />
              <p className="text-muted-foreground">{messages[computationStatus]}</p>
              <Progress value={progress} className="w-3/4" />
            </div>
          </CardContent>
        </Card>
      );
    }

    if (computationStatus === 'idle') {
      return (
        <Card className="text-center py-16">
          <CardHeader>
            <div className="mx-auto bg-primary/10 text-primary p-3 rounded-full w-fit">
              <Map className="h-10 w-10" />
            </div>
            <CardTitle>{t('dashboard.welcome.title')}</CardTitle>
            <CardDescription className="max-w-md mx-auto">
              {t('dashboard.welcome.description')}
            </CardDescription>
          </CardHeader>
        </Card>
      );
    }

    if (computationStatus === 'error') {
      return (
        <Card className="text-center py-16 border-destructive">
          <CardHeader>
            <div className="mx-auto bg-destructive/10 text-destructive p-3 rounded-full w-fit">
              <AlertTriangle className="h-10 w-10" />
            </div>
            <CardTitle>{t('dashboard.error.compute.title')}</CardTitle>
            <CardDescription className="max-w-md mx-auto text-destructive">
              {errorState}
            </CardDescription>
          </CardHeader>
        </Card>
      );
    }

    if (computationStatus === 'completed' && analysisResult) {
      return (
        <Tabs defaultValue="overview" className="space-y-6">
          <TabsList className="grid w-full sm:w-auto grid-cols-1 md:grid-cols-3">
            <TabsTrigger value="overview">Overview & Analysis</TabsTrigger>
            <TabsTrigger value="predict">AI Predict</TabsTrigger>
            <TabsTrigger value="crop-advisor">Crop Advisor</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-6">
            {analysisResult.changeAnalysis && (
              <ChangeInsightCard changeAnalysis={analysisResult.changeAnalysis} />
            )}
            <div className="grid items-start gap-6 lg:grid-cols-1 xl:grid-cols-4">
              <div className="xl:col-span-3 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                <SummaryCards landCover={analysisResult.landCover} />
              </div>
              <div className="xl:col-span-1 grid gap-6">
                <WeatherReport
                  weather={weather}
                  isLoading={isFetchingWeather}
                  showForecast={false}
                />
                <MonitoringCard nextPass={nextPass} isLoading={isFetchingPass} />
              </div>
            </div>

            <LandCoverAnalysis landCover={analysisResult.landCover} />

            <MetricsTable
              analysisResult={analysisResult}
              location={`${lat}, ${lon}`}
              dateRange={dateRangeString}
            />

            <Visualizations
              analysisResult={analysisResult}
              groundTruthData={groundTruthData}
              selectedMetric={selectedMetric}
              setSelectedMetric={setSelectedMetric}
            />

            <GISDashboard analysisResult={analysisResult} locationLabel={locationDesc} />
          </TabsContent>

          <TabsContent value="predict">
            <PredictTabContent lat={lat} lon={lon} />
          </TabsContent>

          <TabsContent value="crop-advisor">
            <CropAdvisorTabContent lat={lat} lon={lon} locationDesc={locationDesc} />
          </TabsContent>
        </Tabs>
      );
    }

    return null;
  };

  return (
    <div className="container overflow-x-hidden px-4 md:px-6 py-6 space-y-6">
      <InputPanel
        lat={lat}
        setLat={setLat}
        lon={lon}
        setLon={setLon}
        locationDesc={locationDesc}
        setLocationDesc={setLocationDesc}
        dateRange={dateRange}
        setDateRange={setDateRange}
        radiusMeters={radiusMeters}
        setRadiusMeters={setRadiusMeters}
        satelliteSource={satelliteSource}
        setSatelliteSource={setSatelliteSource}
        mode={mode}
        setMode={setMode}
        polygon={polygon}
        setPolygon={setPolygon}
        onCompute={handleCompute}
        isComputing={isProcessing}
        onFileUpload={setGroundTruthData}
        history={history}
        onHistorySelect={handleHistorySelect}
      />

      {renderContent()}

      <Chatbot lat={lat} lon={lon} />
    </div>
  );
}
