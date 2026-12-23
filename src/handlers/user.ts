import { Markup } from 'telegraf';
import { BotContext } from '../middleware/language.middleware.js';
import { mainMenuKeyboard } from '../keyboards/user.keyboard.js';
import { resolveAdminPermissions } from '../middleware/admin.middleware.js';

export type AdminWizardSession = {
  flow: string;
  step: string;
  data: Record<string, string | number | boolean | undefined>;
};

export type UserSearchSession = {
  mode: 'awaiting_query';
};

// Lightweight in-memory wizard/input state keyed by Telegram user ID
export const adminSessions = new Map<string, AdminWizardSession>();
export const userSearchSessions = new Map<string, UserSearchSession>();
export const lastSearchQueries = new Map<string, string>();

export async function safeEditOrReply(
  ctx: BotContext,
  text: string,
  extra?: Record<string, unknown>
): Promise<void> {
  const options = { parse_mode: 'HTML' as const, ...(extra ?? {}) };
  if (ctx.callbackQuery?.message && 'text' in ctx.callbackQuery.message) {
    try {
      await ctx.editMessageText(text, options);
      return;
    } catch {
      // Fall through to reply if edit fails (e.g. photo message or too old)
    }
  }
  await ctx.reply(text, options);
}

export async function renderHomeMenu(
  ctx: BotContext,
  adminIds: bigint[]
): Promise<void> {
  const perms = ctx.from
    ? await resolveAdminPermissions(BigInt(ctx.from.id), adminIds)
    : null;

  await safeEditOrReply(ctx, ctx.botState.t('welcome'), {
    ...mainMenuKeyboard(ctx.botState.lang, Boolean(perms)),
  });
}

export function backHomeKeyboard(label: string) {
  return Markup.inlineKeyboard([[Markup.button.callback(label, 'menu:home')]]);
}
