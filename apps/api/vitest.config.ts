import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./src/test/globalSetup.ts'],
    setupFiles: ['./src/test/setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'test-secret-test-secret-test-secret-0123456789',
      APP_URL: 'http://localhost:5173',
      SMTP_HOST: '',
      FILE_ENCRYPTION_KEY: '0'.repeat(64),
      UPLOADS_DIR: path.join(os.tmpdir(), 'lab-system-test-uploads'),
    },
  },
});
