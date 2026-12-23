import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** A server action's answer. If the connection drops, an error in the same shape instead. */
export async function settle<T>(call: Promise<T>): Promise<T | { data: null; error: string }> {
  try {
    return await call;
  } catch {
    return {
      data: null,
      error: 'Could not reach the server. Check your connection and try again.',
    };
  }
}

/** Fields are often far smaller than 1 km², so small areas are shown in hectares. */
export function formatArea(km2: number): string {
  return km2 < 1 ? `${(km2 * 100).toFixed(1)} ha` : `${km2.toFixed(2)} km²`;
}
