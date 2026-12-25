import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasDatabase, openTestDatabase } from './database';

const { db, state } = await openTestDatabase('accounts');
let cookie: string | undefined;
let eventsHang = false;

vi.mock('@/lib/db', async (original) => {
  const real = await original<typeof import('@/lib/db')>();
  const collection: typeof real.collection = async (name) => {
    if (state.down) throw new Error('database is down');
    if (eventsHang && name === 'account_events') return new Promise<never>(() => {});
    return real.collection(name);
  };
  return { ...real, collection };
});
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }),
  headers: async () => new Headers(),
}));

import { GET as listActivity } from '@/app/api/admin/activity/route';
import { GET as listUsers } from '@/app/api/admin/users/route';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as register } from '@/app/api/auth/register/route';
import { GET as onboardingGet, POST as onboardingPost } from '@/app/api/onboarding/route';
import { PATCH as changePassword } from '@/app/api/profile/password/route';
import { GET as profileGet, PATCH as profilePatch } from '@/app/api/profile/route';
import {
  appendUserHistoryAction,
  getUserPreferencesAction,
  listUserHistoryAction,
  assessGrowingConditionsAction,
  saveUserPreferencesAction,
} from '@/lib/actions';
import { getAuthContext } from '@/lib/auth';
import { withinRateLimit } from '@/lib/rate-limit';

const send = (body: unknown, ip = '1.1.1.1') =>
  new Request('http://test/', {
    method: 'POST',
    headers: { 'cf-connecting-ip': ip },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const cookieFrom = (res: Response) =>
  res.headers.get('set-cookie')?.match(/auth-token=([^;]+)/)?.[1];
const PASSWORD = 'Passw0rd!';

const setUser = (id: unknown, changes: object) =>
  db.collection('users').updateOne({ _id: id as never }, { $set: changes });

async function signUp(email = 'a@example.com') {
  const res = await register(send({ name: 'Test User', email, password: PASSWORD }));
  expect(res.status).toBe(200);
  cookie = cookieFrom(res);
  return (await db.collection('users').findOne({ email: email.toLowerCase() }))!;
}

beforeEach(() => {
  process.env.JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
  cookie = undefined;
  eventsHang = false;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe.skipIf(!hasDatabase)('sessions follow the account', () => {
  it('ends when the account is disabled', async () => {
    const user = await signUp();
    expect((await getAuthContext()).userId).toBe(user._id);
    await setUser(user._id, { disabled: true });
    expect((await getAuthContext()).userId).toBe('anonymous');
  });

  it('uses the current role, not the one in the token', async () => {
    const user = await signUp();
    await setUser(user._id, { role: 'admin' });
    expect((await getAuthContext()).role).toBe('admin');
    await setUser(user._id, { role: 'viewer' });
    expect((await getAuthContext()).role).toBe('viewer');
  });

  it('signs out other devices on password change but keeps this one', async () => {
    await signUp();
    const otherDevice = cookie;
    const res = await changePassword(
      send({ currentPassword: PASSWORD, newPassword: 'N3wPassw0rd' })
    );
    expect(res.status).toBe(200);
    expect((await getAuthContext()).userId).toBe('anonymous');
    cookie = cookieFrom(res);
    expect((await getAuthContext()).userId).not.toBe('anonymous');
    expect(cookie).not.toBe(otherDevice);
  });

  it('grants nothing when the database is unreachable', async () => {
    await signUp();
    state.down = true;
    expect((await getAuthContext()).userId).toBe('anonymous');
  });
});

describe.skipIf(!hasDatabase)('login and registration', () => {
  it('treats email case and spaces as the same account', async () => {
    await signUp('Mixed@Example.com');
    const again = await register(
      send({ name: 'Other', email: ' mixed@example.COM ', password: PASSWORD })
    );
    expect(again.status).toBe(409);
    expect((await login(send({ email: 'MIXED@example.com', password: PASSWORD }))).status).toBe(
      200
    );
  });

  it('stops password guessing, without locking the owner out elsewhere', async () => {
    await signUp();
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) {
      codes.push((await login(send({ email: 'a@example.com', password: 'guess' }))).status);
    }
    expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
    const owner = await login(send({ email: 'a@example.com', password: PASSWORD }, '2.2.2.2'));
    expect(owner.status).toBe(200);
  });

  it('lets only one of two simultaneous sign-ups win', async () => {
    const body = { name: 'Twin', email: 'twin@example.com', password: PASSWORD };
    const codes = await Promise.all([register(send(body)), register(send(body))]);
    expect(codes.map((res) => res.status).sort()).toEqual([200, 409]);
  });

  it('counts simultaneous requests exactly, and starts again after the window', async () => {
    const hits = await Promise.all(
      Array.from({ length: 20 }, () => withinRateLimit('burst', 5, 60))
    );
    expect(hits.filter(Boolean)).toHaveLength(5);
    await db.collection('rate_limits').updateOne({}, { $set: { expires_at: new Date(0) } });
    expect(await withinRateLimit('burst', 5, 60)).toBe(true);
  });

  it('answers malformed JSON with 400', async () => {
    expect((await login(send('{bad'))).status).toBe(400);
    expect((await register(send('{bad'))).status).toBe(400);
  });

  it('does not wait for the event log on a failed login, which would reveal the account', async () => {
    await signUp();
    eventsHang = true;
    const res = await login(send({ email: 'a@example.com', password: 'nope' }));
    expect(res.status).toBe(401);
  }, 10_000);

  it('records sign-ups, logins and failed logins', async () => {
    await signUp();
    await login(send({ email: 'a@example.com', password: PASSWORD }));
    await login(send({ email: 'a@example.com', password: 'nope' }));
    await vi.waitFor(async () => {
      const events = await db.collection('account_events').find().sort({ created_at: 1 }).toArray();
      expect(events.map((e) => e.event_type)).toEqual(['signup', 'login', 'login_failed']);
    });
  });
});

describe.skipIf(!hasDatabase)('signed-out visitors', () => {
  it('store and read nothing on the server', async () => {
    await appendUserHistoryAction('chat', { messages: [{ role: 'user', content: 'private' }] });
    await saveUserPreferencesAction({ language: 'hi' });
    expect(await db.collection('user_history').countDocuments()).toBe(0);
    expect(await db.collection('user_preferences').countDocuments()).toBe(0);
    expect((await listUserHistoryAction('chat', 20)).data).toEqual([]);
    expect((await getUserPreferencesAction()).data).toBeNull();
  });

  it('cannot run the farming tools', async () => {
    const res = await assessGrowingConditionsAction({
      latitude: 30,
      longitude: 75,
      cropType: 'Rice',
    });
    expect(res.data).toBeNull();
    expect(res.error).toMatch(/sign in/i);
  });
});

describe.skipIf(!hasDatabase)('saved history', () => {
  it('belongs to one account, newest first, with chats kept apart', async () => {
    await signUp();
    await appendUserHistoryAction('dashboard', { lat: '1' });
    await appendUserHistoryAction('chat', { messages: [] });
    await appendUserHistoryAction('dashboard', { lat: '2' });
    const mine = (await listUserHistoryAction('dashboard', 10)).data!;
    expect(mine.map((item) => item.payload.lat)).toEqual(['2', '1']);
    await signUp('b@example.com');
    expect((await listUserHistoryAction('dashboard', 10)).data).toEqual([]);
  });
});

describe.skipIf(!hasDatabase)('admin area', () => {
  it('searches text as typed and never sends password hashes', async () => {
    const user = await signUp();
    await setUser(user._id, { role: 'admin' });
    const search = async (text: string) => {
      const res = await listUsers(new Request(`http://test/?search=${encodeURIComponent(text)}`));
      return res.json();
    };
    expect((await search('A@EXAMPLE')).total).toBe(1);
    expect((await search('.*')).total).toBe(0);
    expect(JSON.stringify(await search(''))).not.toMatch(/password_hash|session_version|_id/);
  });

  it('shows who did what', async () => {
    const user = await signUp();
    await setUser(user._id, { role: 'admin' });
    const { events, total } = await (
      await listActivity(new Request('http://test/?type=signup'))
    ).json();
    expect(total).toBe(1);
    expect(events[0]).toMatchObject({
      event_type: 'signup',
      users: { name: 'Test User', email: 'a@example.com' },
    });
  });
});

describe.skipIf(!hasDatabase)('farm profile', () => {
  const farm = {
    locationState: 'Punjab',
    locationDistrict: 'Ludhiana',
    farmSizeAcres: 5,
    soilType: 'Loamy',
    plantingSeason: 'Rabi',
    machineryAccess: 'Tractor',
  };

  it('keeps every field from onboarding and from settings', async () => {
    await signUp();
    expect((await onboardingPost(send({ step: 3, complete: true, data: farm }))).status).toBe(200);
    expect((await (await onboardingGet()).json()).profile).toMatchObject(farm);
    expect((await profilePatch(send({ ...farm, soilType: 'Clay' }))).status).toBe(200);
    expect((await (await profileGet()).json()).profile).toMatchObject({
      ...farm,
      soilType: 'Clay',
    });
  });

  it('can clear a number, and refuses oversized or wrong values', async () => {
    await signUp();
    await profilePatch(send(farm));
    expect((await profilePatch(send({ farmSizeAcres: null }))).status).toBe(200);
    expect((await db.collection('profiles').findOne())?.farm_size_acres).toBeNull();
    expect((await profilePatch(send({ phone: '9'.repeat(5000) }))).status).toBe(400);
    expect((await profilePatch(send({ farmingExperienceYears: 2.5 }))).status).toBe(400);
    expect((await profilePatch(send({ avatarUrl: 'javascript:alert(1)' }))).status).toBe(400);
  });

  it('saving a step later does not undo a finished onboarding', async () => {
    const user = await signUp();
    await onboardingPost(send({ step: 3, complete: true, data: farm }));
    await onboardingPost(send({ step: 1, complete: false, data: farm }));
    const saved = await db.collection('users').findOne({ _id: user._id });
    expect(saved?.onboarding_completed).toBe(true);
  });
});
