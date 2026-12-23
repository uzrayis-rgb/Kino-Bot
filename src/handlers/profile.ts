import { Telegraf } from 'telegraf';
import { BotContext } from '../middleware/language.middleware.js';
import { userService } from '../services/user.service.js';
import { profileKeyboard } from '../keyboards/user.keyboard.js';
import { escapeHtml } from '../utils/validators.js';
import { safeEditOrReply, backHomeKeyboard } from './user.js';

export function registerProfileHandlers(bot: Telegraf<BotContext>): void {
  bot.action('menu:profile', async (ctx) => {
    await ctx.answerCbQuery();
    const user = ctx.botState.user;
    if (!user) return;

    const isPremiumActive = await userService.isUserPremiumActive(user);
    const stats = await userService.getProfileStats(user.id);

    const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ') || '—';
    const premiumText = isPremiumActive
      ? ctx.botState.t('profile.premiumActive', {
          date: user.premiumExpiresAt
            ? user.premiumExpiresAt.toISOString().slice(0, 10)
            : '∞',
        })
      : ctx.botState.t('profile.premiumInactive');

    const text = ctx.botState.t('profile.title', {
      id: user.telegramId.toString(),
      name: escapeHtml(fullName),
      lang: user.language === 'RU' ? '🇷🇺 Русский' : '🇺🇿 O‘zbekcha',
      premium: premiumText,
      favorites: stats.favoritesCount,
      views: stats.viewsCount,
      referrals: stats.referralsCount,
      points: user.referralPoints,
    });

    await safeEditOrReply(ctx, text, { ...profileKeyboard(ctx.botState.lang) });
  });

  bot.action('profile:history', async (ctx) => {
    await ctx.answerCbQuery();
    const user = ctx.botState.user;
    if (!user) return;

    const history = await userService.getSearchHistory(user.id, 10);
    if (history.length === 0) {
      await safeEditOrReply(ctx, ctx.botState.t('profile.historyEmpty'), {
        ...backHomeKeyboard(ctx.botState.t('menu.home')),
      });
      return;
    }

    const lines = history.map(
      (h, i) => `${i + 1}. <code>${escapeHtml(h.query)}</code> (${h.resultsCount})`
    );
    await safeEditOrReply(
      ctx,
      `${ctx.botState.t('profile.historyTitle')}\n\n${lines.join('\n')}`,
      { ...backHomeKeyboard(ctx.botState.t('menu.home')) }
    );
  });
}
