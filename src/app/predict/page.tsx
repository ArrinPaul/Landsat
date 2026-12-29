'use client';

import { PredictTabContent } from '@/components/predict-content';
import { ToolPage } from '@/components/tool-page';

export default function PredictPage() {
  return <ToolPage>{({ lat, lon }) => <PredictTabContent lat={lat} lon={lon} />}</ToolPage>;
}
