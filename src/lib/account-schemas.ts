import { z } from 'zod';

const shortText = z.string().trim().max(120);
const list = z.array(shortText.min(1)).max(50);

export const emailSchema = z.string().trim().toLowerCase().max(254).email();
/** bcrypt ignores everything after 72 bytes, so longer passwords are refused, not cut. */
export const newPasswordSchema = z
  .string()
  .min(8)
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'Password is too long');

/** Farm profile fields, shared by onboarding and settings. `null` clears a number. */
export const profileFieldsSchema = z.object({
  phone: z.string().trim().max(30).optional(),
  locationState: shortText.optional(),
  locationDistrict: shortText.optional(),
  farmSizeAcres: z.number().positive().max(10_000_000).nullable().optional(),
  primaryCrops: list.optional(),
  farmingExperienceYears: z.number().int().min(0).max(100).nullable().optional(),
  preferredLanguage: z.string().max(10).optional(),
  irrigationType: shortText.optional(),
  soilType: shortText.optional(),
  plantingSeason: shortText.optional(),
  machineryAccess: shortText.optional(),
  goals: list.optional(),
});
