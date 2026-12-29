'use client';

import { CropAdvisorTabContent } from '@/components/crop-advisor-content';
import { ToolPage } from '@/components/tool-page';

export default function CropAdvisorPage() {
  return <ToolPage>{(location) => <CropAdvisorTabContent {...location} />}</ToolPage>;
}
