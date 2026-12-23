import { Telegraf } from 'telegraf';
import { BotContext } from '../middleware/language.middleware.js';
import { referralService } from '../services/referral.service.js';
import { referralKeyboard } from '../keyboards/user.keyboard.js';
import { safeEditOrReply } from './user.js';

export function registerReferralHandlers(
  bot: Telegraf<BotContext>,
  botUsername: string
): void {
  bot.action('menu:referral', async (ctx) => {
    await ctx.answerCbQuery();
    const user = ctx.botState.user;
    if (!user) return;

    const [stats, reward] = await Promise.all([
      referralService.getStats(user.id),
      referralService.getRewardAmount(),
    ]);

    const link = referralService.buildReferralLink(botUsername, user.referralCode);
    const text = ctx.botState.t('referral.title', {
      reward,
      link,
      total: stats.totalInvited,
      rewarded: stats.rewardedCount,
      earned: stats.totalEarned,
    });

    await safeEditOrReply(ctx, text, { ...referralKeyboard(link, ctx.botState.lang) });
  });
}
