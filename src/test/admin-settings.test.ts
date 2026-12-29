import { beforeEach, expect, it, vi } from 'vitest';
import { hasDatabase, openTestDatabase } from './database';

const { db } = await openTestDatabase('settings');
let isAdmin = true;
vi.mock('@/lib/require-admin', () => ({
  requireAdmin: async () =>
    isAdmin ? { auth: { role: 'admin' } } : { response: new Response(null, { status: 403 }) },
}));

import { GET, PUT } from '@/app/api/admin/settings/route';

const save = (body: unknown) =>
  PUT(new Request('http://test/', { method: 'PUT', body: JSON.stringify(body) }));

beforeEach(() => {
  isAdmin = true;
});

it('refuses everyone but admins', async () => {
  isAdmin = false;
  expect((await GET()).status).toBe(403);
  expect((await save({ maintenance_mode: true, maintenance_message: '' })).status).toBe(403);
});

it('refuses invalid settings', async () => {
  expect((await save({ maintenance_mode: 'yes' })).status).toBe(400);
});

it.skipIf(!hasDatabase)('starts switched off, then keeps what was saved', async () => {
  expect(await (await GET()).json()).toEqual({ maintenance_mode: false, maintenance_message: '' });
  const settings = { maintenance_mode: true, maintenance_message: 'Back at 6' };
  expect((await save(settings)).status).toBe(200);
  expect(await (await GET()).json()).toEqual(settings);
  expect(await db.collection('system_settings').countDocuments()).toBe(1);
});
