import {
  AdTargetType,
  AdminRole,
  DeliveryMode,
  MovieType,
} from '@prisma/client';
import { Markup, Telegraf } from 'telegraf';
import { prisma } from '../database/prisma.js';
import {
  logAdminActivity,
  requireAdmin,
  roleDefaults,
} from '../middleware/admin.middleware.js';
import { BotContext } from '../middleware/language.middleware.js';
import {
  adminAdminsKeyboard,
  adminAdsKeyboard,
  adminChannelsKeyboard,
  adminMainKeyboard,
  adminMoviesKeyboard,
  adminPremiumKeyboard,
  adminSeriesKeyboard,
  adminSettingsKeyboard,
  adminUsersKeyboard,
  cancelKeyboard,
} from '../keyboards/admin.keyboard.js';
import { movieService } from '../services/movie.service.js';
import { channelService } from '../services/channel.service.js';
import { userService } from '../services/user.service.js';
import { statisticsService } from '../services/statistics.service.js';
import { broadcastService } from '../services/broadcast.service.js';
import { referralService } from '../services/referral.service.js';
import { escapeHtml, safeBigInt, safeUrlSchema } from '../utils/validators.js';
import { adminSessions, safeEditOrReply } from './user.js';

function getSessionKey(ctx: BotContext): string | null {
  return ctx.from ? ctx.from.id.toString() : null;
}

export function registerAdminHandlers(
  bot: Telegraf<BotContext>,
  adminIds: bigint[]
): void {
  const showHome = async (ctx: BotContext) => {
    const perms = await requireAdmin(ctx, adminIds);
    if (!perms) return;
    const key = getSessionKey(ctx);
    if (key) adminSessions.delete(key);
    await safeEditOrReply(
      ctx,
      ctx.botState.t('admin.title', { role: perms.role }),
      { ...adminMainKeyboard(perms, ctx.botState.lang) }
    );
  };

  bot.command('admin', showHome);
  bot.action('adm:home', async (ctx) => {
    await ctx.answerCbQuery();
    await showHome(ctx);
  });

  bot.action(/^adm:cancel:(.+)$/, async (ctx) => {
    await ctx.answerCbQuery('Bekor qilindi');
    const key = getSessionKey(ctx);
    if (key) adminSessions.delete(key);
    await showHome(ctx);
  });

  // ── STATISTICS & EXPORT ──
  bot.action('adm:stats', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canViewStats');
    if (!perms) return;
    await ctx.answerCbQuery();
    const s = await statisticsService.getOverview();
    const topLines = s.topMovies
      .map((m, i) => `${i + 1}. [${escapeHtml(m.code)}] ${escapeHtml(m.title)} — ${m.viewCount} 👁`)
      .join('\n');

    const text = [
      '📊 <b>PLAYX KINO — Statistika</b>',
      '',
      `👥 Jami foydalanuvchilar: <b>${s.users.total}</b>`,
      `• Bugun yangi: <b>${s.users.newToday}</b>`,
      `• Faol (24s / 7k): <b>${s.users.activeToday} / ${s.users.activeWeek}</b>`,
      `• O‘zbek / Rus: <b>${s.users.uzCount} / ${s.users.ruCount}</b>`,
      `• Premium: <b>${s.users.premium}</b>`,
      `• Bloklangan: <b>${s.users.banned}</b>`,
      '',
      `🎬 Katalog: <b>${s.catalog.totalMovies}</b>`,
      `• Filmlar: <b>${s.catalog.movies}</b> | Seriallar: <b>${s.catalog.series}</b>`,
      `• Multfilm: <b>${s.catalog.cartoons}</b> | Hujjatli: <b>${s.catalog.documentaries}</b>`,
      `• Qismlar: <b>${s.catalog.totalParts}</b> | Serial qismlari: <b>${s.catalog.totalEpisodes}</b>`,
      `• Jami ko‘rishlar: <b>${s.catalog.totalViews}</b>`,
      `• Sevimlilar: <b>${s.catalog.totalFavorites}</b> | Baholar: <b>${s.catalog.totalRatings}</b>`,
      '',
      `📢 Kanallar: <b>${s.channels.mandatory}/${s.channels.total}</b> majburiy`,
      `👥 Referallar: <b>${s.referrals.total}</b> (${s.referrals.totalRewardPoints} ball)`,
      `📣 Reklama: <b>${s.ads.total}</b> kampaniya (${s.ads.sentMessages} yuborildi, ${s.ads.failedMessages} xato)`,
      topLines ? `\n🔥 <b>Top 5 kino:</b>\n${topLines}` : '',
    ].join('\n');

    await safeEditOrReply(ctx, text, {
      ...Markup.inlineKeyboard([[Markup.button.callback('⬅️ Admin panel', 'adm:home')]]),
    });
  });

  bot.action('adm:export', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canViewStats');
    if (!perms) return;
    await ctx.answerCbQuery('Hisobot tayyorlanmoqda...');
    const csv = await statisticsService.exportCsvReport();
    await ctx.replyWithDocument({
      source: Buffer.from(csv, 'utf-8'),
      filename: `playx-kino-report-${new Date().toISOString().slice(0, 10)}.csv`,
    });
    await logAdminActivity(perms, 'export_report', 'report');
  });

  // ── MOVIES ──
  bot.action('adm:movies', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageMovies');
    if (!perms) return;
    await ctx.answerCbQuery();
    await safeEditOrReply(ctx, '🎬 <b>Kinolar boshqaruvi</b>', {
      ...adminMoviesKeyboard(),
    });
  });

  bot.action('adm:movie:add', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageMovies');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, {
      flow: 'add_movie',
      step: 'code',
      data: { movieType: MovieType.MOVIE },
    });
    await safeEditOrReply(
      ctx,
      '➕ <b>Yangi kino qo‘shish</b>\n\n1/10: Unikal kino kodini yuboring (avtomatik yaratish uchun <code>auto</code> deb yozing):',
      { ...cancelKeyboard('adm:movies') }
    );
  });

  bot.action(/^adm:movie:list:(\d+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageMovies');
    if (!perms) return;
    await ctx.answerCbQuery();
    const page = Number.parseInt(ctx.match[1] ?? '1', 10) || 1;
    const res = await movieService.listAllMovies(page, 8);
    if (res.total === 0) {
      await safeEditOrReply(ctx, 'Katalog hozircha bo‘sh.', { ...adminMoviesKeyboard() });
      return;
    }
    const rows = res.items.map((m) => [
      Markup.button.callback(
        `${m.isActive ? '✅' : '🚫'} [${m.code}] ${m.title.slice(0, 26)}`,
        `adm:movie:manage:${m.id}`
      ),
    ]);
    const nav: ReturnType<typeof Markup.button.callback>[] = [];
    if (res.page > 1) nav.push(Markup.button.callback('⬅️', `adm:movie:list:${res.page - 1}`));
    nav.push(Markup.button.callback(`${res.page}/${res.totalPages}`, 'noop'));
    if (res.page < res.totalPages) nav.push(Markup.button.callback('➡️', `adm:movie:list:${res.page + 1}`));
    rows.push(nav);
    rows.push([Markup.button.callback('⬅️ Kinolar', 'adm:movies')]);

    await safeEditOrReply(ctx, `📋 <b>Kinolar (${res.total} ta)</b>:`, {
      ...Markup.inlineKeyboard(rows),
    });
  });

  bot.action(/^adm:movie:manage:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageMovies');
    if (!perms) return;
    await ctx.answerCbQuery();
    const movie = await movieService.getById(ctx.match[1] ?? '');
    if (!movie) {
      await safeEditOrReply(ctx, 'Kino topilmadi.', { ...adminMoviesKeyboard() });
      return;
    }
    const text = [
      `🎬 <b>[${escapeHtml(movie.code)}] ${escapeHtml(movie.title)}</b>`,
      `📅 ${movie.releaseYear} | 🎭 ${movie.movieType}`,
      `📤 Rejim: <b>${movie.deliveryMode}</b>`,
      `💎 Premium: <b>${movie.isPremiumOnly ? 'Ha' : "Yo'q"}</b>`,
      `📌 Holat: <b>${movie.isActive ? 'Faol' : 'O‘chirilgan'}</b>`,
      `👁 Ko‘rishlar: <b>${movie.viewCount}</b>`,
    ].join('\n');

    await safeEditOrReply(ctx, text, {
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback(
            movie.isActive ? '🚫 Yashirish' : '✅ Faollashtirish',
            `adm:movie:toggle_active:${movie.id}`
          ),
          Markup.button.callback(
            movie.isPremiumOnly ? '🔓 Bepul qilish' : '💎 Premium qilish',
            `adm:movie:toggle_prem:${movie.id}`
          ),
        ],
        [
          Markup.button.callback('📤 Rejimni almashtirish', `adm:movie:toggle_mode:${movie.id}`),
          Markup.button.callback('🗑 O‘chirish', `adm:movie:del:${movie.id}`),
        ],
        [Markup.button.callback('⬅️ Ro‘yxat', 'adm:movie:list:1')],
      ]),
    });
  });

  bot.action(/^adm:movie:toggle_active:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageMovies');
    if (!perms) return;
    const movie = await movieService.getById(ctx.match[1] ?? '');
    if (!movie) return;
    await movieService.updateMovie(movie.id, { isActive: !movie.isActive });
    await logAdminActivity(perms, 'movie_toggle_active', 'movie', movie.id);
    await ctx.answerCbQuery('Yangilandi');
    await safeEditOrReply(ctx, '✅ Kino holati yangilandi.', { ...adminMoviesKeyboard() });
  });

  bot.action(/^adm:movie:toggle_prem:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageMovies');
    if (!perms) return;
    const movie = await movieService.getById(ctx.match[1] ?? '');
    if (!movie) return;
    await movieService.updateMovie(movie.id, { isPremiumOnly: !movie.isPremiumOnly });
    await logAdminActivity(perms, 'movie_toggle_premium', 'movie', movie.id);
    await ctx.answerCbQuery('Yangilandi');
    await safeEditOrReply(ctx, '✅ Kino premium holati yangilandi.', { ...adminMoviesKeyboard() });
  });

  bot.action(/^adm:movie:toggle_mode:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageMovies');
    if (!perms) return;
    const movie = await movieService.getById(ctx.match[1] ?? '');
    if (!movie) return;
    const nextMode =
      movie.deliveryMode === DeliveryMode.DIRECT
        ? DeliveryMode.CHANNEL_POST
        : DeliveryMode.DIRECT;
    await movieService.updateMovie(movie.id, { deliveryMode: nextMode });
    await logAdminActivity(perms, 'movie_toggle_delivery_mode', 'movie', movie.id, { nextMode });
    await ctx.answerCbQuery(`Rejim: ${nextMode}`);
    await safeEditOrReply(ctx, `✅ Yetkazish rejimi: <b>${nextMode}</b>`, {
      ...adminMoviesKeyboard(),
    });
  });

  bot.action(/^adm:movie:del:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageMovies');
    if (!perms) return;
    const movieId = ctx.match[1] ?? '';
    await movieService.deleteMovie(movieId);
    await logAdminActivity(perms, 'movie_delete', 'movie', movieId);
    await ctx.answerCbQuery('O‘chirildi');
    await safeEditOrReply(ctx, '🗑 Kino muvaffaqiyatli o‘chirildi.', {
      ...adminMoviesKeyboard(),
    });
  });

  bot.action('adm:movie:add_part', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageMovies');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'add_part', step: 'code', data: {} });
    await safeEditOrReply(
      ctx,
      '🎞️ <b>Kino qismi qo‘shish</b>\n\nKino kodini yuboring:',
      { ...cancelKeyboard('adm:movies') }
    );
  });

  bot.action('adm:genre:add', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageMovies');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'add_genre', step: 'names', data: {} });
    await safeEditOrReply(
      ctx,
      '🎭 <b>Janr qo‘shish</b>\n\nQuyidagi formatda yuboring:\n<code>Fantastika | Фантастика</code>',
      { ...cancelKeyboard('adm:movies') }
    );
  });

  // ── SERIES ──
  bot.action('adm:series', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageSeries');
    if (!perms) return;
    await ctx.answerCbQuery();
    await safeEditOrReply(ctx, '📺 <b>Seriallar boshqaruvi</b>', {
      ...adminSeriesKeyboard(),
    });
  });

  bot.action('adm:series:add', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageSeries');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, {
      flow: 'add_movie',
      step: 'code',
      data: { movieType: MovieType.SERIES },
    });
    await safeEditOrReply(
      ctx,
      '➕ <b>Yangi serial qo‘shish</b>\n\nSerial kodini yuboring (yoki <code>auto</code>):',
      { ...cancelKeyboard('adm:series') }
    );
  });

  bot.action(/^adm:series:list:(\d+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageSeries');
    if (!perms) return;
    await ctx.answerCbQuery();
    const res = await movieService.listAllMovies(1, 12, MovieType.SERIES);
    if (res.total === 0) {
      await safeEditOrReply(ctx, 'Seriallar hozircha yo‘q.', { ...adminSeriesKeyboard() });
      return;
    }
    const rows = res.items.map((s) => [
      Markup.button.callback(`📺 [${s.code}] ${s.title}`, `adm:movie:manage:${s.id}`),
    ]);
    rows.push([Markup.button.callback('⬅️ Seriallar', 'adm:series')]);
    await safeEditOrReply(ctx, `📋 <b>Seriallar (${res.total} ta)</b>`, {
      ...Markup.inlineKeyboard(rows),
    });
  });

  bot.action('adm:series:add_ep', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageSeries');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'add_episode', step: 'code', data: {} });
    await safeEditOrReply(
      ctx,
      '📺 <b>Serial qismi qo‘shish</b>\n\nSerial kodini yuboring:',
      { ...cancelKeyboard('adm:series') }
    );
  });

  // ── CHANNELS ──
  bot.action('adm:channels', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageChannels');
    if (!perms) return;
    await ctx.answerCbQuery();
    await safeEditOrReply(ctx, '📢 <b>Majburiy obuna kanallari</b>', {
      ...adminChannelsKeyboard(),
    });
  });

  bot.action('adm:channel:add', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageChannels');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'add_channel', step: 'input', data: { requestJoin: false } });
    await safeEditOrReply(
      ctx,
      '📢 <b>Kanal qo‘shish</b>\n\nBotni avval kanalga administrator qilib qo‘shing.\nKeyin quyidagilardan birini yuboring:\n• Kanal ID: <code>-1001234567890</code>\n• Username: <code>@playxkino</code>\n• Havola: <code>https://t.me/playxkino</code>',
      { ...cancelKeyboard('adm:channels') }
    );
  });

  bot.action('adm:channel:add_req', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageChannels');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'add_channel', step: 'input', data: { requestJoin: true } });
    await safeEditOrReply(
      ctx,
      '🔐 <b>Request-to-join kanal qo‘shish</b>\n\nKanal ID sini yuboring (masalan: <code>-1001234567890</code>). Botga invite link yaratish huquqi berilgan bo‘lishi kerak.',
      { ...cancelKeyboard('adm:channels') }
    );
  });

  bot.action('adm:channel:list', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageChannels');
    if (!perms) return;
    await ctx.answerCbQuery();
    const channels = await channelService.listAllChannels();
    if (channels.length === 0) {
      await safeEditOrReply(ctx, 'Hozircha kanal qo‘shilmagan.', { ...adminChannelsKeyboard() });
      return;
    }
    const rows = channels.map((ch) => [
      Markup.button.callback(
        `${ch.isActive && ch.isMandatory ? '✅' : '⏸'} ${ch.title} (${ch.channelType})`,
        `adm:channel:manage:${ch.id}`
      ),
    ]);
    rows.push([Markup.button.callback('⬅️ Kanallar', 'adm:channels')]);
    await safeEditOrReply(ctx, `📢 <b>Ulangan kanallar (${channels.length} ta)</b>:`, {
      ...Markup.inlineKeyboard(rows),
    });
  });

  bot.action(/^adm:channel:manage:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageChannels');
    if (!perms) return;
    await ctx.answerCbQuery();
    const ch = await prisma.channel.findUnique({ where: { id: ctx.match[1] ?? '' } });
    if (!ch) return;
    const text = [
      `📢 <b>${escapeHtml(ch.title)}</b>`,
      `🆔 <code>${ch.channelId}</code>`,
      `🔗 ${escapeHtml(ch.publicLink ?? ch.inviteLink ?? '—')}`,
      `📌 Tur: <b>${ch.channelType}</b>`,
      `🔒 Majburiy: <b>${ch.isMandatory ? 'Ha' : "Yo'q"}</b> | Faol: <b>${ch.isActive ? 'Ha' : "Yo'q"}</b>`,
      ch.lastError ? `⚠️ Oxirgi xato: ${escapeHtml(ch.lastError)}` : '',
    ].join('\n');

    await safeEditOrReply(ctx, text, {
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback('🔒 Majburiy ON/OFF', `adm:channel:tog_m:${ch.id}`),
          Markup.button.callback('⚡ Faol ON/OFF', `adm:channel:tog_a:${ch.id}`),
        ],
        [Markup.button.callback('🗑 O‘chirish', `adm:channel:del:${ch.id}`)],
        [Markup.button.callback('⬅️ Ro‘yxat', 'adm:channel:list')],
      ]),
    });
  });

  bot.action(/^adm:channel:tog_m:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageChannels');
    if (!perms) return;
    await channelService.toggleMandatory(ctx.match[1] ?? '');
    await ctx.answerCbQuery('Yangilandi');
    await safeEditOrReply(ctx, '✅ Kanal majburiy holati yangilandi.', { ...adminChannelsKeyboard() });
  });

  bot.action(/^adm:channel:tog_a:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageChannels');
    if (!perms) return;
    await channelService.toggleActive(ctx.match[1] ?? '');
    await ctx.answerCbQuery('Yangilandi');
    await safeEditOrReply(ctx, '✅ Kanal faollik holati yangilandi.', { ...adminChannelsKeyboard() });
  });

  bot.action(/^adm:channel:del:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageChannels');
    if (!perms) return;
    await channelService.deleteChannel(ctx.match[1] ?? '');
    await logAdminActivity(perms, 'channel_delete', 'channel', ctx.match[1]);
    await ctx.answerCbQuery('O‘chirildi');
    await safeEditOrReply(ctx, '🗑 Kanal o‘chirildi.', { ...adminChannelsKeyboard() });
  });

  // ── USERS ──
  bot.action('adm:users', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageUsers');
    if (!perms) return;
    await ctx.answerCbQuery();
    await safeEditOrReply(ctx, '👥 <b>Foydalanuvchilar boshqaruvi</b>', {
      ...adminUsersKeyboard(),
    });
  });

  bot.action('adm:user:search', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageUsers');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'user_search', step: 'query', data: {} });
    await safeEditOrReply(ctx, '🔎 Telegram ID, username yoki ismni yuboring:', {
      ...cancelKeyboard('adm:users'),
    });
  });

  bot.action('adm:user:ban', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageUsers');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'user_ban', step: 'input', data: {} });
    await safeEditOrReply(
      ctx,
      '⛔ Bloklash uchun Telegram ID va sababni yuboring:\n<code>123456789 Qoida buzilishi</code>',
      { ...cancelKeyboard('adm:users') }
    );
  });

  bot.action('adm:user:unban', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageUsers');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'user_unban', step: 'input', data: {} });
    await safeEditOrReply(ctx, '✅ Bandan chiqarish uchun Telegram ID ni yuboring:', {
      ...cancelKeyboard('adm:users'),
    });
  });

  // ── ADVERTISING ──
  bot.action('adm:ads', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canBroadcast');
    if (!perms) return;
    await ctx.answerCbQuery();
    await safeEditOrReply(ctx, '📣 <b>Reklama va xabar tarqatish</b>', {
      ...adminAdsKeyboard(),
    });
  });

  bot.action('adm:ad:new', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canBroadcast');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'ad_create', step: 'title', data: {} });
    await safeEditOrReply(ctx, '📣 1/4: Reklama kampaniyasi nomini yuboring:', {
      ...cancelKeyboard('adm:ads'),
    });
  });

  bot.action('adm:ad:list', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canBroadcast');
    if (!perms) return;
    await ctx.answerCbQuery();
    const ads = await broadcastService.listCampaigns(8);
    if (ads.length === 0) {
      await safeEditOrReply(ctx, 'Hozircha reklama kampaniyalari yo‘q.', { ...adminAdsKeyboard() });
      return;
    }
    const rows = ads.map((ad) => [
      Markup.button.callback(
        `${ad.status} | ${ad.title.slice(0, 20)} (${ad.sentCount}/${ad.totalTargets})`,
        `adm:ad:info:${ad.id}`
      ),
    ]);
    rows.push([Markup.button.callback('⬅️ Reklama', 'adm:ads')]);
    await safeEditOrReply(ctx, '📋 <b>Reklama kampaniyalari:</b>', {
      ...Markup.inlineKeyboard(rows),
    });
  });

  bot.action(/^adm:ad:info:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canBroadcast');
    if (!perms) return;
    await ctx.answerCbQuery();
    const ad = await broadcastService.getCampaign(ctx.match[1] ?? '');
    if (!ad) return;
    const text = [
      `📣 <b>${escapeHtml(ad.title)}</b>`,
      `📌 Holat: <b>${ad.status}</b>`,
      `🎯 Auditoriya: <b>${ad.targetType}</b>`,
      `✅ Yuborildi: <b>${ad.sentCount}</b> | ❌ Xato: <b>${ad.failedCount}</b> | 👥 Jami: <b>${ad.totalTargets}</b>`,
      ad.scheduledAt ? `⏰ Rejalashtirilgan: ${ad.scheduledAt.toISOString()}` : '',
    ].join('\n');

    const btns: ReturnType<typeof Markup.button.callback>[][] = [];
    if (ad.status === 'DRAFT' || ad.status === 'SCHEDULED') {
      btns.push([Markup.button.callback('🚀 Hozir yuborish', `adm:ad:send:${ad.id}`)]);
    }
    if (ad.status === 'RUNNING' || ad.status === 'SCHEDULED') {
      btns.push([Markup.button.callback('🛑 To‘xtatish', `adm:ad:stop:${ad.id}`)]);
    }
    btns.push([Markup.button.callback('⬅️ Ro‘yxat', 'adm:ad:list')]);
    await safeEditOrReply(ctx, text, { ...Markup.inlineKeyboard(btns) });
  });

  bot.action(/^adm:ad:send:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canBroadcast');
    if (!perms) return;
    const id = ctx.match[1] ?? '';
    await ctx.answerCbQuery('Yuborish boshlandi!');
    await logAdminActivity(perms, 'ad_start', 'advertisement', id);
    await safeEditOrReply(ctx, '🚀 Reklama tarqatish fonda boshlandi. Holatni ro‘yxatdan kuzatishingiz mumkin.', {
      ...adminAdsKeyboard(),
    });
    void broadcastService.runCampaign(ctx.telegram, id).catch(() => undefined);
  });

  bot.action(/^adm:ad:stop:([A-Za-z0-9_-]+)$/, async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canBroadcast');
    if (!perms) return;
    await broadcastService.requestStop(ctx.match[1] ?? '');
    await logAdminActivity(perms, 'ad_stop', 'advertisement', ctx.match[1]);
    await ctx.answerCbQuery('To‘xtatish so‘rovi yuborildi');
    await safeEditOrReply(ctx, '🛑 Kampaniya to‘xtatildi.', { ...adminAdsKeyboard() });
  });

  // ── PREMIUM ──
  bot.action('adm:premium', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManagePremium');
    if (!perms) return;
    await ctx.answerCbQuery();
    await safeEditOrReply(ctx, '⭐ <b>Premium boshqaruvi</b>', {
      ...adminPremiumKeyboard(),
    });
  });

  bot.action('adm:prem:grant', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManagePremium');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'prem_grant', step: 'input', data: {} });
    await safeEditOrReply(
      ctx,
      '💎 Premium faollashtirish uchun quyidagi formatda yuboring:\n<code>TELEGRAM_ID KUNLAR</code>\nMasalan: <code>123456789 30</code>',
      { ...cancelKeyboard('adm:premium') }
    );
  });

  bot.action('adm:prem:revoke', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManagePremium');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'prem_revoke', step: 'input', data: {} });
    await safeEditOrReply(ctx, '❌ Premium olib tashlash uchun Telegram ID ni yuboring:', {
      ...cancelKeyboard('adm:premium'),
    });
  });

  bot.action('adm:prem:list', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManagePremium');
    if (!perms) return;
    await ctx.answerCbQuery();
    const list = await userService.listPremiumUsers(25);
    if (list.length === 0) {
      await safeEditOrReply(ctx, 'Faol premium foydalanuvchilar yo‘q.', {
        ...adminPremiumKeyboard(),
      });
      return;
    }
    const lines = list.map(
      (u, i) =>
        `${i + 1}. <code>${u.telegramId}</code> ${escapeHtml(u.username ? `@${u.username}` : u.firstName ?? '')} — ${u.premiumExpiresAt?.toISOString().slice(0, 10) ?? '∞'} gacha`
    );
    await safeEditOrReply(ctx, `💎 <b>Premium foydalanuvchilar (${list.length})</b>\n\n${lines.join('\n')}`, {
      ...adminPremiumKeyboard(),
    });
  });

  // ── ADMINS ──
  bot.action('adm:admins', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageAdmins');
    if (!perms) return;
    await ctx.answerCbQuery();
    await safeEditOrReply(ctx, '🛡️ <b>Adminlar boshqaruvi</b>', {
      ...adminAdminsKeyboard(),
    });
  });

  bot.action('adm:admin:add', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageAdmins');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'admin_add', step: 'input', data: {} });
    await safeEditOrReply(
      ctx,
      '➕ Admin qo‘shish formati:\n<code>TELEGRAM_ID ROLE</code>\n\nRollar: <code>OWNER</code>, <code>ADMIN</code>, <code>MODERATOR</code>\nMasalan: <code>123456789 ADMIN</code>',
      { ...cancelKeyboard('adm:admins') }
    );
  });

  bot.action('adm:admin:list', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageAdmins');
    if (!perms) return;
    await ctx.answerCbQuery();
    const admins = await prisma.admin.findMany({ orderBy: { createdAt: 'asc' } });
    const envLines = adminIds.map((id) => `👑 <code>${id}</code> — OWNER (.env)`);
    const dbLines = admins.map(
      (a) =>
        `${a.isActive ? '✅' : '🚫'} <code>${a.telegramId}</code> — ${a.role} ${escapeHtml(a.username ? `@${a.username}` : '')}`
    );
    await safeEditOrReply(
      ctx,
      `🛡️ <b>Adminlar ro‘yxati</b>\n\n${[...envLines, ...dbLines].join('\n') || 'Bo‘sh'}`,
      { ...adminAdminsKeyboard() }
    );
  });

  // ── SETTINGS ──
  bot.action('adm:settings', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageSettings');
    if (!perms) return;
    await ctx.answerCbQuery();
    const reward = await referralService.getRewardAmount();
    await safeEditOrReply(
      ctx,
      `⚙️ <b>Bot sozlamalari</b>\n\n🎁 Referral mukofoti: <b>${reward} ball</b>`,
      { ...adminSettingsKeyboard() }
    );
  });

  bot.action('adm:set:reward', async (ctx) => {
    const perms = await requireAdmin(ctx, adminIds, 'canManageSettings');
    if (!perms) return;
    await ctx.answerCbQuery();
    const key = getSessionKey(ctx);
    if (!key) return;
    adminSessions.set(key, { flow: 'set_reward', step: 'value', data: {} });
    await safeEditOrReply(ctx, '🎁 Yangi referral mukofot miqdorini kiriting (son):', {
      ...cancelKeyboard('adm:settings'),
    });
  });
}

export async function handleAdminWizardInput(
  ctx: BotContext,
  adminIds: bigint[]
): Promise<boolean> {
  const key = getSessionKey(ctx);
  if (!key) return false;
  const session = adminSessions.get(key);
  if (!session) return false;

  const perms = await requireAdmin(ctx, adminIds);
  if (!perms) {
    adminSessions.delete(key);
    return true;
  }

  const msg = ctx.message;
  const text = msg && 'text' in msg ? msg.text.trim() : '';
  const photo = msg && 'photo' in msg ? msg.photo : undefined;
  const video = msg && 'video' in msg ? msg.video : undefined;

  if (text.toLowerCase() === '/cancel') {
    adminSessions.delete(key);
    await ctx.reply('❌ Bekor qilindi.');
    return true;
  }

  // ── ADD MOVIE / SERIES WIZARD ──
  if (session.flow === 'add_movie') {
    switch (session.step) {
      case 'code': {
        session.data.code = text.toLowerCase() === 'auto' ? undefined : text.toUpperCase();
        session.step = 'title';
        await ctx.reply('2/10: Kino/serial nomini yuboring:');
        return true;
      }
      case 'title': {
        session.data.title = text;
        session.step = 'description';
        await ctx.reply('3/10: Tavsifini yuboring:');
        return true;
      }
      case 'description': {
        session.data.description = text;
        session.step = 'year';
        await ctx.reply('4/10: Chiqqan yilini yuboring (masalan: <code>2024</code>):', {
          parse_mode: 'HTML',
        });
        return true;
      }
      case 'year': {
        const year = Number.parseInt(text, 10);
        if (!Number.isInteger(year) || year < 1900 || year > 2100) {
          await ctx.reply('Iltimos, to‘g‘ri yil kiriting (1900–2100):');
          return true;
        }
        session.data.year = year;
        session.step = 'country_genre';
        await ctx.reply('5/10: Davlat va janrlarni yuboring:\n<code>AQSH | Jangari, Fantastika</code>', {
          parse_mode: 'HTML',
        });
        return true;
      }
      case 'country_genre': {
        const [country, genres] = text.split('|').map((s) => s.trim());
        session.data.country = country || "Noma'lum";
        session.data.genres = genres || '';
        session.step = 'lang_quality';
        await ctx.reply('6/10: Til va sifatni yuboring:\n<code>O‘zbek | Full HD</code>', {
          parse_mode: 'HTML',
        });
        return true;
      }
      case 'lang_quality': {
        const [movieLanguage, quality] = text.split('|').map((s) => s.trim());
        session.data.movieLanguage = movieLanguage || "O'zbek";
        session.data.quality = quality || 'HD';
        session.step = 'poster';
        await ctx.reply('7/10: Poster rasmini yuboring (o‘tkazib yuborish uchun <code>skip</code>):', {
          parse_mode: 'HTML',
        });
        return true;
      }
      case 'poster': {
        if (photo && photo.length > 0) {
          session.data.posterFileId = photo[photo.length - 1]?.file_id;
        }
        session.step = 'delivery_mode';
        await ctx.reply(
          '8/10: Yetkazish rejimini tanlang:\n<code>A</code> — Bot orqali to‘g‘ridan-to‘g‘ri video\n<code>B</code> — Kanal postiga havola',
          { parse_mode: 'HTML' }
        );
        return true;
      }
      case 'delivery_mode': {
        const isModeB = text.toUpperCase() === 'B';
        session.data.deliveryMode = isModeB ? DeliveryMode.CHANNEL_POST : DeliveryMode.DIRECT;
        session.step = isModeB ? 'channel_url' : 'video';
        await ctx.reply(
          isModeB
            ? '9/10: Kanal postining https://t.me/... havolasini yuboring:'
            : '9/10: Telegram video faylini yuboring (yoki keyin qo‘shish uchun <code>skip</code>):',
          { parse_mode: 'HTML' }
        );
        return true;
      }
      case 'channel_url': {
        const check = safeUrlSchema.safeParse(text);
        if (!check.success) {
          await ctx.reply('To‘g‘ri URL kiriting (https://t.me/...):');
          return true;
        }
        session.data.channelPostUrl = check.data;
        session.step = 'premium';
        await ctx.reply('10/10: Faqat Premium foydalanuvchilar uchunmi? (<code>yes</code> / <code>no</code>):', {
          parse_mode: 'HTML',
        });
        return true;
      }
      case 'video': {
        if (video?.file_id) {
          session.data.videoFileId = video.file_id;
        }
        session.step = 'premium';
        await ctx.reply('10/10: Faqat Premium foydalanuvchilar uchunmi? (<code>yes</code> / <code>no</code>):', {
          parse_mode: 'HTML',
        });
        return true;
      }
      case 'premium': {
        const isPremiumOnly = text.toLowerCase() === 'yes' || text.toLowerCase() === 'ha';
        const genres = String(session.data.genres ?? '')
          .split(',')
          .map((g) => g.trim())
          .filter(Boolean);

        const movie = await movieService.createMovie({
          code: session.data.code as string | undefined,
          title: String(session.data.title),
          description: String(session.data.description),
          releaseYear: Number(session.data.year),
          country: String(session.data.country ?? "Noma'lum"),
          movieLanguage: String(session.data.movieLanguage ?? "O'zbek"),
          movieType: (session.data.movieType as MovieType) ?? MovieType.MOVIE,
          deliveryMode: (session.data.deliveryMode as DeliveryMode) ?? DeliveryMode.DIRECT,
          posterFileId: session.data.posterFileId as string | undefined,
          videoFileId: session.data.videoFileId as string | undefined,
          channelPostUrl: session.data.channelPostUrl as string | undefined,
          quality: String(session.data.quality ?? 'HD'),
          isPremiumOnly,
          createdById: perms.telegramId,
          genreNames: genres,
        });

        await logAdminActivity(perms, 'movie_create', 'movie', movie.id, { code: movie.code });
        adminSessions.delete(key);
        await ctx.reply(
          `✅ <b>Muvaffaqiyatli qo‘shildi!</b>\n\n🎬 ${escapeHtml(movie.title)}\n🆔 Kod: <code>${escapeHtml(movie.code)}</code>\n📤 Rejim: ${movie.deliveryMode}`,
          { parse_mode: 'HTML', ...adminMoviesKeyboard() }
        );
        return true;
      }
    }
  }

  // ── ADD PART ──
  if (session.flow === 'add_part') {
    if (session.step === 'code') {
      const movie = await movieService.getByCode(text);
      if (!movie) {
        await ctx.reply('Kino topilmadi. Kodni qayta kiriting:');
        return true;
      }
      session.data.movieId = movie.id;
      session.step = 'meta';
      await ctx.reply('Qism raqami va nomini yuboring:\n<code>2 | Ikkinchi qism</code>', {
        parse_mode: 'HTML',
      });
      return true;
    }
    if (session.step === 'meta') {
      const [numRaw, title] = text.split('|').map((s) => s.trim());
      const partNumber = Number.parseInt(numRaw ?? '', 10);
      if (!Number.isInteger(partNumber) || partNumber < 1) {
        await ctx.reply('To‘g‘ri raqam kiriting (masalan: <code>2 | Ikkinchi qism</code>):', {
          parse_mode: 'HTML',
        });
        return true;
      }
      session.data.partNumber = partNumber;
      session.data.partTitle = title || `${partNumber}-qism`;
      session.step = 'video';
      await ctx.reply('Endi ushbu qismning video faylini yuboring (yoki kanal post havolasini):');
      return true;
    }
    if (session.step === 'video') {
      const isUrl = safeUrlSchema.safeParse(text).success;
      await movieService.addPart({
        movieId: String(session.data.movieId),
        partNumber: Number(session.data.partNumber),
        title: String(session.data.partTitle),
        videoFileId: video?.file_id,
        deliveryMode: isUrl ? DeliveryMode.CHANNEL_POST : DeliveryMode.DIRECT,
        channelPostUrl: isUrl ? text : undefined,
      });
      adminSessions.delete(key);
      await ctx.reply('✅ Kino qismi saqlandi!', { ...adminMoviesKeyboard() });
      return true;
    }
  }

  // ── ADD EPISODE ──
  if (session.flow === 'add_episode') {
    if (session.step === 'code') {
      const movie = await movieService.getByCode(text);
      if (!movie) {
        await ctx.reply('Serial topilmadi. Kodni qayta kiriting:');
        return true;
      }
      session.data.movieId = movie.id;
      session.step = 'meta';
      await ctx.reply('Format:\n<code>FASL | QISM | NOMI</code>\nMasalan: <code>1 | 1 | Kirish</code>', {
        parse_mode: 'HTML',
      });
      return true;
    }
    if (session.step === 'meta') {
      const [sRaw, eRaw, title] = text.split('|').map((s) => s.trim());
      const seasonNumber = Number.parseInt(sRaw ?? '', 10);
      const episodeNumber = Number.parseInt(eRaw ?? '', 10);
      if (!Number.isInteger(seasonNumber) || !Number.isInteger(episodeNumber)) {
        await ctx.reply('Noto‘g‘ri format. Masalan: <code>1 | 1 | Kirish</code>', {
          parse_mode: 'HTML',
        });
        return true;
      }
      session.data.seasonNumber = seasonNumber;
      session.data.episodeNumber = episodeNumber;
      session.data.episodeTitle = title || `${episodeNumber}-qism`;
      session.step = 'video';
      await ctx.reply('Video faylni yoki kanal post havolasini yuboring:');
      return true;
    }
    if (session.step === 'video') {
      const isUrl = safeUrlSchema.safeParse(text).success;
      await movieService.addSeasonAndEpisode({
        movieId: String(session.data.movieId),
        seasonNumber: Number(session.data.seasonNumber),
        episodeNumber: Number(session.data.episodeNumber),
        episodeTitle: String(session.data.episodeTitle),
        videoFileId: video?.file_id,
        deliveryMode: isUrl ? DeliveryMode.CHANNEL_POST : DeliveryMode.DIRECT,
        channelPostUrl: isUrl ? text : undefined,
      });
      adminSessions.delete(key);
      await ctx.reply('✅ Serial qismi qo‘shildi!', { ...adminSeriesKeyboard() });
      return true;
    }
  }

  // ── ADD GENRE ──
  if (session.flow === 'add_genre') {
    const [uz, ru] = text.split('|').map((s) => s.trim());
    if (!uz) {
      await ctx.reply('Format: <code>Fantastika | Фантастика</code>', { parse_mode: 'HTML' });
      return true;
    }
    await movieService.upsertGenre(uz, ru || uz);
    adminSessions.delete(key);
    await ctx.reply(`✅ Janr qo‘shildi: <b>${escapeHtml(uz)}</b>`, {
      parse_mode: 'HTML',
      ...adminMoviesKeyboard(),
    });
    return true;
  }

  // ── ADD CHANNEL ──
  if (session.flow === 'add_channel') {
    const result = await channelService.validateAndAddChannel(
      ctx.telegram,
      text,
      perms.telegramId,
      { requestJoin: Boolean(session.data.requestJoin) }
    );
    adminSessions.delete(key);
    if (!result.valid || !result.channel) {
      await ctx.reply(`❌ ${escapeHtml(result.error ?? 'Xatolik')}`, {
        parse_mode: 'HTML',
        ...adminChannelsKeyboard(),
      });
      return true;
    }
    await logAdminActivity(perms, 'channel_add', 'channel', result.channel.id);
    await ctx.reply(
      `✅ Kanal muvaffaqiyatli ulandi!\n\n📢 <b>${escapeHtml(result.channel.title)}</b>\n🆔 <code>${result.channel.channelId}</code>\n📌 Tur: <b>${result.channel.channelType}</b>`,
      { parse_mode: 'HTML', ...adminChannelsKeyboard() }
    );
    return true;
  }

  // ── USER SEARCH / BAN / UNBAN ──
  if (session.flow === 'user_search') {
    const users = await userService.searchUsers(text, 10);
    adminSessions.delete(key);
    if (users.length === 0) {
      await ctx.reply('Foydalanuvchi topilmadi.', { ...adminUsersKeyboard() });
      return true;
    }
    const lines = users.map(
      (u) =>
        `${u.isBanned ? '⛔' : '✅'} <code>${u.telegramId}</code> ${escapeHtml(u.username ? `@${u.username}` : u.firstName ?? '')} ${u.isPremium ? '💎' : ''}`
    );
    await ctx.reply(`👥 <b>Natijalar:</b>\n\n${lines.join('\n')}`, {
      parse_mode: 'HTML',
      ...adminUsersKeyboard(),
    });
    return true;
  }

  if (session.flow === 'user_ban') {
    const [idRaw, ...reasonParts] = text.split(/\s+/);
    const targetId = safeBigInt(idRaw);
    if (!targetId) {
      await ctx.reply('To‘g‘ri numeric Telegram ID kiriting.');
      return true;
    }
    await userService.banUser(targetId, reasonParts.join(' ') || 'Admin qarori');
    await logAdminActivity(perms, 'user_ban', 'user', targetId.toString());
    adminSessions.delete(key);
    await ctx.reply(`⛔ Foydalanuvchi <code>${targetId}</code> bloklandi.`, {
      parse_mode: 'HTML',
      ...adminUsersKeyboard(),
    });
    return true;
  }

  if (session.flow === 'user_unban') {
    const targetId = safeBigInt(text);
    if (!targetId) {
      await ctx.reply('To‘g‘ri numeric Telegram ID kiriting.');
      return true;
    }
    await userService.unbanUser(targetId);
    await logAdminActivity(perms, 'user_unban', 'user', targetId.toString());
    adminSessions.delete(key);
    await ctx.reply(`✅ Foydalanuvchi <code>${targetId}</code> bandan chiqarildi.`, {
      parse_mode: 'HTML',
      ...adminUsersKeyboard(),
    });
    return true;
  }

  // ── ADVERTISEMENT WIZARD ──
  if (session.flow === 'ad_create') {
    if (session.step === 'title') {
      session.data.title = text;
      session.step = 'target';
      await ctx.reply(
        '📣 2/4: Auditoriyani tanlang:\n<code>ALL</code> | <code>LANGUAGE_UZ</code> | <code>LANGUAGE_RU</code> | <code>PREMIUM</code> | <code>FREE</code>',
        { parse_mode: 'HTML' }
      );
      return true;
    }
    if (session.step === 'target') {
      const upper = text.toUpperCase();
      session.data.targetType =
        upper in AdTargetType ? (upper as AdTargetType) : AdTargetType.ALL;
      session.step = 'content';
      await ctx.reply('📣 3/4: Reklama xabarini yuboring (matn, rasm+caption yoki video+caption):');
      return true;
    }
    if (session.step === 'content') {
      const caption = msg && 'caption' in msg ? msg.caption ?? '' : '';
      session.data.messageText = text || caption || '—';
      if (photo && photo.length > 0) {
        session.data.mediaFileId = photo[photo.length - 1]?.file_id;
        session.data.mediaType = 'photo';
      } else if (video?.file_id) {
        session.data.mediaFileId = video.file_id;
        session.data.mediaType = 'video';
      }
      session.step = 'button';
      await ctx.reply(
        '📣 4/4: Tugma qo‘shish (ixtiyoriy):\n<code>Tugma matni | https://t.me/playxkino</code>\nYoki <code>skip</code> deb yozing:',
        { parse_mode: 'HTML' }
      );
      return true;
    }
    if (session.step === 'button') {
      let buttonText: string | undefined;
      let buttonUrl: string | undefined;
      if (text.toLowerCase() !== 'skip' && text.includes('|')) {
        const [bt, bu] = text.split('|').map((s) => s.trim());
        const checked = safeUrlSchema.safeParse(bu);
        if (bt && checked.success) {
          buttonText = bt;
          buttonUrl = checked.data;
        }
      }

      const ad = await broadcastService.createCampaign({
        title: String(session.data.title),
        messageText: String(session.data.messageText),
        mediaFileId: session.data.mediaFileId as string | undefined,
        mediaType: session.data.mediaType as 'photo' | 'video' | undefined,
        buttonText,
        buttonUrl,
        targetType: (session.data.targetType as AdTargetType) ?? AdTargetType.ALL,
        createdByTelegramId: perms.telegramId,
      });

      adminSessions.delete(key);
      await ctx.reply('👁 <b>Preview:</b>', { parse_mode: 'HTML' });
      await broadcastService.sendSingleMessage(ctx.telegram, ctx.chat!.id, ad);
      await ctx.reply(
        `✅ Kampaniya yaratildi! Maqsadli foydalanuvchilar: <b>${ad.totalTargets}</b>`,
        {
          parse_mode: 'HTML',
          ...Markup.inlineKeyboard([
            [Markup.button.callback('🚀 Hozir yuborish', `adm:ad:send:${ad.id}`)],
            [Markup.button.callback('⬅️ Reklama', 'adm:ads')],
          ]),
        }
      );
      return true;
    }
  }

  // ── PREMIUM GRANT / REVOKE ──
  if (session.flow === 'prem_grant') {
    const [idRaw, daysRaw] = text.split(/\s+/);
    const targetId = safeBigInt(idRaw);
    const days = Number.parseInt(daysRaw ?? '', 10);
    if (!targetId || !Number.isInteger(days) || days < 1) {
      await ctx.reply('Format: <code>TELEGRAM_ID KUNLAR</code>', { parse_mode: 'HTML' });
      return true;
    }
    const updated = await userService.grantPremium(targetId, days, perms.telegramId);
    await logAdminActivity(perms, 'premium_grant', 'user', targetId.toString(), { days });
    adminSessions.delete(key);
    await ctx.reply(
      `💎 Premium faollashtirildi! Muddati: <b>${updated.premiumExpiresAt?.toISOString().slice(0, 10)}</b>`,
      { parse_mode: 'HTML', ...adminPremiumKeyboard() }
    );
    return true;
  }

  if (session.flow === 'prem_revoke') {
    const targetId = safeBigInt(text);
    if (!targetId) {
      await ctx.reply('To‘g‘ri numeric Telegram ID kiriting.');
      return true;
    }
    await userService.revokePremium(targetId);
    await logAdminActivity(perms, 'premium_revoke', 'user', targetId.toString());
    adminSessions.delete(key);
    await ctx.reply(`❌ Foydalanuvchi <code>${targetId}</code> premium statusi bekor qilindi.`, {
      parse_mode: 'HTML',
      ...adminPremiumKeyboard(),
    });
    return true;
  }

  // ── ADMIN ADD ──
  if (session.flow === 'admin_add') {
    const [idRaw, roleRaw] = text.split(/\s+/);
    const targetId = safeBigInt(idRaw);
    const role = (roleRaw?.toUpperCase() ?? '') as AdminRole;
    if (!targetId || !(role in AdminRole)) {
      await ctx.reply('Format: <code>TELEGRAM_ID OWNER|ADMIN|MODERATOR</code>', {
        parse_mode: 'HTML',
      });
      return true;
    }
    await prisma.admin.upsert({
      where: { telegramId: targetId },
      update: { role, ...roleDefaults(role), isActive: true },
      create: {
        telegramId: targetId,
        role,
        ...roleDefaults(role),
        isActive: true,
        addedByTelegramId: perms.telegramId,
      },
    });
    await logAdminActivity(perms, 'admin_add', 'admin', targetId.toString(), { role });
    adminSessions.delete(key);
    await ctx.reply(`✅ Admin qo‘shildi: <code>${targetId}</code> (${role})`, {
      parse_mode: 'HTML',
      ...adminAdminsKeyboard(),
    });
    return true;
  }

  // ── SETTINGS ──
  if (session.flow === 'set_reward') {
    const val = Number.parseInt(text, 10);
    if (!Number.isInteger(val) || val < 0) {
      await ctx.reply('Musbat butun son kiriting.');
      return true;
    }
    await referralService.setRewardAmount(val, perms.telegramId);
    await logAdminActivity(perms, 'setting_update', 'setting', 'REFERRAL_REWARD', { val });
    adminSessions.delete(key);
    await ctx.reply(`✅ Referral mukofoti yangilandi: <b>${val} ball</b>`, {
      parse_mode: 'HTML',
      ...adminSettingsKeyboard(),
    });
    return true;
  }

  return false;
}
