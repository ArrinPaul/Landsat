'use client';

import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { WeatherReport } from '@/components/weather-report';
import type {
  WeatherData,
  CropPlan,
  IrrigationSchedule,
  SoilMoisturePrediction,
  CropConditions,
  DroughtFloodRisk,
  ScenarioAnalysis,
} from '@/lib/types';

type PredictionType =
  | 'weather'
  | 'crops'
  | 'irrigation'
  | 'soil'
  | 'conditions'
  | 'risk'
  | 'scenario';

interface PredictResultDialogContentProps {
  type: PredictionType | null;
  weather: WeatherData | null;
  cropPlan: CropPlan | null;
  irrigationSchedule: IrrigationSchedule | null;
  soilMoisture: SoilMoisturePrediction | null;
  cropConditions: CropConditions | null;
  droughtFloodRisk: DroughtFloodRisk | null;
  scenarioResult: ScenarioAnalysis | null;
  t: (key: string, options?: Record<string, string | number>) => string;
}

function getRiskBadgeVariant(riskLevel: 'Low' | 'Medium' | 'High') {
  switch (riskLevel) {
    case 'Low':
      return 'default';
    case 'Medium':
      return 'secondary';
    case 'High':
      return 'destructive';
    default:
      return 'outline';
  }
}

function Provenance({
  source,
  date,
  t,
}: {
  source: string;
  date?: string;
  t: PredictResultDialogContentProps['t'];
}) {
  return (
    <p className="border-t pt-3 text-xs text-muted-foreground">
      {t('predict.result.source', { source })}
      {date && ` · ${t('predict.result.measuredAt', { date })}`}
    </p>
  );
}

export function PredictResultDialogContent({
  type,
  weather,
  cropPlan,
  irrigationSchedule,
  soilMoisture,
  cropConditions,
  droughtFloodRisk,
  scenarioResult,
  t,
}: PredictResultDialogContentProps) {
  if (!type) {
    return null;
  }

  switch (type) {
    case 'scenario':
      if (!scenarioResult) return null;
      return (
        <div className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('predict.result.scenario.title')}</DialogTitle>
            <DialogDescription>{scenarioResult.scenario}</DialogDescription>
          </DialogHeader>
          <div>
            <h4 className="font-semibold">{t('predict.result.scenario.impact')}</h4>
            <p className="text-muted-foreground">{scenarioResult.likelyImpact}</p>
          </div>
          <p className="text-xs text-muted-foreground">{t('predict.result.aiNote')}</p>
        </div>
      );
    case 'weather':
      if (!weather) return null;
      return <WeatherReport weather={weather} showForecast={true} />;
    case 'risk':
      if (!droughtFloodRisk) return null;
      return (
        <div className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('predict.result.risk.title')}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 text-center md:grid-cols-2">
            <div>
              <h4 className="font-semibold text-muted-foreground">
                {t('predict.result.risk.drought')}
              </h4>
              <Badge
                variant={getRiskBadgeVariant(droughtFloodRisk.droughtRisk)}
                className="mt-2 text-2xl"
              >
                {droughtFloodRisk.droughtRisk}
              </Badge>
            </div>
            <div>
              <h4 className="font-semibold text-muted-foreground">
                {t('predict.result.risk.flood')}
              </h4>
              <Badge
                variant={getRiskBadgeVariant(droughtFloodRisk.floodRisk)}
                className="mt-2 text-2xl"
              >
                {droughtFloodRisk.floodRisk}
              </Badge>
            </div>
          </div>
          <div>
            <h4 className="font-semibold">{t('predict.result.risk.summary')}</h4>
            <p className="text-muted-foreground">{droughtFloodRisk.summary}</p>
          </div>
          <dl className="grid grid-cols-2 gap-4">
            <div>
              <dt className="text-sm text-muted-foreground">{t('predict.result.risk.rain')}</dt>
              <dd className="font-semibold">{droughtFloodRisk.rainfallMm.toFixed(0)} mm</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">{t('predict.result.risk.normal')}</dt>
              <dd className="font-semibold">{droughtFloodRisk.normalRainfallMm.toFixed(0)} mm</dd>
            </div>
          </dl>
          <Provenance source={droughtFloodRisk.source} date={droughtFloodRisk.observedAt} t={t} />
        </div>
      );
    case 'crops':
      if (!cropPlan) return null;
      return (
        <div className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('predict.result.cropPlan.title')}</DialogTitle>
          </DialogHeader>
          <div>
            <h4 className="font-semibold">{t('predict.result.cropPlan.plantingWindow')}</h4>
            <p className="text-muted-foreground">
              {cropPlan.plantingWindow.start} to {cropPlan.plantingWindow.end}
            </p>
          </div>
          <div>
            <h4 className="font-semibold">{t('predict.result.cropPlan.suitableCrops')}</h4>
            <ul className="mt-2 list-disc space-y-2 pl-5">
              {cropPlan.suitableCrops.map((crop) => (
                <li key={crop.name}>
                  <strong>{crop.name}:</strong> {crop.reason}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="font-semibold">{t('predict.result.cropPlan.cooperativeFarming')}</h4>
            <p className="text-muted-foreground">{cropPlan.cooperativeFarmingSuggestion}</p>
          </div>
          <p className="text-xs text-muted-foreground">{t('predict.result.aiNote')}</p>
        </div>
      );
    case 'irrigation':
      if (!irrigationSchedule) return null;
      return (
        <div className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('predict.result.irrigation.title')}</DialogTitle>
          </DialogHeader>
          <div>
            <h4 className="font-semibold">{t('predict.result.irrigation.recommendation')}</h4>
            <p className="text-2xl font-bold text-primary">{irrigationSchedule.recommendation}</p>
          </div>
          <div>
            <h4 className="font-semibold">{t('predict.result.irrigation.nextDate')}</h4>
            <p className="text-muted-foreground">
              {new Date(`${irrigationSchedule.nextIrrigationDate}T00:00`).toLocaleDateString(
                undefined,
                {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                }
              )}
            </p>
          </div>
          <div>
            <h4 className="font-semibold">{t('predict.result.irrigation.wateringDepth')}</h4>
            <p className="text-muted-foreground">{irrigationSchedule.wateringDepthInches} inches</p>
          </div>
          <div>
            <h4 className="font-semibold">{t('predict.result.irrigation.notes')}</h4>
            <p className="text-muted-foreground">{irrigationSchedule.notes}</p>
          </div>
          <p className="text-xs text-muted-foreground">{t('predict.result.aiNote')}</p>
        </div>
      );
    case 'soil':
      if (!soilMoisture) return null;
      return (
        <div className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('predict.result.soil.title')}</DialogTitle>
          </DialogHeader>
          <div>
            <h4 className="font-semibold">{t('predict.result.soil.vwc')}</h4>
            <p className="text-2xl font-bold text-primary">
              {soilMoisture.volumetricWaterContent.toFixed(1)}%
            </p>
          </div>
          <div>
            <h4 className="font-semibold">{t('predict.result.soil.summary')}</h4>
            <p className="text-muted-foreground">{soilMoisture.summary}</p>
          </div>
          <Provenance source={soilMoisture.source} date={soilMoisture.observedAt} t={t} />
        </div>
      );
    case 'conditions': {
      if (!cropConditions) return null;
      const c = cropConditions;
      const rows: [string, string][] = [
        ['temperature', `${c.avgTemperatureC.toFixed(1)} °C`],
        ['range', `${c.coldestDayC.toFixed(1)} to ${c.warmestDayC.toFixed(1)} °C`],
        ['rainfall', `${c.rainfallMm.toFixed(0)} mm`],
        ['moisture', `${c.soilMoisturePct.toFixed(1)}%`],
        ['soil', c.soilTexture ?? t('predict.result.conditions.unavailable')],
      ];
      return (
        <div className="space-y-4">
          <DialogHeader>
            <DialogTitle>
              {t('predict.result.conditions.title')}: {c.crop}
            </DialogTitle>
            <DialogDescription>
              {t('predict.result.conditions.period', { start: c.periodStart, end: c.periodEnd })}
            </DialogDescription>
          </DialogHeader>
          <dl className="divide-y">
            {rows.map(([key, value]) => (
              <div key={key} className="flex justify-between gap-4 py-2">
                <dt className="text-muted-foreground">{t(`predict.result.conditions.${key}`)}</dt>
                <dd className="text-right font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          {c.comment && (
            <div>
              <h4 className="font-semibold">{t('predict.result.conditions.comment')}</h4>
              <p className="text-muted-foreground">{c.comment}</p>
            </div>
          )}
          <Provenance
            source="Open-Meteo (weather, soil moisture), ISRIC SoilGrids (soil type)"
            t={t}
          />
          <p className="text-xs text-muted-foreground">{t('predict.result.conditions.noYield')}</p>
        </div>
      );
    }
    default:
      return null;
  }
}
