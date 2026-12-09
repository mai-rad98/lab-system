import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, beforeAll, inject } from 'vitest';

// Each test file gets its own database on the shared in-memory server.
beforeAll(async () => {
  const dbName = `test_${crypto.randomBytes(4).toString('hex')}`;
  await mongoose.connect(inject('mongoUri'), { dbName });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
