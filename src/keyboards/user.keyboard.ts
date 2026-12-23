import { Channel, DeliveryMode, Genre, Language, MovieType } from '@prisma/client';
import { Markup } from 'telegraf';
import { translate } from '../middleware/language.middleware.js';
import { MovieWithDetails } from '../services/movie.service.js';

export function mainMenuKeyboard(lang: Language, isAdmin = false) {
  const t = (k: string) => translate(lang, k);
  const rows = [
    [Markup.button.callback(t('menu.search'), 'menu:search')],
    [
      Markup.button.callback(t('menu.favorites'), 'menu:favorites:1'),
      Markup.button.callback(t('menu.top'), 'menu:top'),
    ],
    [
      Markup.button.callback(t('menu.profile'), 'menu:profile'),
      Markup.button.callback(t('menu.referral'), 'menu:referral'),
    ],
    [Markup.button.callback(t('menu.language'), 'menu:language')],
  ];
  if (isAdmin) {
    rows.push([Markup.button.callback(t('menu.admin'), 'adm:home')]);
  }
  return Markup.inlineKeyboard(rows);
}

export function languageKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('🇺🇿 O‘zbekcha', 'lang:set:UZ'),
      Markup.button.callback('🇷🇺 Русский', 'lang:set:RU'),
    ],
    [Markup.button.callback('🏠 Menu', 'menu:home')],
  ]);
}

export function searchMenuKeyboard(lang: Language) {
  const t = (k: string) => translate(lang, k);
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(t('search.byGenre'), 'search:genres'),
      Markup.button.callback(t('search.byYear'), 'search:years'),
    ],
    [
      Markup.button.callback('🎬 ' + t('movie.types.MOVIE'), 'search:type:MOVIE:1'),
      Markup.button.callback('📺 ' + t('movie.types.SERIES'), 'search:type:SERIES:1'),
    ],
    [
      Markup.button.callback('🧸 ' + t('movie.types.CARTOON'), 'search:type:CARTOON:1'),
      Markup.button.callback('🎥 ' + t('movie.types.DOCUMENTARY'), 'search:type:DOCUMENTARY:1'),
    ],
    [Markup.button.callback(t('menu.home'), 'menu:home')],
  ]);
}

export function genresKeyboard(genres: Genre[], lang: Language) {
  const t = (k: string) => translate(lang, k);
  const rows: ReturnType<typeof Markup.button.callback>[][] = [];
  for (let i = 0; i < genres.length; i += 2) {
    const pair = genres.slice(i, i + 2).map((g) =>
      Markup.button.callback(lang === Language.RU ? g.nameRu : g.nameUz, `search:genre:${g.id}:1`)
    );
    rows.push(pair);
  }
  rows.push([Markup.button.callback(t('menu.back'), 'menu:search')]);
  return Markup.inlineKeyboard(rows);
}

export function yearsKeyboard(years: number[], lang: Language) {
  const t = (k: string) => translate(lang, k);
  const rows: ReturnType<typeof Markup.button.callback>[][] = [];
  for (let i = 0; i < years.length; i += 3) {
    const group = years.slice(i, i + 3).map((y) =>
      Markup.button.callback(String(y), `search:year:${y}:1`)
    );
    rows.push(group);
  }
  rows.push([Markup.button.callback(t('menu.back'), 'menu:search')]);
  return Markup.inlineKeyboard(rows);
}

export function topMenuKeyboard(lang: Language) {
  const t = (k: string) => translate(lang, k);
  return Markup.inlineKeyboard([
    [Markup.button.callback(t('top.topRated'), 'top:rated')],
    [Markup.button.callback(t('top.mostWatched'), 'top:watched')],
    [Markup.button.callback(t('top.latest'), 'top:latest')],
    [Markup.button.callback(t('menu.home'), 'menu:home')],
  ]);
}

export function movieListKeyboard(
  movies: Array<{ id: string; code: string; title: string; ratingAverage: number }>,
  lang: Language,
  page: number,
  totalPages: number,
  paginationPrefix: string,
  backAction = 'menu:home'
) {
  const t = (k: string) => translate(lang, k);
  const rows: ReturnType<typeof Markup.button.callback>[][] = movies.map((m) => [
    Markup.button.callback(
      `🎬 [${m.code}] ${m.title.slice(0, 32)} ${m.ratingAverage > 0 ? `⭐${m.ratingAverage.toFixed(1)}` : ''}`,
      `mv:open:${m.id}`
    ),
  ]);

  if (totalPages > 1) {
    const navRow: ReturnType<typeof Markup.button.callback>[] = [];
    if (page > 1) {
      navRow.push(Markup.button.callback('⬅️', `${paginationPrefix}:${page - 1}`));
    }
    navRow.push(Markup.button.callback(`${page}/${totalPages}`, 'noop'));
    if (page < totalPages) {
      navRow.push(Markup.button.callback('➡️', `${paginationPrefix}:${page + 1}`));
    }
    rows.push(navRow);
  }

  rows.push([
    Markup.button.callback(t('menu.back'), backAction),
    Markup.button.callback(t('menu.home'), 'menu:home'),
  ]);
  return Markup.inlineKeyboard(rows);
}

export function movieDetailKeyboard(
  movie: MovieWithDetails,
  isFav: boolean,
  lang: Language
) {
  const t = (k: string) => translate(lang, k);
  const rows: Array<Array<ReturnType<typeof Markup.button.callback> | ReturnType<typeof Markup.button.url>>> = [];

  if (movie.movieType === MovieType.SERIES && movie.series && movie.series.seasons.length > 0) {
    const seasonButtons = movie.series.seasons.map((s) =>
      Markup.button.callback(`📺 ${s.seasonNumber}-fasl`, `mv:season:${movie.id}:${s.id}`)
    );
    for (let i = 0; i < seasonButtons.length; i += 2) {
      rows.push(seasonButtons.slice(i, i + 2));
    }
  } else if (movie.parts.length > 0) {
    const partButtons = movie.parts.map((p) =>
      Markup.button.callback(`▶️ ${p.partNumber}-qism`, `mv:part:${p.id}`)
    );
    for (let i = 0; i < partButtons.length; i += 2) {
      rows.push(partButtons.slice(i, i + 2));
    }
  } else if (movie.deliveryMode === DeliveryMode.CHANNEL_POST && movie.channelPostUrl) {
    rows.push([Markup.button.url(t('movie.openChannelPost'), movie.channelPostUrl)]);
  } else {
    rows.push([Markup.button.callback(t('movie.watch'), `mv:watch:${movie.id}`)]);
  }

  rows.push([
    Markup.button.callback(
      isFav ? t('movie.removeFavorite') : t('movie.addFavorite'),
      `fav:toggle:${movie.id}`
    ),
    Markup.button.callback(t('movie.rate'), `mv:rate_menu:${movie.id}`),
  ]);

  rows.push([Markup.button.callback(t('menu.home'), 'menu:home')]);
  return Markup.inlineKeyboard(rows);
}

export function ratingKeyboard(movieId: string, lang: Language) {
  const t = (k: string) => translate(lang, k);
  return Markup.inlineKeyboard([
    [1, 2, 3, 4, 5].map((n) => Markup.button.callback(`${'⭐'.repeat(1)} ${n}`, `mv:rate:${movieId}:${n}`)),
    [Markup.button.callback(t('menu.back'), `mv:open:${movieId}`)],
  ]);
}

export function subscriptionKeyboard(
  channels: Channel[],
  lang: Language,
  pendingAction?: string
) {
  const t = (k: string) => translate(lang, k);
  const rows: Array<Array<ReturnType<typeof Markup.button.url> | ReturnType<typeof Markup.button.callback>>> = [];

  for (const ch of channels) {
    const url = ch.publicLink ?? ch.inviteLink;
    if (url) {
      rows.push([Markup.button.url(`${t('subscription.joinPrefix')} ${ch.title}`, url)]);
    }
  }

  const verifyData = pendingAction ? `sub:verify:${pendingAction}` : 'sub:verify:home';
  rows.push([Markup.button.callback(t('subscription.verifyBtn'), verifyData)]);
  return Markup.inlineKeyboard(rows);
}

export function profileKeyboard(lang: Language) {
  const t = (k: string) => translate(lang, k);
  return Markup.inlineKeyboard([
    [Markup.button.callback(t('profile.historyBtn'), 'profile:history')],
    [
      Markup.button.callback(t('menu.favorites'), 'menu:favorites:1'),
      Markup.button.callback(t('menu.referral'), 'menu:referral'),
    ],
    [Markup.button.callback(t('menu.home'), 'menu:home')],
  ]);
}

export function referralKeyboard(link: string, lang: Language) {
  const t = (k: string) => translate(lang, k);
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(t('referral.shareText'))}`;
  return Markup.inlineKeyboard([
    [Markup.button.url(t('referral.shareBtn'), shareUrl)],
    [Markup.button.callback(t('menu.home'), 'menu:home')],
  ]);
}
