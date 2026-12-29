import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Threads in one process: a process per file needs more memory than small machines have.
    pool: 'threads',
    maxWorkers: 2,
    // Password hashing is slow on purpose, and slower on a busy machine.
    testTimeout: 60_000,
    globals: true,
    include: ['src/test/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
