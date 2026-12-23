import {
  AdDeliveryStatus,
  AdStatus,
  AdTargetType,
  Advertisement,
  Language,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { Telegram } from 'telegraf';
import { Markup } from 'telegraf';
import { prisma as defaultPrisma } from '../database/prisma.js';
import { logger } from '../utils/logger.js';

export interface CreateCampaignInput {
  title: string;
  messageText: string;
  mediaFileId?: string;
  mediaType?: 'photo' | 'video' | 'document';
  buttonText?: string;
  buttonUrl?: string;
  targetType?: AdTargetType;
  scheduledAt?: Date;
  createdByTelegramId: bigint;
}

const DELAY_BETWEEN_MESSAGES_MS = 45;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class BroadcastService {
  private readonly runningCampaigns = new Set<string>();
  private schedulerTimer: NodeJS.Timeout | null = null;

  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  buildTargetWhere(targetType: AdTargetType): Prisma.UserWhereInput {
    const base: Prisma.UserWhereInput = { isBanned: false };
    switch (targetType) {
      case AdTargetType.LANGUAGE_UZ:
        return { ...base, language: Language.UZ };
      case AdTargetType.LANGUAGE_RU:
        return { ...base, language: Language.RU };
      case AdTargetType.PREMIUM:
        return { ...base, isPremium: true };
      case AdTargetType.FREE:
        return { ...base, isPremium: false };
      case AdTargetType.ALL:
      default:
        return base;
    }
  }

  async createCampaign(input: CreateCampaignInput): Promise<Advertisement> {
    const targetCount = await this.db.user.count({
      where: this.buildTargetWhere(input.targetType ?? AdTargetType.ALL),
    });

    return this.db.advertisement.create({
      data: {
        title: input.title.trim(),
        messageText: input.messageText,
        mediaFileId: input.mediaFileId ?? null,
        mediaType: input.mediaType ?? null,
        buttonText: input.buttonText?.trim() ?? null,
        buttonUrl: input.buttonUrl?.trim() ?? null,
        targetType: input.targetType ?? AdTargetType.ALL,
        status: input.scheduledAt ? AdStatus.SCHEDULED : AdStatus.DRAFT,
        scheduledAt: input.scheduledAt ?? null,
        totalTargets: targetCount,
        createdByTelegramId: input.createdByTelegramId,
      },
    });
  }

  async listCampaigns(limit = 10): Promise<Advertisement[]> {
    return this.db.advertisement.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async getCampaign(id: string): Promise<Advertisement | null> {
    return this.db.advertisement.findUnique({ where: { id } });
  }

  async requestStop(id: string): Promise<Advertisement> {
    return this.db.advertisement.update({
      where: { id },
      data: { stopRequested: true, status: AdStatus.STOPPED },
    });
  }

  private buildReplyMarkup(ad: Advertisement) {
    if (ad.buttonText && ad.buttonUrl) {
      return Markup.inlineKeyboard([[Markup.button.url(ad.buttonText, ad.buttonUrl)]]);
    }
    return undefined;
  }

  async sendSingleMessage(
    telegram: Pick<Telegram, 'sendMessage' | 'sendPhoto' | 'sendVideo' | 'sendDocument'>,
    chatId: string | number,
    ad: Advertisement
  ): Promise<void> {
    const extra = {
      parse_mode: 'HTML' as const,
      ...(this.buildReplyMarkup(ad) ?? {}),
    };

    if (ad.mediaFileId && ad.mediaType === 'photo') {
      await telegram.sendPhoto(chatId, ad.mediaFileId, { caption: ad.messageText, ...extra });
    } else if (ad.mediaFileId && ad.mediaType === 'video') {
      await telegram.sendVideo(chatId, ad.mediaFileId, { caption: ad.messageText, ...extra });
    } else if (ad.mediaFileId && ad.mediaType === 'document') {
      await telegram.sendDocument(chatId, ad.mediaFileId, { caption: ad.messageText, ...extra });
    } else {
      await telegram.sendMessage(chatId, ad.messageText, extra);
    }
  }

  async runCampaign(
    telegram: Telegram,
    advertisementId: string
  ): Promise<{ sent: number; failed: number; status: AdStatus }> {
    if (this.runningCampaigns.has(advertisementId)) {
      throw new Error('Campaign is already running');
    }

    const ad = await this.db.advertisement.findUnique({ where: { id: advertisementId } });
    if (!ad) throw new Error('Campaign not found');

    this.runningCampaigns.add(advertisementId);
    let sent = ad.sentCount;
    let failed = ad.failedCount;
    let finalStatus: AdStatus = AdStatus.COMPLETED;

    try {
      const users = await this.db.user.findMany({
        where: this.buildTargetWhere(ad.targetType),
        select: { id: true, telegramId: true },
        orderBy: { createdAt: 'asc' },
      });

      await this.db.advertisement.update({
        where: { id: ad.id },
        data: {
          status: AdStatus.RUNNING,
          stopRequested: false,
          totalTargets: users.length,
          startedAt: new Date(),
        },
      });

      for (const user of users) {
        const latestState = await this.db.advertisement.findUnique({
          where: { id: ad.id },
          select: { stopRequested: true },
        });
        if (latestState?.stopRequested) {
          finalStatus = AdStatus.STOPPED;
          break;
        }

        const alreadyDelivered = await this.db.advertisementDelivery.findUnique({
          where: { advertisementId_userId: { advertisementId: ad.id, userId: user.id } },
          select: { status: true },
        });
        if (alreadyDelivered?.status === AdDeliveryStatus.SENT) {
          continue;
        }

        try {
          await this.sendSingleMessage(telegram, user.telegramId.toString(), ad);
          sent += 1;
          await this.db.advertisementDelivery.upsert({
            where: { advertisementId_userId: { advertisementId: ad.id, userId: user.id } },
            update: { status: AdDeliveryStatus.SENT, sentAt: new Date(), errorMessage: null },
            create: {
              advertisementId: ad.id,
              userId: user.id,
              status: AdDeliveryStatus.SENT,
              sentAt: new Date(),
            },
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);

          // Respect Telegram 429 retry_after header when rate-limited
          const retryMatch = message.match(/retry after (\d+)/i);
          if (retryMatch?.[1]) {
            const waitSec = Number.parseInt(retryMatch[1], 10);
            logger.warn('broadcast.rate_limited', { advertisementId: ad.id, waitSec });
            await sleep((waitSec + 1) * 1000);
            try {
              await this.sendSingleMessage(telegram, user.telegramId.toString(), ad);
              sent += 1;
              await this.db.advertisementDelivery.upsert({
                where: { advertisementId_userId: { advertisementId: ad.id, userId: user.id } },
                update: { status: AdDeliveryStatus.SENT, sentAt: new Date(), errorMessage: null },
                create: {
                  advertisementId: ad.id,
                  userId: user.id,
                  status: AdDeliveryStatus.SENT,
                  sentAt: new Date(),
                },
              });
              continue;
            } catch (retryErr) {
              failed += 1;
              await this.db.advertisementDelivery.upsert({
                where: { advertisementId_userId: { advertisementId: ad.id, userId: user.id } },
                update: {
                  status: AdDeliveryStatus.FAILED,
                  errorMessage: String(retryErr).slice(0, 300),
                },
                create: {
                  advertisementId: ad.id,
                  userId: user.id,
                  status: AdDeliveryStatus.FAILED,
                  errorMessage: String(retryErr).slice(0, 300),
                },
              });
            }
          } else {
            failed += 1;
            await this.db.advertisementDelivery.upsert({
              where: { advertisementId_userId: { advertisementId: ad.id, userId: user.id } },
              update: {
                status: AdDeliveryStatus.FAILED,
                errorMessage: message.slice(0, 300),
              },
              create: {
                advertisementId: ad.id,
                userId: user.id,
                status: AdDeliveryStatus.FAILED,
                errorMessage: message.slice(0, 300),
              },
            });
          }
        }

        if ((sent + failed) % 20 === 0) {
          await this.db.advertisement.update({
            where: { id: ad.id },
            data: { sentCount: sent, failedCount: failed },
          });
        }

        await sleep(DELAY_BETWEEN_MESSAGES_MS);
      }

      await this.db.advertisement.update({
        where: { id: ad.id },
        data: {
          status: finalStatus,
          sentCount: sent,
          failedCount: failed,
          completedAt: new Date(),
        },
      });

      logger.info('broadcast.finished', {
        advertisementId: ad.id,
        status: finalStatus,
        sent,
        failed,
      });

      return { sent, failed, status: finalStatus };
    } catch (error) {
      logger.error('broadcast.failed', { advertisementId: ad.id, error });
      await this.db.advertisement.update({
        where: { id: ad.id },
        data: { status: AdStatus.FAILED, sentCount: sent, failedCount: failed },
      });
      throw error;
    } finally {
      this.runningCampaigns.delete(advertisementId);
    }
  }

  startScheduler(telegram: Telegram, intervalMs = 60_000): void {
    if (this.schedulerTimer) return;
    this.schedulerTimer = setInterval(() => {
      void this.processDueCampaigns(telegram);
    }, intervalMs);
    this.schedulerTimer.unref();
  }

  stopScheduler(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  async processDueCampaigns(telegram: Telegram): Promise<void> {
    const due = await this.db.advertisement.findMany({
      where: {
        status: AdStatus.SCHEDULED,
        scheduledAt: { lte: new Date() },
      },
      take: 3,
    });

    for (const campaign of due) {
      if (!this.runningCampaigns.has(campaign.id)) {
        void this.runCampaign(telegram, campaign.id).catch((err) => {
          logger.error('broadcast.scheduled_error', { campaignId: campaign.id, error: err });
        });
      }
    }
  }
}

export const broadcastService = new BroadcastService();
