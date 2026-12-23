import { Language } from '@prisma/client';
import { Markup } from 'telegraf';
import { AdminPermissions, translate } from '../middleware/language.middleware.js';

export function adminMainKeyboard(perms: AdminPermissions, lang: Language) {
  const t = (k: string) => translate(lang, k);
  const rows: ReturnType<typeof Markup.button.callback>[][] = [];

  if (perms.canViewStats) {
    rows.push([
      Markup.button.callback(t('admin.stats'), 'adm:stats'),
      Markup.button.callback(t('admin.export'), 'adm:export'),
    ]);
  }
  if (perms.canManageMovies || perms.canManageSeries) {
    rows.push([
      Markup.button.callback(t('admin.movies'), 'adm:movies'),
      Markup.button.callback(t('admin.series'), 'adm:series'),
    ]);
  }
  if (perms.canManageChannels || perms.canManageUsers) {
    rows.push([
      ...(perms.canManageChannels ? [Markup.button.callback(t('admin.channels'), 'adm:channels')] : []),
      ...(perms.canManageUsers ? [Markup.button.callback(t('admin.users'), 'adm:users')] : []),
    ]);
  }
  if (perms.canBroadcast || perms.canManagePremium) {
    rows.push([
      ...(perms.canBroadcast ? [Markup.button.callback(t('admin.advertising'), 'adm:ads')] : []),
      ...(perms.canManagePremium ? [Markup.button.callback(t('admin.premium'), 'adm:premium')] : []),
    ]);
  }
  if (perms.canManageAdmins || perms.canManageSettings) {
    rows.push([
      ...(perms.canManageAdmins ? [Markup.button.callback(t('admin.admins'), 'adm:admins')] : []),
      ...(perms.canManageSettings ? [Markup.button.callback(t('admin.settings'), 'adm:settings')] : []),
    ]);
  }

  rows.push([Markup.button.callback(t('menu.home'), 'menu:home')]);
  return Markup.inlineKeyboard(rows);
}

export function adminMoviesKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('➕ Kino qo‘shish', 'adm:movie:add')],
    [Markup.button.callback('📋 Kinolar ro‘yxati', 'adm:movie:list:1')],
    [Markup.button.callback('🎞️ Qism qo‘shish', 'adm:movie:add_part')],
    [Markup.button.callback('🎭 Janr qo‘shish', 'adm:genre:add')],
    [Markup.button.callback('⬅️ Admin panel', 'adm:home')],
  ]);
}

export function adminSeriesKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('➕ Serial qo‘shish', 'adm:series:add')],
    [Markup.button.callback('📋 Seriallar ro‘yxati', 'adm:series:list:1')],
    [Markup.button.callback('📺 Fasl / qism qo‘shish', 'adm:series:add_ep')],
    [Markup.button.callback('⬅️ Admin panel', 'adm:home')],
  ]);
}

export function adminChannelsKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('➕ Kanal qo‘shish', 'adm:channel:add')],
    [Markup.button.callback('➕ Request-to-join kanal', 'adm:channel:add_req')],
    [Markup.button.callback('📋 Kanallar ro‘yxati', 'adm:channel:list')],
    [Markup.button.callback('⬅️ Admin panel', 'adm:home')],
  ]);
}

export function adminUsersKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('🔎 Foydalanuvchi qidirish', 'adm:user:search')],
    [
      Markup.button.callback('⛔ Ban qilish', 'adm:user:ban'),
      Markup.button.callback('✅ Bandan chiqarish', 'adm:user:unban'),
    ],
    [Markup.button.callback('⬅️ Admin panel', 'adm:home')],
  ]);
}

export function adminAdsKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('📣 Yangi reklama yaratish', 'adm:ad:new')],
    [Markup.button.callback('📋 Kampaniyalar ro‘yxati', 'adm:ad:list')],
    [Markup.button.callback('⬅️ Admin panel', 'adm:home')],
  ]);
}

export function adminPremiumKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('💎 Premium berish', 'adm:prem:grant')],
    [Markup.button.callback('❌ Premium bekor qilish', 'adm:prem:revoke')],
    [Markup.button.callback('📋 Premium ro‘yxati', 'adm:prem:list')],
    [Markup.button.callback('⬅️ Admin panel', 'adm:home')],
  ]);
}

export function adminAdminsKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('➕ Admin qo‘shish', 'adm:admin:add')],
    [Markup.button.callback('📋 Adminlar ro‘yxati', 'adm:admin:list')],
    [Markup.button.callback('⬅️ Admin panel', 'adm:home')],
  ]);
}

export function adminSettingsKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('🎁 Referral mukofotini o‘zgartirish', 'adm:set:reward')],
    [Markup.button.callback('⬅️ Admin panel', 'adm:home')],
  ]);
}

export function cancelKeyboard(backAction = 'adm:home') {
  return Markup.inlineKeyboard([
    [Markup.button.callback('❌ Bekor qilish', `adm:cancel:${backAction}`)],
  ]);
}
