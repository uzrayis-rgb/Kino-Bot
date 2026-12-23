import { logger } from '../utils/logger.js';
import { BotContext } from './language.middleware.js';

export function createErrorHandler() {
  return async (err: unknown, ctx: BotContext): Promise<void> => {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const updateType = ctx.updateType;
    const userId = ctx.from?.id;

    // Ignore harmless "message is not modified" Telegram edit errors
    if (errorMessage.includes('message is not modified')) {
      if (ctx.callbackQuery) {
        await ctx.answerCbQuery().catch(() => undefined);
      }
      return;
    }

    logger.error('bot.handler_error', {
      updateType,
      userId,
      error: err,
    });

    const userMessage =
      ctx.botState?.t?.('errors.generic') ??
      "⚠️ Xatolik yuz berdi. Iltimos, birozdan keyin qayta urinib ko'ring.";

    try {
      if (ctx.callbackQuery) {
        await ctx.answerCbQuery(userMessage, { show_alert: true });
      } else {
        await ctx.reply(userMessage);
      }
    } catch {
      // User may have blocked the bot or chat is inaccessible
    }
  };
}
