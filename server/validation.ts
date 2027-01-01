import { z } from 'zod';

export const id = z.coerce.number().int().positive().max(2_147_483_647);
export const email = z.string().trim().toLowerCase().max(200).pipe(z.email('Enter a valid email address.'));
export const fullName = z.string().trim().min(2, 'Enter the full name.').max(100);
export const title = z.string().trim().min(5, 'The title needs at least 5 letters.').max(140);
export const longText = z.string().trim().max(4000).default('');
export const shortText = z.string().trim().max(120).default('');
export const note = z.string().trim().max(1000).default('');
export const reason = z.string().trim().min(5, 'Write a short reason.').max(1000);
export const severity = z.enum(['critical', 'high', 'medium', 'low']);
export const priority = z.enum(['high', 'medium', 'low']);
export const day = z.iso.date('Choose a date.');
// bcrypt only reads the first 72 bytes, so longer passwords are refused.
export const newPassword = z.string().min(8, 'Use at least 8 characters.')
  .refine((p) => new TextEncoder().encode(p).length <= 72, 'The password is too long.')
  .refine((p) => /[a-z]/i.test(p) && /\d/.test(p), 'Use both letters and numbers.');
