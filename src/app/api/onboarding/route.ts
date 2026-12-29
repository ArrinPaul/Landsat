import { NextResponse } from 'next/server';
import { z } from 'zod';
import { profileFieldsSchema } from '@/lib/account-schemas';
import { parseBody } from '@/lib/api';
import { getAuthContext } from '@/lib/auth';
import {
  getOnboardingState,
  getProfile,
  setOnboardingState,
  upsertProfile,
} from '@/lib/profile-store';

const saveSchema = z.object({
  step: z.number().int().min(0).max(10),
  data: profileFieldsSchema,
  complete: z.boolean().optional(),
});

export async function GET() {
  const auth = await getAuthContext();
  if (auth.userId === 'anonymous') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [state, profile] = await Promise.all([
    getOnboardingState(auth.userId),
    getProfile(auth.userId),
  ]);

  return NextResponse.json({ ...state, profile });
}

export async function POST(req: Request) {
  const auth = await getAuthContext();
  if (auth.userId === 'anonymous') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = await parseBody(req, saveSchema);
  if ('response' in parsed) return parsed.response;
  const { step, data, complete } = parsed.data;

  try {
    await upsertProfile(auth.userId, data);
    await setOnboardingState(auth.userId, {
      step, // Only ever switched on here, so a late save cannot undo a finished setup.
      completed: complete || undefined,
    });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Onboarding save error:', err);
    return NextResponse.json({ error: 'Failed to save onboarding data' }, { status: 500 });
  }
}
