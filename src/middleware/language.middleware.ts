import fs from 'fs';
import { Language, User } from '@prisma/client';
import { Context, MiddlewareFn } from 'telegraf';
import { userService } from '../services/user.service.js';
import { escapeHtml, RateLimiter } from '../utils/validators.js';

type LocaleDict = Record<string, unknown>;

const loadLocale = (fileName: string): LocaleDict => {
  const url = new URL(`../locales/${fileName}`, import.meta.url);
  return JSON.parse(fs.readFileSync(url, 'utf-8')) as LocaleDict;
};

const locales: Record<Language, LocaleDict> = {
  UZ: loadLocale('uz.json'),
  RU: loadLocale('ru.json'),
};

export function translate(
  lang: Language,
  key: string,
  params?: Record<string, string | number>
): string {
  const parts = key.split('.');
  let current: unknown = locales[lang] ?? locales.UZ;

  for (const part of parts) {
    if (current && typeof current === 'object' && part in (current as LocaleDict)) {
      current = (current as LocaleDict)[part];
    } else {
      current = undefined;
      break;
    }
  }

  let text = typeof current === 'string' ? current : key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

export interface BotState {
  user?: User;
  isNewUser?: boolean;
  lang: Language;
  t: (key: string, params?: Record<string, string | number>) => string;
  adminPermissions?: AdminPermissions;
}

export interface AdminPermissions {
  id: string | null;
  telegramId: bigint;
  role: 'OWNER' | 'ADMIN' | 'MODERATOR';
  canManageMovies: boolean;
  canManageSeries: boolean;
  canManageChannels: boolean;
  canManageUsers: boolean;
  canBroadcast: boolean;
  canManagePremium: boolean;
  canManageAdmins: boolean;
  canViewStats: boolean;
  canManageSettings: boolean;
}

export type BotContext = Context & {
  botState: BotState;
};

const rateLimiter = new RateLimiter(30, 10_000);
setInterval(() => rateLimiter.cleanup(), 60_000).unref();

export const languageMiddleware: MiddlewareFn<BotContext> = async (ctx, next) => {
  ctx.botState = {
    lang: Language.UZ,
    t: (key, params) => translate(ctx.botState.lang, key, params),
  };

  const from = ctx.from;
  if (!from) {
    return next();
  }

  const tgId = BigInt(from.id);
  const key = from.id.toString();

  if (!rateLimiter.allow(key)) {
    const msg = translate(Language.UZ, 'errors.rateLimit');
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery(msg, { show_alert: true }).catch(() => undefined);
    } else {
      await ctx.reply(msg).catch(() => undefined);
    }
    return;
  }

  const defaultLang =
    from.language_code?.toLowerCase().startsWith('ru') ? Language.RU : Language.UZ;

  const { user, isNew } = await userService.findOrCreateUser(
    {
      telegramId: tgId,
      username: from.username ?? null,
      firstName: from.first_name ?? null,
      lastName: from.last_name ?? null,
    },
    defaultLang
  );

  ctx.botState.user = user;
  ctx.botState.isNewUser = isNew;
  ctx.botState.lang = user.language;
  ctx.botState.t = (k, params) => translate(user.language, k, params);

  if (user.isBanned) {
    const text = ctx.botState.t('errors.banned', {
      reason: escapeHtml(user.banReason ?? '—'),
    });
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery(text.replace(/<[^>]+>/g, ''), { show_alert: true }).catch(() => undefined);
    } else {
      await ctx.reply(text, { parse_mode: 'HTML' }).catch(() => undefined);
    }
    return;
  }

  return next();
};
