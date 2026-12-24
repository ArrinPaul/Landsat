import { Globe2 } from 'lucide-react';
import { getMaintenance } from '@/lib/system-settings';

export const dynamic = 'force-dynamic';

export default async function MaintenancePage() {
  const { message } = await getMaintenance();
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-background text-center p-4">
      <Globe2 className="h-10 w-10 text-primary" />
      <h1 className="text-2xl font-bold text-foreground">We&apos;ll be right back</h1>
      <p className="text-muted-foreground max-w-md">
        {message || 'Earth Insights is undergoing maintenance. Please check back shortly.'}
      </p>
    </div>
  );
}
