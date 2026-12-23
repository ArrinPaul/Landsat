// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { createFakeSupabase } from './fake-supabase';

const fake = createFakeSupabase();
const work = vi.fn(async (_run: unknown) => {});
vi.mock('@/lib/supabase', () => ({ getSupabase: () => fake.client }));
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
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const addJob = (id: string, age: number) =>
  (fake.tables.analysis_jobs ??= []).push({
    id,
    status: 'pending',
    input,
    created_at: minutesAgo(age),
  });

beforeEach(() => {
  fake.tables.analysis_jobs?.splice(0);
  fake.state.down = false;
  work.mockReset();
  work.mockImplementation(() => new Promise(() => {}));
});

it('runs a new job once, however often the page asks', async () => {
  const { jobId } = await startMetricsComputation(input);
  await getMetricsResult(jobId);
  await getMetricsResult(jobId);
  expect(work).toHaveBeenCalledTimes(1);
});

it('picks up a job left behind by a restart, once', async () => {
  addJob('from-before-restart', 1);
  expect(await getMetricsResult('from-before-restart')).toEqual({ status: 'pending' });
  await getMetricsResult('from-before-restart');
  expect(work).toHaveBeenCalledTimes(1);
});

it('an abandoned job ends as failed instead of pending forever', async () => {
  addJob('abandoned', 60);
  expect((await getMetricsResult('abandoned')).status).toBe('error');
  expect(work).not.toHaveBeenCalled();
  await startMetricsComputation(input);
  expect(fake.tables.analysis_jobs.find((job) => job.id === 'abandoned')?.status).toBe('error');
});

it('a database outage while checking is not reported as a failed analysis', async () => {
  addJob('fine', 1);
  fake.state.down = true;
  await expect(getMetricsResult('fine')).rejects.toThrow('Could not check the analysis.');
});

it('keeps the outcome readable when saving it fails', async () => {
  let finish!: () => Promise<void>;
  work.mockImplementation((run) => {
    finish = run as () => Promise<void>;
    return new Promise(() => {});
  });
  vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS_JSON', '');
  const { jobId } = await startMetricsComputation(input);
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 500 }));
  fake.state.down = true;
  await finish();
  fake.state.down = false;
  expect((await getMetricsResult(jobId)).status).toBe('error');
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
}, 15_000);
