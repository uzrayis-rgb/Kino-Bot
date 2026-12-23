import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const parseAdminIds = (raw: string): bigint[] => {
  if (!raw.trim()) return [];
  const ids: bigint[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (!/^\d+$/.test(trimmed)) {
      throw new Error(`Invalid numeric Telegram ID in ADMIN_IDS: "${trimmed}"`);
    }
    ids.push(BigInt(trimmed));
  }
  return Array.from(new Set(ids));
};

const envSchema = z.object({
  BOT_TOKEN: z
    .string()
    .trim()
    .regex(/^\d+:[A-Za-z0-9_-]{16,}$/, 'BOT_TOKEN must match Telegram BotFather format (<id>:<token>)'),
  BOT_USERNAME: z
    .string()
    .trim()
    .min(3, 'BOT_USERNAME is required')
    .transform((v) => v.replace(/^@/, '')),
  DATABASE_URL: z
    .string()
    .trim()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (v) => v.startsWith('postgres://') || v.startsWith('postgresql://'),
      'DATABASE_URL must be a valid PostgreSQL connection string'
    ),
  ADMIN_IDS: z.string().default(''),
  BOT_MODE: z.enum(['polling', 'webhook']).default('polling'),
  WEBHOOK_URL: z.string().url().optional().or(z.literal('')),
  WEBHOOK_SECRET: z.string().min(16).optional().or(z.literal('')),
  REFERRAL_REWARD: z.coerce.number().int().min(0).default(10),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export interface AppConfig {
  botToken: string;
  botUsername: string;
  databaseUrl: string;
  adminIds: bigint[];
  botMode: 'polling' | 'webhook';
  webhookUrl: string | undefined;
  webhookSecret: string | undefined;
  referralReward: number;
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  isProduction: boolean;
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const data = parsed.data;
  const adminIds = parseAdminIds(data.ADMIN_IDS);

  if (data.BOT_MODE === 'webhook') {
    if (!data.WEBHOOK_URL) {
      throw new Error('WEBHOOK_URL is required when BOT_MODE=webhook');
    }
    if (data.NODE_ENV === 'production' && !data.WEBHOOK_URL.startsWith('https://')) {
      throw new Error('WEBHOOK_URL must use https:// in production');
    }
  }

  return {
    botToken: data.BOT_TOKEN,
    botUsername: data.BOT_USERNAME,
    databaseUrl: data.DATABASE_URL,
    adminIds,
    botMode: data.BOT_MODE,
    webhookUrl: data.WEBHOOK_URL || undefined,
    webhookSecret: data.WEBHOOK_SECRET || undefined,
    referralReward: data.REFERRAL_REWARD,
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    logLevel: data.LOG_LEVEL,
    isProduction: data.NODE_ENV === 'production',
  };
}

let cachedConfig: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}

export function resetConfigCache(): void {
  cachedConfig = null;
}
