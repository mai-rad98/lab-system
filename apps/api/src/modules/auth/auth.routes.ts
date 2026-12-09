import { Router, type CookieOptions, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import {
  acceptInviteSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
} from '@lab/shared';
import { env, isProd, isTest } from '../../config/env';
import { authenticate } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { notFound } from '../../lib/errors';
import { UserModel } from '../users/user.model';
import * as auth from './auth.service';

export const REFRESH_COOKIE = 'lab_rt';

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: 'lax',
  path: '/api/auth',
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000,
};

const meta = (req: Request) => ({ ip: req.ip, userAgent: req.get('user-agent') });

function sendSession(res: Response, result: auth.LoginResult) {
  res.cookie(REFRESH_COOKIE, result.refreshToken, cookieOptions);
  res.json({ accessToken: result.accessToken, user: result.user });
}

const limiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => isTest,
  message: {
    error: { code: 'RATE_LIMITED', message: 'Too many attempts, please try again later' },
  },
});

export const authRouter = Router();

authRouter.post('/login', limiter, validateBody(loginSchema), async (req, res) => {
  sendSession(res, await auth.login(req.body.email, req.body.password, meta(req)));
});

authRouter.post('/refresh', async (req, res) => {
  try {
    sendSession(res, await auth.refresh(req.cookies?.[REFRESH_COOKIE], meta(req)));
  } catch (err) {
    res.clearCookie(REFRESH_COOKIE, { ...cookieOptions, maxAge: undefined });
    throw err;
  }
});

authRouter.post('/logout', async (req, res) => {
  await auth.logout(req.cookies?.[REFRESH_COOKIE]);
  res.clearCookie(REFRESH_COOKIE, { ...cookieOptions, maxAge: undefined });
  res.status(204).end();
});

authRouter.post('/accept-invite', limiter, validateBody(acceptInviteSchema), async (req, res) => {
  sendSession(res, await auth.acceptInvite(req.body.token, req.body.password, meta(req)));
});

authRouter.post(
  '/forgot-password',
  limiter,
  validateBody(forgotPasswordSchema),
  async (req, res) => {
    await auth.forgotPassword(req.body.email);
    res.json({ message: 'If an account exists for that email, a reset link has been sent.' });
  },
);

authRouter.post('/reset-password', limiter, validateBody(resetPasswordSchema), async (req, res) => {
  await auth.resetPassword(req.body.token, req.body.password);
  res.json({ message: 'Password updated. Please log in.' });
});

authRouter.get('/me', authenticate, async (req, res) => {
  const user = await UserModel.findById(req.user!.id);
  if (!user) throw notFound();
  res.json({ user: await auth.toAuthUser(user) });
});
