import { beforeEach, expect, it, vi } from 'vitest';
import { hasDatabase, openTestDatabase } from './database';

const { db, state } = await openTestDatabase('jobs');
const work = vi.fn(async (_run: unknown) => {});
vi.mock('@/lib/db', async (original) => {
  const real = await original<typeof import('@/lib/db')>();
  const collection: typeof real.collection = async (name) => {
    if (state.down) throw new Error('database is down');
    return real.collection(name);
  };
  return { ...real, collection };
});
vi.mock('@/lib/job-queue', () => ({
  enqueueJob: (run: unknown) => work(run),
  queueDepth: () => 0,
}));
vi.mock('@/ai/genkit', () => ({ ai: {} }));

import { getMetricsResult, startMetricsComputation } from '@/ai/flows/compute-metrics';

const input = {
  latitude: 1,
  longitude: 1,
  startDate: '2025-01-01',
  endDate: '2025-03-01',
  radiusMeters: 100,
  satelliteSource: 'sentinel2' as const,
};
const addJob = (id: string, minutesOld: number) =>
  db.collection('analysis_jobs').insertOne({
    _id: id as never,
    status: 'pending',
    input,
    created_at: new Date(Date.now() - minutesOld * 60_000),
  });

beforeEach(() => {
  work.mockReset();
  work.mockImplementation(() => new Promise(() => {}));
});

it.skipIf(!hasDatabase)('runs a new job once, however often the page asks', async () => {
  const { jobId } = await startMetricsComputation(input);
  await getMetricsResult(jobId);
  await getMetricsResult(jobId);
  expect(work).toHaveBeenCalledTimes(1);
});

it.skipIf(!hasDatabase)('picks up a job left behind by a restart, once', async () => {
  await addJob('from-before-restart', 1);
  expect(await getMetricsResult('from-before-restart')).toEqual({ status: 'pending' });
  await getMetricsResult('from-before-restart');
  expect(work).toHaveBeenCalledTimes(1);
});

it.skipIf(!hasDatabase)('an abandoned job ends as failed instead of pending forever', async () => {
  await addJob('abandoned', 60);
  expect((await getMetricsResult('abandoned')).status).toBe('error');
  expect(work).not.toHaveBeenCalled();
  await startMetricsComputation(input);
  const abandoned = await db.collection('analysis_jobs').findOne({ _id: 'abandoned' as never });
  expect(abandoned?.status).toBe('error');
});

it.skipIf(!hasDatabase)(
  'a database outage while checking is not reported as a failed analysis',
  async () => {
    await addJob('fine', 1);
    state.down = true;
    await expect(getMetricsResult('fine')).rejects.toThrow('Could not check the analysis.');
  }
);

it.skipIf(!hasDatabase)(
  'keeps the outcome readable when saving it fails',
  async () => {
    let finish!: () => Promise<void>;
    work.mockImplementation((run) => {
      finish = run as () => Promise<void>;
      return new Promise(() => {});
    });
    vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS_JSON', '');
    const { jobId } = await startMetricsComputation(input);
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 500 }));
    state.down = true;
    await finish();
    state.down = false;
    expect((await getMetricsResult(jobId)).status).toBe('error');
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  },
  15_000
);
