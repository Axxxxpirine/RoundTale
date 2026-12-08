import { z } from 'zod';

import { GAME_FORMATS } from './types';

export const signInSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export const profileSchema = z.object({
  displayName: z.string().trim().min(2).max(40),
  handle: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,20}$/),
});

export const createGameSchema = z
  .object({
    format: z.enum(GAME_FORMATS),
    customFormatName: z.string().trim().max(40),
    guestName: z.string().trim().max(40),
    captureMode: z.enum(['live', 'past']),
    manualMinutes: z.number().int().min(1).max(1440),
  })
  .superRefine((value, context) => {
    if (value.format === 'other' && value.customFormatName.length < 2) {
      context.addIssue({
        code: 'custom',
        path: ['customFormatName'],
        message: 'customFormatRequired',
      });
    }
  });

export const ratingSchema = z.number().int().min(1).max(5);
