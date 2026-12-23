import { Telegraf } from 'telegraf';
import { BotContext } from '../middleware/language.middleware.js';
import { referralService } from '../services/referral.service.js';
import { logger } from '../utils/logger.js';
import { adminSessions, renderHomeMenu, userSearchSessions } from './user.js';

export function registerStartHandlers(
  bot: Telegraf<BotContext>,
  adminIds: bigint[],
  onMovieCodeDeepLink?: (ctx: BotContext, code: string) => Promise<void>
): void {
  bot.start(async (ctx) => {
    const userIdKey = ctx.from?.id.toString();
    if (userIdKey) {
      adminSessions.delete(userIdKey);
      userSearchSessions.delete(userIdKey);
    }

    const startPayload = ctx.startPayload?.trim() ?? '';

    if (startPayload.startsWith('ref_') && ctx.botState.user && ctx.botState.isNewUser) {
      const refCode = startPayload.slice(4);
      const outcome = await referralService.applyReferral(ctx.botState.user.id, refCode);
      if (outcome.applied && outcome.referrerTelegramId && outcome.rewardAmount) {
        try {
          await ctx.telegram.sendMessage(
            outcome.referrerTelegramId.toString(),
            ctx.botState.t('referral.rewardNotify', { reward: outcome.rewardAmount })
          );
        } catch (err) {
          logger.debug('referral.notify_skipped', { error: String(err) });
        }
      }
    }

    if (startPayload.startsWith('mv_') && onMovieCodeDeepLink) {
      const code = startPayload.slice(3);
      await onMovieCodeDeepLink(ctx, code);
      return;
    }

    await renderHomeMenu(ctx, adminIds);
  });

  bot.action('menu:home', async (ctx) => {
    await ctx.answerCbQuery();
    const userIdKey = ctx.from?.id.toString();
    if (userIdKey) {
      adminSessions.delete(userIdKey);
      userSearchSessions.delete(userIdKey);
    }
    await renderHomeMenu(ctx, adminIds);
  });

  bot.action('noop', async (ctx) => {
    await ctx.answerCbQuery();
  });
}
