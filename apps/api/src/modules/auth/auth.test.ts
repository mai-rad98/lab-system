import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { testOutbox } from '../../lib/mailer';
import { UserModel } from '../users/user.model';
import { createLab, createUser, PASSWORD, tokenFromEmail } from '../../test/helpers';

const app = createApp();

function refreshCookie(res: request.Response): string {
  const cookies = res.get('Set-Cookie') ?? [];
  const c = cookies.find((x) => x.startsWith('lab_rt='));
  if (!c) throw new Error('no refresh cookie');
  return c.split(';')[0]!;
}

async function login(email: string, password = PASSWORD) {
  return request(app).post('/api/auth/login').send({ email, password });
}

describe('auth', () => {
  let superEmail: string;

  beforeAll(async () => {
    superEmail = (await createUser('SUPER_ADMIN')).email;
  });
  beforeEach(() => {
    testOutbox.length = 0;
  });

  it('rejects a wrong password with a generic message', async () => {
    const res = await login(superEmail, 'wrong-password-1');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Incorrect email or password');
    const unknown = await login('nobody@test.local', 'whatever123');
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.message).toBe('Incorrect email or password');
  });

  it('validates input', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('logs in, returns /me, refreshes with rotation, and logs out', async () => {
    const res = await login(superEmail);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: superEmail, role: 'SUPER_ADMIN', labId: null });
    expect(res.body.user.passwordHash).toBeUndefined();
    const cookie1 = refreshCookie(res);
    expect(res.get('Set-Cookie')!.join(';')).toMatch(/HttpOnly/i);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(superEmail);

    const r1 = await request(app).post('/api/auth/refresh').set('Cookie', cookie1);
    expect(r1.status).toBe(200);
    expect(r1.body.accessToken).toBeTruthy();
    const cookie2 = refreshCookie(r1);
    expect(cookie2).not.toBe(cookie1);

    // Reusing the old (rotated) token is treated as theft: rejected and the session is revoked.
    const reuse = await request(app).post('/api/auth/refresh').set('Cookie', cookie1);
    expect(reuse.status).toBe(401);
    const afterReuse = await request(app).post('/api/auth/refresh').set('Cookie', cookie2);
    expect(afterReuse.status).toBe(401);

    // Fresh login, then logout invalidates the refresh token.
    const res2 = await login(superEmail);
    const c = refreshCookie(res2);
    expect((await request(app).post('/api/auth/logout').set('Cookie', c)).status).toBe(204);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', c)).status).toBe(401);
  });

  it('requires a valid access token', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect(
      (await request(app).get('/api/auth/me').set('Authorization', 'Bearer garbage')).status,
    ).toBe(401);
  });

  it('locks the account after 5 failed attempts', async () => {
    const u = await createUser('SUPER_ADMIN');
    for (let i = 0; i < 5; i++) await login(u.email, 'wrong-password-1');
    const res = await login(u.email);
    expect(res.status).toBe(423);
  });

  it('blocks disabled users, including existing access tokens', async () => {
    const u = await createUser('SUPER_ADMIN');
    const res = await login(u.email);
    await UserModel.updateOne({ _id: u._id }, { status: 'disabled' });
    expect(
      (
        await request(app)
          .get('/api/auth/me')
          .set('Authorization', `Bearer ${res.body.accessToken}`)
      ).status,
    ).toBe(401);
    expect((await login(u.email)).status).toBe(401);
  });

  it('super-admin creates a lab; the invited admin sets a password and logs in', async () => {
    const token = (await login(superEmail)).body.accessToken;
    const res = await request(app)
      .post('/api/labs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Kweneng Laboratories',
        code: 'kwl',
        email: 'info@kweneng.test',
        phone: '72904005',
        address: { line1: 'Plot 68788', city: 'Gaborone' },
        admin: { name: 'Thandi Ncube', email: 'Thandi@Kweneng.test' },
      });
    expect(res.status).toBe(201);
    expect(res.body.lab).toMatchObject({ code: 'KWL', phone: '+26772904005' });
    expect(res.body.admin).toMatchObject({ email: 'thandi@kweneng.test', status: 'invited' });

    // Duplicate code is rejected.
    const dup = await request(app)
      .post('/api/labs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Other',
        code: 'KWL',
        email: 'o@o.test',
        phone: '72904006',
        admin: { name: 'Other Admin', email: 'other@o.test' },
      });
    expect(dup.status).toBe(409);

    // Invited user cannot log in before accepting.
    expect((await login('thandi@kweneng.test')).status).toBe(401);

    const mail = testOutbox.find((m) => m.to === 'thandi@kweneng.test');
    expect(mail?.subject).toMatch(/Kweneng Laboratories/);
    const inviteToken = tokenFromEmail(mail!.html);

    const weak = await request(app)
      .post('/api/auth/accept-invite')
      .send({ token: inviteToken, password: 'short' });
    expect(weak.status).toBe(400);

    const accepted = await request(app)
      .post('/api/auth/accept-invite')
      .send({ token: inviteToken, password: 'NewPassword123' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.user).toMatchObject({
      role: 'LAB_ADMIN',
      labName: 'Kweneng Laboratories',
    });

    // Token is single use.
    expect(
      (
        await request(app)
          .post('/api/auth/accept-invite')
          .send({ token: inviteToken, password: 'NewPassword123' })
      ).status,
    ).toBe(400);

    const adminLogin = await login('thandi@kweneng.test', 'NewPassword123');
    expect(adminLogin.status).toBe(200);

    // Lab admin can read their lab, but cannot create labs.
    const auth = `Bearer ${adminLogin.body.accessToken}`;
    const current = await request(app).get('/api/labs/current').set('Authorization', auth);
    expect(current.body.lab.code).toBe('KWL');
    const forbidden = await request(app).post('/api/labs').set('Authorization', auth).send({});
    expect(forbidden.status).toBe(403);
  });

  it('resets a forgotten password and signs out other sessions', async () => {
    const lab = await createLab();
    const u = await createUser('SCIENTIST', { labId: String(lab._id) });
    const oldSession = refreshCookie(await login(u.email));

    const res = await request(app).post('/api/auth/forgot-password').send({ email: u.email });
    expect(res.status).toBe(200);
    // Unknown email gives the same answer and sends nothing.
    const unknown = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'ghost@test.local' });
    expect(unknown.body).toEqual(res.body);
    expect(testOutbox).toHaveLength(1);

    const token = tokenFromEmail(testOutbox[0]!.html);
    expect(
      (
        await request(app)
          .post('/api/auth/reset-password')
          .send({ token, password: 'BrandNew12345' })
      ).status,
    ).toBe(200);
    expect((await login(u.email)).status).toBe(401);
    expect((await login(u.email, 'BrandNew12345')).status).toBe(200);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', oldSession)).status).toBe(
      401,
    );
  });
});

describe('user model rules', () => {
  it('requires lab staff to have a lab, and forbids a lab for doctors', async () => {
    await expect(createUser('SCIENTIST')).rejects.toThrow(/belong to a lab/);
    const lab = await createLab();
    await expect(createUser('DOCTOR', { labId: String(lab._id) })).rejects.toThrow(
      /cannot belong to a lab/,
    );
  });

  it('only scientists can be verifiers', async () => {
    const lab = await createLab();
    const admin = await createUser('LAB_ADMIN', { labId: String(lab._id), canVerify: true });
    expect(admin.canVerify).toBe(false);
  });
});
