'use client';

import { Suspense, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2, Search } from 'lucide-react';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { suggestCoordinatesAction } from '@/lib/actions';

export type ToolLocation = { lat: string; lon: string; locationDesc: string };

const isBetween = (text: string, limit: number) =>
  text.trim() !== '' && Math.abs(Number(text)) <= limit;

/** Page frame with a location picker. The tools appear once the location is valid. */
export function ToolPage(props: { children: (location: ToolLocation) => ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-muted/20">
      <Header />
      <main className="container flex-1 space-y-6 px-4 py-6 md:px-6">
        <Suspense fallback={null}>
          <LocationPicker {...props} />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}

function LocationPicker({ children }: { children: (location: ToolLocation) => ReactNode }) {
  const query = useSearchParams();
  const { toast } = useToast();
  const [place, setPlace] = useState('');
  const [lat, setLat] = useState(query.get('lat') ?? '');
  const [lon, setLon] = useState(query.get('lon') ?? '');
  const [searching, setSearching] = useState(false);

  async function findPlace(event: React.FormEvent) {
    event.preventDefault();
    setSearching(true);
    try {
      const { data, error } = await suggestCoordinatesAction(place);
      if (!data) throw new Error(error ?? 'Search failed');
      setLat(data.latitude.toFixed(4));
      setLon(data.longitude.toFixed(4));
      setPlace(data.displayName);
    } catch (error: unknown) {
      toast({
        title: 'Place not found',
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      });
    } finally {
      setSearching(false);
    }
  }

  const ready = isBetween(lat, 90) && isBetween(lon, 180);
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Choose a location</CardTitle>
          <CardDescription>Search for a place, or enter its coordinates.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <form onSubmit={findPlace} className="space-y-2">
            <Label htmlFor="tool-place">Place</Label>
            <div className="flex gap-2">
              <Input
                id="tool-place"
                value={place}
                placeholder="e.g. Ludhiana, Punjab"
                onChange={(e) => setPlace(e.target.value)}
              />
              <Button type="submit" size="icon" disabled={searching || place.trim().length < 2}>
                {searching ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                <span className="sr-only">Search</span>
              </Button>
            </div>
          </form>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="tool-lat">Latitude</Label>
              <Input
                id="tool-lat"
                inputMode="decimal"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tool-lon">Longitude</Label>
              <Input
                id="tool-lon"
                inputMode="decimal"
                value={lon}
                onChange={(e) => setLon(e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>
      {ready ? (
        children({ lat, lon, locationDesc: place || `${lat}, ${lon}` })
      ) : (
        <p className="py-8 text-center text-muted-foreground">
          {lat || lon
            ? 'Latitude must be between -90 and 90, and longitude between -180 and 180.'
            : 'The tools appear here once you choose a location.'}
        </p>
      )}
    </>
  );
}
