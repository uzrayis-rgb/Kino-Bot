import { Language } from '@prisma/client';
import { Telegraf } from 'telegraf';
import { BotContext, translate } from '../middleware/language.middleware.js';
import { userService } from '../services/user.service.js';
import { languageKeyboard, mainMenuKeyboard } from '../keyboards/user.keyboard.js';
import { resolveAdminPermissions } from '../middleware/admin.middleware.js';
import { safeEditOrReply } from './user.js';

export function registerLanguageHandlers(
  bot: Telegraf<BotContext>,
  adminIds: bigint[]
): void {
  bot.action('menu:language', async (ctx) => {
    await ctx.answerCbQuery();
    await safeEditOrReply(ctx, ctx.botState.t('language.choose'), {
      ...languageKeyboard(),
    });
  });

  bot.command('lang', async (ctx) => {
    await ctx.reply(ctx.botState.t('language.choose'), {
      parse_mode: 'HTML',
      ...languageKeyboard(),
    });
  });

  bot.action(/^lang:set:(UZ|RU)$/, async (ctx) => {
    if (!ctx.from) {
      await ctx.answerCbQuery();
      return;
    }

    const selected = ctx.match[1] === 'RU' ? Language.RU : Language.UZ;
    await userService.setLanguage(BigInt(ctx.from.id), selected);
    ctx.botState.lang = selected;
    ctx.botState.t = (k, p) => translate(selected, k, p);

    const perms = await resolveAdminPermissions(BigInt(ctx.from.id), adminIds);
    await ctx.answerCbQuery(translate(selected, 'language.changed').replace(/<[^>]+>/g, ''));
    await safeEditOrReply(
      ctx,
      `${translate(selected, 'language.changed')}\n\n${translate(selected, 'welcome')}`,
      { ...mainMenuKeyboard(selected, Boolean(perms)) }
    );
  });
}
