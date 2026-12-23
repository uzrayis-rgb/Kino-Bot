import { Telegraf } from 'telegraf';
import { BotContext } from '../middleware/language.middleware.js';
import { subscriptionService } from '../services/subscription.service.js';
import { subscriptionKeyboard } from '../keyboards/user.keyboard.js';
import { safeEditOrReply, renderHomeMenu } from './user.js';

export async function ensureSubscribed(
  ctx: BotContext,
  pendingAction?: string
): Promise<boolean> {
  if (!ctx.from) return true;

  const result = await subscriptionService.verifyUserSubscription(
    ctx.telegram,
    BigInt(ctx.from.id)
  );

  if (result.subscribed) {
    return true;
  }

  const msg = ctx.botState.t('subscription.required');
  const kb = subscriptionKeyboard(result.missingChannels, ctx.botState.lang, pendingAction);

  await safeEditOrReply(ctx, msg, { ...kb });
  return false;
}

export function registerSubscriptionHandlers(
  bot: Telegraf<BotContext>,
  adminIds: bigint[],
  onVerifiedAction?: (ctx: BotContext, action: string) => Promise<void>
): void {
  bot.action(/^sub:verify:(.+)$/, async (ctx) => {
    const pendingAction = ctx.match[1] ?? 'home';
    if (!ctx.from) {
      await ctx.answerCbQuery();
      return;
    }

    const result = await subscriptionService.verifyUserSubscription(
      ctx.telegram,
      BigInt(ctx.from.id)
    );

    if (!result.subscribed) {
      await ctx.answerCbQuery(ctx.botState.t('subscription.notAll'), { show_alert: true });
      const kb = subscriptionKeyboard(result.missingChannels, ctx.botState.lang, pendingAction);
      await safeEditOrReply(ctx, ctx.botState.t('subscription.required'), { ...kb });
      return;
    }

    if (result.inaccessibleChannels.length > 0 && result.checkedCount === result.inaccessibleChannels.length) {
      await ctx.answerCbQuery(ctx.botState.t('subscription.channelError'), { show_alert: true });
    } else {
      await ctx.answerCbQuery(ctx.botState.t('subscription.verified'), { show_alert: false });
    }

    if (pendingAction === 'home') {
      await renderHomeMenu(ctx, adminIds);
      return;
    }

    if (onVerifiedAction) {
      await onVerifiedAction(ctx, pendingAction);
    } else {
      await renderHomeMenu(ctx, adminIds);
    }
  });
}
