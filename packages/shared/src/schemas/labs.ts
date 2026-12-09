import { z } from 'zod';
import { bwPhone, email } from './common';

/** Super-admin creates a lab together with its first lab admin (who receives an invite). */
export const createLabSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,6}$/, 'Code must be 2–6 letters or digits (used as the sample ID prefix)'),
  email,
  phone: bwPhone,
  address: z
    .object({
      line1: z.string().trim().max(120).optional(),
      line2: z.string().trim().max(120).optional(),
      city: z.string().trim().max(60).optional(),
    })
    .default({}),
  admin: z.object({
    name: z.string().trim().min(2).max(120),
    email,
    phone: bwPhone.optional(),
  }),
});
export type CreateLabInput = z.infer<typeof createLabSchema>;
