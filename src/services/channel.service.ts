import { Channel, ChannelType, PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../database/prisma.js';
import { logger } from '../utils/logger.js';
import { parseTelegramChannelInput } from '../utils/validators.js';

export interface TelegramChatInfo {
  id: number | string;
  title?: string;
  username?: string;
  type: string;
  invite_link?: string;
  join_to_send_messages?: boolean;
  join_by_request?: boolean;
}

export interface TelegramChatMemberInfo {
  status: string;
  can_invite_users?: boolean;
  is_member?: boolean;
}

export interface ChannelTelegramApi {
  getMe(): Promise<{ id: number }>;
  getChat(chatId: string | number): Promise<TelegramChatInfo>;
  getChatMember(chatId: string | number, userId: number): Promise<TelegramChatMemberInfo>;
  createChatInviteLink?(
    chatId: string | number,
    options?: { name?: string; creates_join_request?: boolean }
  ): Promise<{ invite_link: string }>;
}

export interface ChannelValidationResult {
  valid: boolean;
  channel?: Channel;
  error?: string;
}

export class ChannelService {
  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async listMandatoryChannels(): Promise<Channel[]> {
    return this.db.channel.findMany({
      where: { isActive: true, isMandatory: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async listAllChannels(): Promise<Channel[]> {
    return this.db.channel.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async validateAndAddChannel(
    telegram: ChannelTelegramApi,
    rawInput: string,
    addedByTelegramId: bigint,
    options: { requestJoin?: boolean; customInviteLink?: string } = {}
  ): Promise<ChannelValidationResult> {
    let parsed: ReturnType<typeof parseTelegramChannelInput>;
    try {
      parsed = parseTelegramChannelInput(rawInput);
    } catch (error) {
      return {
        valid: false,
        error: error instanceof Error ? error.message : 'Invalid channel identifier',
      };
    }

    if (parsed.type === 'invite_link' && !options.customInviteLink) {
      return {
        valid: false,
        error:
          "Shaxsiy taklif havolasi orqali kanal ID sini avtomatik olib bo'lmaydi. Kanal ID (-100...) yuboring va undan keyin invite havolasini kiriting.",
      };
    }

    try {
      const me = await telegram.getMe();
      const chat = await telegram.getChat(parsed.value);

      if (chat.type !== 'channel' && chat.type !== 'supergroup' && chat.type !== 'group') {
        return {
          valid: false,
          error: 'Faqat kanal yoki guruh qo‘shish mumkin.',
        };
      }

      const member = await telegram.getChatMember(chat.id, me.id);
      const isAdmin = member.status === 'administrator' || member.status === 'creator';
      if (!isAdmin) {
        return {
          valid: false,
          error:
            "Bot ushbu kanalda administrator emas! Avval botni kanalga admin qilib qo'shing.",
        };
      }

      const canInvite =
        member.status === 'creator' || Boolean(member.can_invite_users);

      let channelType: ChannelType = ChannelType.PUBLIC;
      let publicLink: string | null = null;
      let inviteLink: string | null = options.customInviteLink ?? chat.invite_link ?? null;

      if (chat.username) {
        channelType = ChannelType.PUBLIC;
        publicLink = `https://t.me/${chat.username}`;
      } else if (options.requestJoin) {
        channelType = ChannelType.REQUEST_JOIN;
        if (!inviteLink && canInvite && telegram.createChatInviteLink) {
          const generated = await telegram.createChatInviteLink(chat.id, {
            name: 'PLAYX KINO Join',
            creates_join_request: true,
          });
          inviteLink = generated.invite_link;
        }
      } else {
        channelType = ChannelType.PRIVATE;
        if (!inviteLink && canInvite && telegram.createChatInviteLink) {
          const generated = await telegram.createChatInviteLink(chat.id, {
            name: 'PLAYX KINO Join',
          });
          inviteLink = generated.invite_link;
        }
      }

      if (!publicLink && !inviteLink) {
        return {
          valid: false,
          error:
            "Shaxsiy kanal uchun invite havola olinmadi. Botga 'Foydalanuvchilarni taklif qilish' ruxsatini bering yoki havolani qo'lda kiriting.",
        };
      }

      const channel = await this.db.channel.upsert({
        where: { channelId: String(chat.id) },
        update: {
          title: chat.title ?? String(chat.id),
          username: chat.username ?? null,
          publicLink,
          inviteLink,
          channelType,
          botIsAdmin: true,
          canInviteUsers: canInvite,
          isActive: true,
          isMandatory: true,
          lastCheckedAt: new Date(),
          lastError: null,
        },
        create: {
          channelId: String(chat.id),
          title: chat.title ?? String(chat.id),
          username: chat.username ?? null,
          publicLink,
          inviteLink,
          channelType,
          botIsAdmin: true,
          canInviteUsers: canInvite,
          isActive: true,
          isMandatory: true,
          lastCheckedAt: new Date(),
          addedByTelegramId,
        },
      });

      logger.info('channel.added', {
        channelId: channel.channelId,
        channelType: channel.channelType,
        canInvite,
      });

      return { valid: true, channel };
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Telegram API error';
      logger.warn('channel.validation_failed', { input: parsed.value, error: msg });
      return {
        valid: false,
        error: `Kanalni tekshirib bo'lmadi: ${msg}`,
      };
    }
  }

  async toggleMandatory(id: string): Promise<Channel> {
    const existing = await this.db.channel.findUniqueOrThrow({ where: { id } });
    return this.db.channel.update({
      where: { id },
      data: { isMandatory: !existing.isMandatory },
    });
  }

  async toggleActive(id: string): Promise<Channel> {
    const existing = await this.db.channel.findUniqueOrThrow({ where: { id } });
    return this.db.channel.update({
      where: { id },
      data: { isActive: !existing.isActive },
    });
  }

  async deleteChannel(id: string): Promise<void> {
    await this.db.channel.delete({ where: { id } });
  }

  async updateInviteLink(id: string, inviteLink: string): Promise<Channel> {
    return this.db.channel.update({
      where: { id },
      data: { inviteLink: inviteLink.trim() },
    });
  }

  async recordChannelError(channelId: string, errorMessage: string): Promise<void> {
    await this.db.channel.updateMany({
      where: { channelId },
      data: {
        lastError: errorMessage.slice(0, 300),
        lastCheckedAt: new Date(),
      },
    });
  }
}

export const channelService = new ChannelService();
