import { z } from 'zod';
import { normaliseBwPhone } from '../validators';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const bwPhone = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normaliseBwPhone(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid Botswana phone number' });
      return z.NEVER;
    }
    return n;
  });

export const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email'));

export const password = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

export const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
