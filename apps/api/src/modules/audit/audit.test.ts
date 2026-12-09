import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { AuditLogModel } from './audit.model';
import { createLab, createUser, PASSWORD } from '../../test/helpers';

const app = createApp();
const loginToken = async (email: string) =>
  (await request(app).post('/api/auth/login').send({ email, password: PASSWORD })).body
    .accessToken as string;

describe('audit log', () => {
  it('records logins and shows lab admins only their own lab', async () => {
    const labA = String((await createLab())._id);
    const labB = String((await createLab())._id);
    const adminA = await createUser('LAB_ADMIN', { labId: labA });
    const sciB = await createUser('SCIENTIST', { labId: labB });
    await loginToken(sciB.email);
    const tokenA = await loginToken(adminA.email);

    const res = await request(app).get('/api/audit').set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.items.every((i: { labId: string }) => i.labId === labA)).toBe(true);
    expect(res.body.items[0]).toMatchObject({ action: 'auth.login' });

    // Even asking for lab B returns lab A's rows only.
    const sneaky = await request(app)
      .get(`/api/audit?labId=${labB}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(sneaky.body.items.every((i: { labId: string }) => i.labId === labA)).toBe(true);

    // Scientists can't read the audit log.
    expect(
      (
        await request(app)
          .get('/api/audit')
          .set('Authorization', `Bearer ${await loginToken(sciB.email)}`)
      ).status,
    ).toBe(403);
  });

  it('is append-only', async () => {
    await expect(AuditLogModel.updateMany({}, { action: 'x' })).rejects.toThrow(/append-only/);
    await expect(AuditLogModel.deleteMany({})).rejects.toThrow(/append-only/);
  });
});
