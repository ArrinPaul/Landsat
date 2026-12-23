import { describe, expect, it, vi, beforeEach } from 'vitest';

const requireAdminMock = vi.fn();
const getSupabaseMock = vi.fn();

vi.mock('@/lib/require-admin', () => ({
  requireAdmin: () => requireAdminMock(),
}));
vi.mock('@/lib/supabase', () => ({
  getSupabase: () => getSupabaseMock(),
}));

describe('GET /api/admin/settings', () => {
  beforeEach(() => {
    requireAdminMock.mockReset();
    getSupabaseMock.mockReset();
  });

  it('returns 403 for non-admins without querying the database', async () => {
    requireAdminMock.mockResolvedValue({ response: { status: 403 } });
    const { GET } = await import('@/app/api/admin/settings/route');
    const res = await GET();
    expect(res).toEqual({ status: 403 });
    expect(getSupabaseMock).not.toHaveBeenCalled();
  });

  it('returns the settings row for admins', async () => {
    requireAdminMock.mockResolvedValue({ auth: { role: 'admin' } });
    const row = {
      id: 1,
      maintenance_mode: false,
      maintenance_message: '',
      notify_new_registrations: true,
      notify_weekly_report: true,
      notify_critical_errors: true,
      updated_at: '2026-01-01T00:00:00.000Z',
    };
    getSupabaseMock.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({ data: row, error: null }),
          }),
        }),
      }),
    });
    const { GET } = await import('@/app/api/admin/settings/route');
    const res = await GET();
    const body = await res.json();
    expect(body).toEqual(row);
  });
});

describe('PUT /api/admin/settings', () => {
  beforeEach(() => {
    requireAdminMock.mockReset();
    getSupabaseMock.mockReset();
  });

  it('rejects invalid bodies with 400', async () => {
    requireAdminMock.mockResolvedValue({ auth: { role: 'admin' } });
    const { PUT } = await import('@/app/api/admin/settings/route');
    const req = new Request('http://localhost/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ maintenance_mode: 'not-a-boolean' }),
    });
    const res = await PUT(req as any);
    expect(res.status).toBe(400);
  });

  it('updates and returns the row for valid input', async () => {
    requireAdminMock.mockResolvedValue({ auth: { role: 'admin' } });
    const updated = {
      id: 1,
      maintenance_mode: true,
      maintenance_message: 'brb',
      notify_new_registrations: true,
      notify_weekly_report: false,
      notify_critical_errors: true,
      updated_at: '2026-01-02T00:00:00.000Z',
    };
    getSupabaseMock.mockReturnValue({
      from: () => ({
        update: () => ({
          eq: () => ({
            select: () => ({
              single: async () => ({ data: updated, error: null }),
            }),
          }),
        }),
      }),
    });
    const { PUT } = await import('@/app/api/admin/settings/route');
    const req = new Request('http://localhost/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        maintenance_mode: true,
        maintenance_message: 'brb',
        notify_new_registrations: true,
        notify_weekly_report: false,
        notify_critical_errors: true,
      }),
    });
    const res = await PUT(req as any);
    const body = await res.json();
    expect(body).toEqual(updated);
  });
});
