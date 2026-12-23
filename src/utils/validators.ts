import { z } from 'zod';
import { AdTargetType, DeliveryMode, MovieType } from '@prisma/client';

export const movieCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .regex(/^[A-Za-z0-9_-]+$/, 'Movie code may only contain letters, numbers, _ and -')
  .transform((v) => v.toUpperCase());

export const createMovieSchema = z.object({
  code: movieCodeSchema,
  title: z.string().trim().min(1).max(200),
  altTitle: z.string().trim().max(200).optional(),
  description: z.string().trim().min(1).max(3000),
  releaseYear: z.coerce.number().int().min(1900).max(2100),
  country: z.string().trim().min(1).max(100).default("Noma'lum"),
  movieLanguage: z.string().trim().min(1).max(80).default("O'zbek"),
  movieType: z.nativeEnum(MovieType).default(MovieType.MOVIE),
  deliveryMode: z.nativeEnum(DeliveryMode).default(DeliveryMode.DIRECT),
  posterFileId: z.string().trim().min(5).max(300).optional(),
  videoFileId: z.string().trim().min(5).max(300).optional(),
  channelPostUrl: z.string().trim().url().optional(),
  channelChatId: z.string().trim().max(64).optional(),
  channelMsgId: z.coerce.number().int().positive().optional(),
  durationMinutes: z.coerce.number().int().min(1).max(2000).optional(),
  quality: z.string().trim().max(30).default('HD'),
  isPremiumOnly: z.boolean().default(false),
  genreSlugs: z.array(z.string().trim().min(1)).default([]),
});

export const telegramIdSchema = z
  .union([z.bigint(), z.number().int().positive(), z.string().regex(/^\d+$/)])
  .transform((v) => BigInt(v));

export const ratingValueSchema = z.coerce.number().int().min(1).max(5);

export const channelInputSchema = z.string().trim().min(2).max(256);

export const safeUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Only http/https URLs are allowed');

export const createAdSchema = z.object({
  title: z.string().trim().min(1).max(150),
  messageText: z.string().trim().min(1).max(4000),
  mediaFileId: z.string().trim().optional(),
  mediaType: z.enum(['photo', 'video', 'document']).optional(),
  buttonText: z.string().trim().max(64).optional(),
  buttonUrl: safeUrlSchema.optional(),
  targetType: z.nativeEnum(AdTargetType).default(AdTargetType.ALL),
  scheduledAt: z.date().optional(),
});

export const searchQuerySchema = z.string().trim().min(1).max(120);

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isValidTelegramLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 't.me' || parsed.hostname === 'telegram.me')
    );
  } catch {
    return false;
  }
}

export function parseTelegramChannelInput(raw: string): {
  type: 'id' | 'username' | 'public_link' | 'invite_link';
  value: string;
} {
  const trimmed = raw.trim();

  if (/^-100\d+$/.test(trimmed) || /^-\d+$/.test(trimmed)) {
    return { type: 'id', value: trimmed };
  }

  if (/^@[A-Za-z0-9_]{4,}$/.test(trimmed)) {
    return { type: 'username', value: trimmed };
  }

  if (/^(https?:\/\/)?(t\.me|telegram\.me)\/(\+|joinchat\/)[A-Za-z0-9_-]+$/i.test(trimmed)) {
    const normalized = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
    return { type: 'invite_link', value: normalized };
  }

  const publicMatch = trimmed.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z0-9_]{4,})\/?$/i);
  if (publicMatch?.[1]) {
    return { type: 'public_link', value: `@${publicMatch[1]}` };
  }

  if (/^[A-Za-z0-9_]{5,}$/.test(trimmed)) {
    return { type: 'username', value: `@${trimmed}` };
  }

  throw new Error('Invalid channel ID, username, public link, or invite link');
}

export function parseCallbackParts(data: string | undefined, expectedPrefix: string): string[] | null {
  if (!data || !data.startsWith(`${expectedPrefix}:`)) return null;
  return data.slice(expectedPrefix.length + 1).split(':');
}

export function safeBigInt(raw: string | undefined): bigint | null {
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  try {
    return BigInt(raw.trim());
  } catch {
    return null;
  }
}

export function formatDuration(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} s` : `${h} s ${m} min`;
}

export class RateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number
  ) {}

  allow(key: string, now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const timestamps = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (timestamps.length >= this.maxRequests) {
      this.hits.set(key, timestamps);
      return false;
    }
    timestamps.push(now);
    this.hits.set(key, timestamps);
    return true;
  }

  cleanup(now = Date.now()): void {
    const cutoff = now - this.windowMs;
    for (const [key, timestamps] of this.hits.entries()) {
      const remaining = timestamps.filter((ts) => ts > cutoff);
      if (remaining.length === 0) {
        this.hits.delete(key);
      } else {
        this.hits.set(key, remaining);
      }
    }
  }
}
