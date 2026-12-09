import { z } from 'zod';
import { ROLES } from '../enums';
import { email, password } from './common';

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const acceptInviteSchema = z.object({
  token: z.string().min(1),
  password,
});
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

export const forgotPasswordSchema = z.object({ email });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** Shape of the logged-in user returned by /auth/me and /auth/login. */
export const authUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(ROLES),
  labId: z.string().nullable(),
  labName: z.string().nullable(),
  canVerify: z.boolean(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}
