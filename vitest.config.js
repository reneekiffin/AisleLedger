import { defineConfig } from 'vitest/config'

// Tests run in plain Node: the sync engine against an in-memory IndexedDB and
// a stand-in server, and the database script against an in-process Postgres.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.mjs'],
    testTimeout: 60_000,
    fileParallelism: false,
  },
})
