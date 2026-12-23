export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const REDACTED_KEYS = new Set([
  'token',
  'botToken',
  'BOT_TOKEN',
  'password',
  'secret',
  'WEBHOOK_SECRET',
  'webhookSecret',
  'DATABASE_URL',
  'databaseUrl',
  'authorization',
]);

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return '[Truncated]';
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: process.env.NODE_ENV === 'production' ? undefined : value.stack,
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACTED_KEYS.has(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeValue(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

class StructuredLogger {
  private currentLevel(): LogLevel {
    const envLevel = process.env.LOG_LEVEL as LogLevel | undefined;
    if (envLevel && envLevel in LEVEL_PRIORITY) {
      return envLevel;
    }
    return 'info';
  }

  private write(level: LogLevel, event: string, meta?: Record<string, unknown>): void {
    if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[this.currentLevel()]) {
      return;
    }
    const payload = {
      timestamp: new Date().toISOString(),
      level,
      service: 'playx-kino-bot',
      event,
      ...(meta ? (sanitizeValue(meta) as Record<string, unknown>) : {}),
    };
    const line = JSON.stringify(payload);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }

  debug(event: string, meta?: Record<string, unknown>): void {
    this.write('debug', event, meta);
  }

  info(event: string, meta?: Record<string, unknown>): void {
    this.write('info', event, meta);
  }

  warn(event: string, meta?: Record<string, unknown>): void {
    this.write('warn', event, meta);
  }

  error(event: string, meta?: Record<string, unknown>): void {
    this.write('error', event, meta);
  }
}

export const logger = new StructuredLogger();
