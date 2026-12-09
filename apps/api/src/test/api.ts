import request from 'supertest';
import { createApp } from '../app';
import { PASSWORD } from './helpers';

export const app = createApp();

/** Logs in and returns a client that sends the Bearer token on every request. */
export async function as(email: string, password = PASSWORD) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  if (res.status !== 200)
    throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  const auth = `Bearer ${res.body.accessToken}`;
  return {
    get: (url: string) => request(app).get(url).set('Authorization', auth),
    post: (url: string, body?: object) =>
      request(app).post(url).set('Authorization', auth).send(body),
    put: (url: string, body?: object) =>
      request(app).put(url).set('Authorization', auth).send(body),
    patch: (url: string, body?: object) =>
      request(app).patch(url).set('Authorization', auth).send(body),
    del: (url: string) => request(app).delete(url).set('Authorization', auth),
    upload: (url: string, field: string, content: string, filename: string) =>
      request(app)
        .post(url)
        .set('Authorization', auth)
        .attach(field, Buffer.from(content), filename),
  };
}
export type Client = Awaited<ReturnType<typeof as>>;
