import { beforeEach, expect, it, vi } from 'vitest';

const read = vi.fn();
vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => read() }) }) }),
  }),
}));

let getMaintenance: typeof import('@/lib/system-settings').getMaintenance;
beforeEach(async () => {
  read.mockReset();
  vi.resetModules();
  ({ getMaintenance } = await import('@/lib/system-settings'));
});

it('reads the setting once and remembers it', async () => {
  read.mockResolvedValue({ data: { maintenance_mode: true, maintenance_message: 'Back at 6' } });
  expect(await getMaintenance()).toEqual({ enabled: true, message: 'Back at 6' });
  await getMaintenance();
  expect(read).toHaveBeenCalledTimes(1);
});

it('never holds a page up for a database that does not answer', async () => {
  read.mockReturnValue(new Promise(() => {}));
  const started = Date.now();
  expect((await getMaintenance()).enabled).toBe(false);
  expect(Date.now() - started).toBeLessThan(2_500);
});

it('keeps the site open when the setting cannot be read', async () => {
  read.mockRejectedValue(new Error('database is down'));
  expect((await getMaintenance()).enabled).toBe(false);
});
