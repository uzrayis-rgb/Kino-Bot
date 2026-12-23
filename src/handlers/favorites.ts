import { Telegraf } from 'telegraf';
import { BotContext } from '../middleware/language.middleware.js';
import { userService } from '../services/user.service.js';
import { movieListKeyboard } from '../keyboards/user.keyboard.js';
import { safeEditOrReply, backHomeKeyboard } from './user.js';

export function registerFavoriteHandlers(
  bot: Telegraf<BotContext>,
  refreshMovieCard: (ctx: BotContext, movieId: string) => Promise<void>
): void {
  bot.action(/^menu:favorites:(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    if (!ctx.botState.user) return;
    const page = Number.parseInt(ctx.match[1] ?? '1', 10) || 1;
    const result = await userService.listFavorites(ctx.botState.user.id, page, 8);

    if (result.total === 0) {
      await safeEditOrReply(ctx, ctx.botState.t('favorites.empty'), {
        ...backHomeKeyboard(ctx.botState.t('menu.home')),
      });
      return;
    }

    const kb = movieListKeyboard(
      result.items.map((f) => f.movie),
      ctx.botState.lang,
      result.page,
      result.totalPages,
      'menu:favorites'
    );

    await safeEditOrReply(
      ctx,
      ctx.botState.t('favorites.title', { count: result.total }),
      { ...kb }
    );
  });

  bot.action(/^fav:toggle:([A-Za-z0-9_-]+)$/, async (ctx) => {
    if (!ctx.botState.user) {
      await ctx.answerCbQuery();
      return;
    }
    const movieId = ctx.match[1];
    if (!movieId) return;

    const added = await userService.toggleFavorite(ctx.botState.user.id, movieId);
    await ctx.answerCbQuery(
      ctx.botState.t(added ? 'movie.favoriteAdded' : 'movie.favoriteRemoved')
    );

    await refreshMovieCard(ctx, movieId);
  });
}
