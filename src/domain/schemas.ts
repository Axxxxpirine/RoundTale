import { z } from 'zod';

import { isAppropriateName } from './contentSafety';
import { GAME_FORMATS } from './types';

export const signInSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export const profileSchema = z.object({
  displayName: z.string().trim().min(2).max(40),
  handle: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,20}$/),
});

export function validateGuestName(draft: string, existing: string[]): string | null {
  const name = draft.trim().normalize('NFC');
  if (name.length < 2 || name.length > 40) return 'newGame.guestNameError';
  if (!isAppropriateName(name)) return 'common.inappropriateName';
  if (existing.some((item) => item.trim().normalize('NFC').toLowerCase() === name.toLowerCase())) return 'newGame.duplicateGuest';
  return null;
}

export function validateCustomFormat(draft: string): string | null {
  const name = draft.trim();
  if (name.length < 2 || name.length > 40) return 'newGame.customFormatError';
  return isAppropriateName(name) ? null : 'common.inappropriateName';
}

export const createGameSchema = z
  .object({
    format: z.enum(GAME_FORMATS),
    customFormatName: z.string().trim(),
    guestName: z.string().trim(),
    captureMode: z.enum(['live', 'past']),
    manualMinutes: z.number(),
  })
  .superRefine((value, context) => {
    const formatError = value.format === 'other' ? validateCustomFormat(value.customFormatName) : null;
    if (formatError) {
      context.addIssue({ code: 'custom', path: ['customFormatName'], message: formatError });
    }
    if (value.captureMode === 'past' && (!Number.isInteger(value.manualMinutes) || value.manualMinutes < 1 || value.manualMinutes > 1440)) {
      context.addIssue({ code: 'custom', path: ['manualMinutes'], message: 'newGame.durationError' });
    }
  });

export const ratingSchema = z.number().int().min(1).max(5);
