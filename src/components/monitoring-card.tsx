'use client';

import { format, formatDistanceToNow } from 'date-fns';
import { Satellite } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Skeleton } from './ui/skeleton';
import { useLanguage } from '@/hooks/use-language';
import type { SatellitePassData } from '@/lib/types';

interface MonitoringCardProps {
  nextPass: SatellitePassData | null;
  isLoading: boolean;
}

export function MonitoringCard({ nextPass, isLoading }: MonitoringCardProps) {
  const { t } = useLanguage();

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex items-center gap-2">
          <Satellite className="h-5 w-5" />
          <CardTitle className="text-xl">{t('dashboard.monitoring.title')}</CardTitle>
        </div>
        <CardDescription>{t('dashboard.monitoring.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-12 w-3/4" />
        ) : nextPass ? (
          <>
            <p className="font-semibold">
              {nextPass.satelliteName},{' '}
              {formatDistanceToNow(new Date(nextPass.passTime), { addSuffix: true })}
            </p>
            <p className="text-sm">{format(new Date(nextPass.passTime), 'PPp')}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('dashboard.monitoring.basedOn', {
                date: format(new Date(nextPass.basedOnImage), 'PP'),
              })}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t('dashboard.monitoring.unavailable')}</p>
        )}
      </CardContent>
    </Card>
  );
}
