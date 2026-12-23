import { DeliveryMode, Language, MovieType } from '@prisma/client';
import { Markup, Telegraf } from 'telegraf';
import { BotContext } from '../middleware/language.middleware.js';
import { movieService, MovieWithDetails } from '../services/movie.service.js';
import { userService } from '../services/user.service.js';
import {
  genresKeyboard,
  movieDetailKeyboard,
  movieListKeyboard,
  ratingKeyboard,
  searchMenuKeyboard,
  topMenuKeyboard,
  yearsKeyboard,
} from '../keyboards/user.keyboard.js';
import { escapeHtml, formatDuration } from '../utils/validators.js';
import { ensureSubscribed } from './subscription.js';
import { backHomeKeyboard, lastSearchQueries, safeEditOrReply, userSearchSessions } from './user.js';

let configuredBotTag = '@PLAYX_KINO';

export function setMovieHandlerBotUsername(username: string): void {
  const clean = username.trim().replace(/^@/, '');
  configuredBotTag = clean ? `@${clean}` : '@PLAYX_KINO';
}

export function formatMovieCard(movie: MovieWithDetails, lang: Language, t: BotContext['botState']['t']): string {
  const genres = movie.genres
    .map((g) => (lang === Language.RU ? g.genre.nameRu : g.genre.nameUz))
    .join(', ');

  const lines: string[] = [
    `🎬 <b>${escapeHtml(movie.title)}</b>${movie.isPremiumOnly ? `  ${t('movie.premiumBadge')}` : ''}`,
  ];

  if (movie.altTitle) {
    lines.push(`<i>${escapeHtml(movie.altTitle)}</i>`);
  }

  lines.push('');
  lines.push(`🆔 <b>${t('movie.codeLabel')}:</b> <code>${escapeHtml(movie.code)}</code>`);
  lines.push(`📅 <b>${t('movie.yearLabel')}:</b> ${movie.releaseYear}`);
  lines.push(`🌍 <b>${t('movie.countryLabel')}:</b> ${escapeHtml(movie.country)}`);
  if (genres) lines.push(`🎭 <b>${t('movie.genreLabel')}:</b> ${escapeHtml(genres)}`);
  lines.push(`🗣 <b>${t('movie.languageLabel')}:</b> ${escapeHtml(movie.movieLanguage)}`);
  lines.push(`🎞 <b>${t('movie.typeLabel')}:</b> ${t(`movie.types.${movie.movieType}`)}`);
  if (movie.quality) lines.push(`📺 <b>${t('movie.qualityLabel')}:</b> ${escapeHtml(movie.quality)}`);
  if (movie.durationMinutes) {
    lines.push(`⏱ <b>${t('movie.durationLabel')}:</b> ${formatDuration(movie.durationMinutes)}`);
  }
  lines.push(
    `⭐ <b>${t('movie.ratingLabel')}:</b> ${movie.ratingAverage.toFixed(1)}/5 (${movie.ratingCount})`
  );
  lines.push(`👁 <b>${t('movie.viewsLabel')}:</b> ${movie.viewCount}`);
  lines.push('');
  lines.push(escapeHtml(movie.description.slice(0, 650)));

  return lines.join('\n');
}

export async function sendMovieCard(ctx: BotContext, movieId: string): Promise<void> {
  const movie = await movieService.getById(movieId);
  if (!movie || !movie.isActive) {
    await safeEditOrReply(ctx, ctx.botState.t('movie.notFound'), {
      ...backHomeKeyboard(ctx.botState.t('menu.home')),
    });
    return;
  }

  const isFav = ctx.botState.user
    ? await userService.isFavorite(ctx.botState.user.id, movie.id)
    : false;
  const caption = formatMovieCard(movie, ctx.botState.lang, ctx.botState.t);
  const keyboard = movieDetailKeyboard(movie, isFav, ctx.botState.lang);

  if (movie.posterFileId) {
    try {
      await ctx.replyWithPhoto(movie.posterFileId, {
        caption,
        parse_mode: 'HTML',
        ...keyboard,
      });
      return;
    } catch {
      // Fallback to text card if poster file_id is unavailable
    }
  }

  await safeEditOrReply(ctx, caption, { ...keyboard });
}

export async function sendMovieByCode(ctx: BotContext, code: string): Promise<void> {
  const movie = await movieService.getByCode(code);
  if (!movie) {
    await ctx.reply(ctx.botState.t('movie.notFound'), {
      parse_mode: 'HTML',
      ...backHomeKeyboard(ctx.botState.t('menu.home')),
    });
    return;
  }

  const ok = await ensureSubscribed(ctx, `code_${movie.code}`);
  if (!ok) return;

  await sendMovieCard(ctx, movie.id);
}

async function deliverVideoAsset(
  ctx: BotContext,
  options: {
    movieId: string;
    title: string;
    code: string;
    isPremiumOnly: boolean;
    deliveryMode: DeliveryMode;
    videoFileId: string | null;
    channelPostUrl: string | null;
    partId?: string;
    episodeId?: string;
    pendingAction: string;
  }
): Promise<void> {
  const subscribed = await ensureSubscribed(ctx, options.pendingAction);
  if (!subscribed) return;

  if (options.isPremiumOnly && ctx.botState.user) {
    const active = await userService.isUserPremiumActive(ctx.botState.user);
    if (!active) {
      await ctx.reply(ctx.botState.t('movie.premiumOnly'), { parse_mode: 'HTML' });
      return;
    }
  }

  if (options.deliveryMode === DeliveryMode.CHANNEL_POST && options.channelPostUrl) {
    await ctx.reply(`🎬 <b>${escapeHtml(options.title)}</b>\n\n📢`, {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.url(ctx.botState.t('movie.openChannelPost'), options.channelPostUrl)],
      ]),
    });
    if (ctx.botState.user) {
      await movieService.recordView(
        ctx.botState.user.id,
        options.movieId,
        options.partId,
        options.episodeId
      );
    }
    return;
  }

  if (!options.videoFileId) {
    await ctx.reply(ctx.botState.t('movie.noVideo'));
    return;
  }

  await ctx.replyWithVideo(options.videoFileId, {
    caption: `🎬 <b>${escapeHtml(options.title)}</b>\n🆔 <code>${escapeHtml(options.code)}</code>\n\n${escapeHtml(configuredBotTag)}`,
    parse_mode: 'HTML',
    protect_content: false,
  });

  if (ctx.botState.user) {
    await movieService.recordView(
      ctx.botState.user.id,
      options.movieId,
      options.partId,
      options.episodeId
    );
  }
}

export async function handlePendingMovieAction(
  ctx: BotContext,
  pendingAction: string
): Promise<void> {
  if (pendingAction.startsWith('code_')) {
    await sendMovieByCode(ctx, pendingAction.slice(5));
    return;
  }
  if (pendingAction.startsWith('watch_')) {
    const movie = await movieService.getById(pendingAction.slice(6));
    if (!movie) return;
    await deliverVideoAsset(ctx, {
      movieId: movie.id,
      title: movie.title,
      code: movie.code,
      isPremiumOnly: movie.isPremiumOnly,
      deliveryMode: movie.deliveryMode,
      videoFileId: movie.videoFileId,
      channelPostUrl: movie.channelPostUrl,
      pendingAction,
    });
    return;
  }
  if (pendingAction.startsWith('part_')) {
    const part = await movieService.getPart(pendingAction.slice(5));
    if (!part) return;
    await deliverVideoAsset(ctx, {
      movieId: part.movieId,
      title: `${part.movie.title} — ${part.title}`,
      code: part.movie.code,
      isPremiumOnly: part.movie.isPremiumOnly,
      deliveryMode: part.deliveryMode,
      videoFileId: part.videoFileId,
      channelPostUrl: part.channelPostUrl,
      partId: part.id,
      pendingAction,
    });
    return;
  }
  if (pendingAction.startsWith('ep_')) {
    const ep = await movieService.getEpisode(pendingAction.slice(3));
    if (!ep) return;
    const movie = ep.season.series.movie;
    await deliverVideoAsset(ctx, {
      movieId: movie.id,
      title: `${movie.title} — ${ep.season.seasonNumber}x${ep.episodeNumber} ${ep.title}`,
      code: movie.code,
      isPremiumOnly: movie.isPremiumOnly,
      deliveryMode: ep.deliveryMode,
      videoFileId: ep.videoFileId,
      channelPostUrl: ep.channelPostUrl,
      episodeId: ep.id,
      pendingAction,
    });
  }
}

export function registerMovieHandlers(bot: Telegraf<BotContext>): void {
  bot.action('menu:search', async (ctx) => {
    await ctx.answerCbQuery();
    if (ctx.from) {
      userSearchSessions.set(ctx.from.id.toString(), { mode: 'awaiting_query' });
    }
    await safeEditOrReply(ctx, ctx.botState.t('search.prompt'), {
      ...searchMenuKeyboard(ctx.botState.lang),
    });
  });

  bot.action('search:genres', async (ctx) => {
    await ctx.answerCbQuery();
    const genres = await movieService.listGenres();
    if (genres.length === 0) {
      await safeEditOrReply(ctx, ctx.botState.t('search.noResults'), {
        ...searchMenuKeyboard(ctx.botState.lang),
      });
      return;
    }
    await safeEditOrReply(ctx, ctx.botState.t('search.chooseGenre'), {
      ...genresKeyboard(genres, ctx.botState.lang),
    });
  });

  bot.action(/^search:genre:([A-Za-z0-9_-]+):(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const genreId = ctx.match[1];
    const page = Number.parseInt(ctx.match[2] ?? '1', 10) || 1;
    if (!genreId) return;

    const result = await movieService.getByGenre(genreId, page, 8);
    if (result.total === 0) {
      await safeEditOrReply(ctx, ctx.botState.t('search.noResults'), {
        ...searchMenuKeyboard(ctx.botState.lang),
      });
      return;
    }
    const kb = movieListKeyboard(
      result.items,
      ctx.botState.lang,
      result.page,
      result.totalPages,
      `search:genre:${genreId}`,
      'search:genres'
    );
    await safeEditOrReply(
      ctx,
      ctx.botState.t('search.resultsTitle', { count: result.total }),
      { ...kb }
    );
  });

  bot.action('search:years', async (ctx) => {
    await ctx.answerCbQuery();
    const years = await movieService.listAvailableYears(12);
    if (years.length === 0) {
      await safeEditOrReply(ctx, ctx.botState.t('search.noResults'), {
        ...searchMenuKeyboard(ctx.botState.lang),
      });
      return;
    }
    await safeEditOrReply(ctx, ctx.botState.t('search.chooseYear'), {
      ...yearsKeyboard(years, ctx.botState.lang),
    });
  });

  bot.action(/^search:year:(\d{4}):(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const year = Number.parseInt(ctx.match[1] ?? '2024', 10);
    const page = Number.parseInt(ctx.match[2] ?? '1', 10) || 1;
    const result = await movieService.getByYear(year, page, 8);
    if (result.total === 0) {
      await safeEditOrReply(ctx, ctx.botState.t('search.noResults'), {
        ...searchMenuKeyboard(ctx.botState.lang),
      });
      return;
    }
    const kb = movieListKeyboard(
      result.items,
      ctx.botState.lang,
      result.page,
      result.totalPages,
      `search:year:${year}`,
      'search:years'
    );
    await safeEditOrReply(
      ctx,
      ctx.botState.t('search.resultsTitle', { count: result.total }),
      { ...kb }
    );
  });

  bot.action(/^search:type:(MOVIE|SERIES|CARTOON|DOCUMENTARY):(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const type = ctx.match[1] as MovieType;
    const page = Number.parseInt(ctx.match[2] ?? '1', 10) || 1;
    const result = await movieService.listAllMovies(page, 8, type, true);
    if (result.total === 0) {
      await safeEditOrReply(ctx, ctx.botState.t('search.noResults'), {
        ...searchMenuKeyboard(ctx.botState.lang),
      });
      return;
    }
    const kb = movieListKeyboard(
      result.items,
      ctx.botState.lang,
      result.page,
      result.totalPages,
      `search:type:${type}`,
      'menu:search'
    );
    await safeEditOrReply(
      ctx,
      ctx.botState.t('search.resultsTitle', { count: result.total }),
      { ...kb }
    );
  });

  bot.action(/^search:q:(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const page = Number.parseInt(ctx.match[1] ?? '1', 10) || 1;
    const query = ctx.from ? lastSearchQueries.get(ctx.from.id.toString()) : undefined;
    if (!query) {
      await safeEditOrReply(ctx, ctx.botState.t('errors.expired'), {
        ...searchMenuKeyboard(ctx.botState.lang),
      });
      return;
    }
    const results = await movieService.searchMovies(query, { page, pageSize: 8 });
    if (results.total === 0) {
      await safeEditOrReply(ctx, ctx.botState.t('search.noResults'), {
        ...searchMenuKeyboard(ctx.botState.lang),
      });
      return;
    }
    const kb = movieListKeyboard(
      results.items,
      ctx.botState.lang,
      results.page,
      results.totalPages,
      'search:q',
      'menu:search'
    );
    await safeEditOrReply(
      ctx,
      ctx.botState.t('search.resultsTitle', { count: results.total }),
      { ...kb }
    );
  });

  bot.action('menu:top', async (ctx) => {
    await ctx.answerCbQuery();
    await safeEditOrReply(ctx, ctx.botState.t('top.title'), {
      ...topMenuKeyboard(ctx.botState.lang),
    });
  });

  bot.action(/^top:(rated|watched|latest)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const mode = ctx.match[1] as 'rated' | 'watched' | 'latest';
    const items = await movieService.getTopMovies(mode, 10);
    if (items.length === 0) {
      await safeEditOrReply(ctx, ctx.botState.t('search.noResults'), {
        ...topMenuKeyboard(ctx.botState.lang),
      });
      return;
    }
    const labelKey =
      mode === 'rated' ? 'top.topRated' : mode === 'watched' ? 'top.mostWatched' : 'top.latest';
    const kb = movieListKeyboard(items, ctx.botState.lang, 1, 1, `top:${mode}`, 'menu:top');
    await safeEditOrReply(ctx, `🔥 <b>${ctx.botState.t(labelKey)}</b>`, { ...kb });
  });

  bot.action(/^mv:open:([A-Za-z0-9_-]+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const movieId = ctx.match[1];
    if (!movieId) return;
    await sendMovieCard(ctx, movieId);
  });

  bot.action(/^mv:watch:([A-Za-z0-9_-]+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const movieId = ctx.match[1];
    if (!movieId) return;
    const movie = await movieService.getById(movieId);
    if (!movie || !movie.isActive) {
      await ctx.reply(ctx.botState.t('movie.notFound'));
      return;
    }
    await deliverVideoAsset(ctx, {
      movieId: movie.id,
      title: movie.title,
      code: movie.code,
      isPremiumOnly: movie.isPremiumOnly,
      deliveryMode: movie.deliveryMode,
      videoFileId: movie.videoFileId,
      channelPostUrl: movie.channelPostUrl,
      pendingAction: `watch_${movie.id}`,
    });
  });

  bot.action(/^mv:part:([A-Za-z0-9_-]+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const partId = ctx.match[1];
    if (!partId) return;
    const part = await movieService.getPart(partId);
    if (!part || !part.isActive) {
      await ctx.reply(ctx.botState.t('movie.notFound'));
      return;
    }
    await deliverVideoAsset(ctx, {
      movieId: part.movieId,
      title: `${part.movie.title} — ${part.title}`,
      code: part.movie.code,
      isPremiumOnly: part.movie.isPremiumOnly,
      deliveryMode: part.deliveryMode,
      videoFileId: part.videoFileId,
      channelPostUrl: part.channelPostUrl,
      partId: part.id,
      pendingAction: `part_${part.id}`,
    });
  });

  bot.action(/^mv:season:([A-Za-z0-9_-]+):([A-Za-z0-9_-]+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const movieId = ctx.match[1];
    const seasonId = ctx.match[2];
    if (!movieId || !seasonId) return;
    const movie = await movieService.getById(movieId);
    const season = movie?.series?.seasons.find((s) => s.id === seasonId);
    if (!movie || !season) {
      await ctx.reply(ctx.botState.t('movie.notFound'));
      return;
    }
    const rows = season.episodes.map((ep) => [
      Markup.button.callback(
        `▶️ ${ep.episodeNumber}-qism: ${ep.title.slice(0, 28)}`,
        `mv:ep:${ep.id}`
      ),
    ]);
    rows.push([Markup.button.callback(ctx.botState.t('menu.back'), `mv:open:${movieId}`)]);
    await safeEditOrReply(
      ctx,
      ctx.botState.t('movie.episodesTitle', { season: season.seasonNumber }),
      { ...Markup.inlineKeyboard(rows) }
    );
  });

  bot.action(/^mv:ep:([A-Za-z0-9_-]+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const episodeId = ctx.match[1];
    if (!episodeId) return;
    const ep = await movieService.getEpisode(episodeId);
    if (!ep || !ep.isActive) {
      await ctx.reply(ctx.botState.t('movie.notFound'));
      return;
    }
    const movie = ep.season.series.movie;
    await deliverVideoAsset(ctx, {
      movieId: movie.id,
      title: `${movie.title} — ${ep.season.seasonNumber}x${ep.episodeNumber} ${ep.title}`,
      code: movie.code,
      isPremiumOnly: movie.isPremiumOnly,
      deliveryMode: ep.deliveryMode,
      videoFileId: ep.videoFileId,
      channelPostUrl: ep.channelPostUrl,
      episodeId: ep.id,
      pendingAction: `ep_${ep.id}`,
    });
  });

  bot.action(/^mv:rate_menu:([A-Za-z0-9_-]+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const movieId = ctx.match[1];
    if (!movieId) return;
    await safeEditOrReply(ctx, `🌟 <b>${ctx.botState.t('movie.rate')}</b> (1–5):`, {
      ...ratingKeyboard(movieId, ctx.botState.lang),
    });
  });

  bot.action(/^mv:rate:([A-Za-z0-9_-]+):([1-5])$/, async (ctx) => {
    if (!ctx.botState.user) {
      await ctx.answerCbQuery();
      return;
    }
    const movieId = ctx.match[1];
    const value = Number.parseInt(ctx.match[2] ?? '5', 10);
    if (!movieId) return;

    const result = await movieService.rateMovie(ctx.botState.user.id, movieId, value);
    if (!result.created) {
      await ctx.answerCbQuery(
        ctx.botState.t('movie.alreadyRated', { value: result.existingValue ?? value }),
        { show_alert: true }
      );
      return;
    }

    await ctx.answerCbQuery(ctx.botState.t('movie.rated', { value }), { show_alert: true });
    await sendMovieCard(ctx, movieId);
  });
}

export async function handleUserSearchText(ctx: BotContext, text: string): Promise<void> {
  const query = text.trim();
  if (!query) return;

  // Direct movie code lookup first
  if (/^[A-Za-z0-9_-]{1,20}$/.test(query)) {
    const exactMovie = await movieService.getByCode(query);
    if (exactMovie) {
      if (ctx.botState.user) {
        await userService.recordSearch(ctx.botState.user.id, query, 1);
      }
      const ok = await ensureSubscribed(ctx, `code_${exactMovie.code}`);
      if (!ok) return;
      await sendMovieCard(ctx, exactMovie.id);
      return;
    }
  }

  const results = await movieService.searchMovies(query, { page: 1, pageSize: 8 });
  if (ctx.botState.user) {
    await userService.recordSearch(ctx.botState.user.id, query, results.total);
  }

  if (results.total === 0) {
    await ctx.reply(ctx.botState.t('search.noResults'), {
      parse_mode: 'HTML',
      ...searchMenuKeyboard(ctx.botState.lang),
    });
    return;
  }

  if (ctx.from) {
    lastSearchQueries.set(ctx.from.id.toString(), query);
  }
  const kb = movieListKeyboard(
    results.items,
    ctx.botState.lang,
    results.page,
    results.totalPages,
    'search:q',
    'menu:search'
  );
  await ctx.reply(ctx.botState.t('search.resultsTitle', { count: results.total }), {
    parse_mode: 'HTML',
    ...kb,
  });
}
