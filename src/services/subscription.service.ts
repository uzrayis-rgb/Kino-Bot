import { Channel, PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../database/prisma.js';
import { logger } from '../utils/logger.js';
import { ChannelTelegramApi, ChannelService } from './channel.service.js';

export interface SubscriptionCheckResult {
  subscribed: boolean;
  missingChannels: Channel[];
  inaccessibleChannels: Channel[];
  checkedCount: number;
}

const VALID_MEMBER_STATUSES = new Set(['creator', 'administrator', 'member']);

export class SubscriptionService {
  private readonly channelService: ChannelService;

  constructor(private readonly db: PrismaClient = defaultPrisma) {
    this.channelService = new ChannelService(db);
  }

  async verifyUserSubscription(
    telegram: Pick<ChannelTelegramApi, 'getChatMember'>,
    userTelegramId: number | bigint
  ): Promise<SubscriptionCheckResult> {
    const channels = await this.channelService.listMandatoryChannels();
    if (channels.length === 0) {
      return {
        subscribed: true,
        missingChannels: [],
        inaccessibleChannels: [],
        checkedCount: 0,
      };
    }

    const numericUserId = Number(userTelegramId);
    const missingChannels: Channel[] = [];
    const inaccessibleChannels: Channel[] = [];

    for (const channel of channels) {
      try {
        const member = await telegram.getChatMember(channel.channelId, numericUserId);

        const isMember =
          VALID_MEMBER_STATUSES.has(member.status) ||
          (member.status === 'restricted' && member.is_member === true);

        if (!isMember) {
          missingChannels.push(channel);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const lower = message.toLowerCase();

        // Distinguish a user not found / kicked vs. bot losing access to channel
        const isBotInaccessible =
          lower.includes('chat not found') ||
          lower.includes('bot was kicked') ||
          lower.includes('member list is inaccessible') ||
          lower.includes('not enough rights') ||
          lower.includes('forbidden');

        if (isBotInaccessible) {
          logger.warn('subscription.channel_inaccessible', {
            channelId: channel.channelId,
            title: channel.title,
            error: message,
          });
          inaccessibleChannels.push(channel);
          await this.channelService.recordChannelError(channel.channelId, message);
        } else if (lower.includes('user not found') || lower.includes('participant_id_invalid')) {
          missingChannels.push(channel);
        } else {
          logger.error('subscription.check_failed', {
            channelId: channel.channelId,
            userTelegramId: userTelegramId.toString(),
            error: message,
          });
          inaccessibleChannels.push(channel);
          await this.channelService.recordChannelError(channel.channelId, message);
        }
      }
    }

    return {
      subscribed: missingChannels.length === 0,
      missingChannels,
      inaccessibleChannels,
      checkedCount: channels.length,
    };
  }

  getJoinUrl(channel: Channel): string | null {
    return channel.publicLink ?? channel.inviteLink ?? null;
  }
}

export const subscriptionService = new SubscriptionService();
