import type { ZodTypeAny, z } from 'zod';
import { NextResponse } from 'next/server';

/** Parses and validates a JSON body. Malformed JSON is a 400, like any other bad input. */
export async function parseBody<S extends ZodTypeAny>(
  req: Request,
  schema: S
): Promise<{ data: z.output<S> } | { response: NextResponse }> {
  const body: unknown = await req.json().catch(() => undefined);
  const result = schema.safeParse(body);
  if (result.success) return { data: result.data };
  return {
    response: NextResponse.json(
      { error: 'Invalid input', details: result.error.flatten().fieldErrors },
      { status: 400 }
    ),
  };
}

/** A 1-based page number from the query string; anything unusable means page 1. */
export function parsePage(url: URL): number {
  const page = Number.parseInt(url.searchParams.get('page') ?? '', 10);
  return page >= 1 ? Math.min(page, 100_000) : 1;
}
