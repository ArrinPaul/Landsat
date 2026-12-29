import { collection } from '@/lib/db';

export type Profile = {
  userId: string;
  phone: string | null;
  locationState: string | null;
  locationDistrict: string | null;
  farmSizeAcres: number | null;
  primaryCrops: string[];
  farmingExperienceYears: number | null;
  preferredLanguage: string;
  irrigationType: string | null;
  soilType: string | null;
  plantingSeason: string | null;
  machineryAccess: string | null;
  goals: string[];
  avatarUrl: string | null;
};

export type ProfileInput = Partial<Omit<Profile, 'userId'>>;

const COLUMN_MAP: Record<keyof ProfileInput, string> = {
  phone: 'phone',
  locationState: 'location_state',
  locationDistrict: 'location_district',
  farmSizeAcres: 'farm_size_acres',
  primaryCrops: 'primary_crops',
  farmingExperienceYears: 'farming_experience_years',
  preferredLanguage: 'preferred_language',
  irrigationType: 'irrigation_type',
  soilType: 'soil_type',
  plantingSeason: 'planting_season',
  machineryAccess: 'machinery_access',
  goals: 'goals',
  avatarUrl: 'avatar_url',
};

function toProfile(row: any): Profile {
  return {
    userId: row._id,
    phone: row.phone ?? null,
    locationState: row.location_state ?? null,
    locationDistrict: row.location_district ?? null,
    farmSizeAcres: row.farm_size_acres ?? null,
    primaryCrops: row.primary_crops ?? [],
    farmingExperienceYears: row.farming_experience_years ?? null,
    preferredLanguage: row.preferred_language ?? 'en',
    irrigationType: row.irrigation_type ?? null,
    soilType: row.soil_type ?? null,
    plantingSeason: row.planting_season ?? null,
    machineryAccess: row.machinery_access ?? null,
    goals: row.goals ?? [],
    avatarUrl: row.avatar_url ?? null,
  };
}

export async function getProfile(userId: string): Promise<Profile | null> {
  const row = await (await collection('profiles')).findOne({ _id: userId });
  return row && toProfile(row);
}

export async function upsertProfile(userId: string, input: ProfileInput): Promise<Profile> {
  const changes: Record<string, unknown> = {};
  for (const key of Object.keys(input) as (keyof ProfileInput)[]) {
    changes[COLUMN_MAP[key]] = input[key];
  }
  const row = await (
    await collection('profiles')
  ).findOneAndUpdate(
    { _id: userId },
    { $set: { ...changes, updated_at: new Date() } },
    { upsert: true, returnDocument: 'after' }
  );
  return toProfile(row);
}

export async function getOnboardingState(
  userId: string
): Promise<{ completed: boolean; step: number }> {
  const user = await (await collection('users')).findOne({ _id: userId });
  return { completed: user?.onboarding_completed ?? false, step: user?.onboarding_step ?? 0 };
}

export async function setOnboardingState(
  userId: string,
  { completed, step }: { completed?: boolean; step?: number }
): Promise<void> {
  const changes = {
    ...(completed !== undefined && { onboarding_completed: completed }),
    ...(step !== undefined && { onboarding_step: step }),
  };
  // MongoDB refuses an empty change.
  if (Object.keys(changes).length === 0) return;
  await (await collection('users')).updateOne({ _id: userId }, { $set: changes });
}

/** Never throws: a missing log line must not fail the action it describes. */
export async function recordAccountEvent(
  userId: string,
  eventType: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  try {
    await (
      await collection('account_events')
    ).insertOne({
      _id: crypto.randomUUID(),
      user_id: userId,
      event_type: eventType,
      metadata,
      created_at: new Date(),
    });
  } catch (error: unknown) {
    console.error('Failed to record account event:', error);
  }
}

/** Newest first, each with the account's name and email. */
export async function listAccountEvents(
  filter: { event_type?: string },
  skip: number,
  limit: number
) {
  return (await collection('account_events'))
    .aggregate([
      { $match: filter },
      { $sort: { created_at: -1 } },
      { $skip: skip },
      { $limit: limit },
      { $lookup: { from: 'users', localField: 'user_id', foreignField: '_id', as: 'user' } },
      {
        $project: {
          _id: 0,
          id: '$_id',
          event_type: 1,
          metadata: 1,
          created_at: 1,
          users: {
            $cond: [
              { $eq: ['$user', []] },
              null,
              { name: { $first: '$user.name' }, email: { $first: '$user.email' } },
            ],
          },
        },
      },
    ])
    .toArray();
}
