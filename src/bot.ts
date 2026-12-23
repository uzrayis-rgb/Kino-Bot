import { Telegraf } from 'telegraf';
import { AppConfig } from './config/env.js';
import { BotContext, languageMiddleware } from './middleware/language.middleware.js';
import { createErrorHandler } from './middleware/error.middleware.js';
import { registerStartHandlers } from './handlers/start.js';
import { registerLanguageHandlers } from './handlers/language.js';
import { registerProfileHandlers } from './handlers/profile.js';
import { registerReferralHandlers } from './handlers/referral.js';
import { registerFavoriteHandlers } from './handlers/favorites.js';
import {
  handlePendingMovieAction,
  handleUserSearchText,
  registerMovieHandlers,
  sendMovieByCode,
  sendMovieCard,
  setMovieHandlerBotUsername,
} from './handlers/movies.js';
import { registerSubscriptionHandlers } from './handlers/subscription.js';
import { handleAdminWizardInput, registerAdminHandlers } from './handlers/admin.js';
import { adminSessions, userSearchSessions } from './handlers/user.js';

export function createBot(config: AppConfig): Telegraf<BotContext> {
  const bot = new Telegraf<BotContext>(config.botToken);
  setMovieHandlerBotUsername(config.botUsername);

  bot.catch(createErrorHandler());
  bot.use(languageMiddleware);

  // Register feature handlers
  registerStartHandlers(bot, config.adminIds, sendMovieByCode);
  registerLanguageHandlers(bot, config.adminIds);
  registerProfileHandlers(bot);
  registerReferralHandlers(bot, config.botUsername);
  registerFavoriteHandlers(bot, sendMovieCard);
  registerSubscriptionHandlers(bot, config.adminIds, handlePendingMovieAction);
  registerMovieHandlers(bot);
  registerAdminHandlers(bot, config.adminIds);

  // Route media messages (posters / videos) into active admin wizards
  bot.on(['photo', 'video', 'document'], async (ctx) => {
    const handled = await handleAdminWizardInput(ctx, config.adminIds);
    if (!handled) {
      await ctx.reply(ctx.botState.t('search.prompt'), { parse_mode: 'HTML' });
    }
  });

  // Route text messages: admin wizard -> movie code/search
  bot.on('text', async (ctx) => {
    const text = ctx.message.text.trim();
    if (!text) return;

    const userKey = ctx.from?.id.toString();
    if (userKey && adminSessions.has(userKey)) {
      const handled = await handleAdminWizardInput(ctx, config.adminIds);
      if (handled) return;
    }

    if (text.startsWith('/')) {
      return;
    }

    if (userKey) {
      userSearchSessions.delete(userKey);
    }
    await handleUserSearchText(ctx, text);
  });

  return bot;
}
