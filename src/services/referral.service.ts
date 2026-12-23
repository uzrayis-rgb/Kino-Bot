import { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../database/prisma.js';
import { logger } from '../utils/logger.js';

export interface ReferralApplyResult {
  applied: boolean;
  reason?: 'invalid_code' | 'self_referral' | 'already_referred' | 'rewarded';
  referrerTelegramId?: bigint;
  rewardAmount?: number;
}

export class ReferralService {
  constructor(
    private readonly db: PrismaClient = defaultPrisma,
    private readonly defaultReward = 10
  ) {}

  buildReferralLink(botUsername: string, referralCode: string): string {
    const cleanUsername = botUsername.replace(/^@/, '');
    return `https://t.me/${cleanUsername}?start=ref_${encodeURIComponent(referralCode)}`;
  }

  async getRewardAmount(): Promise<number> {
    const setting = await this.db.botSetting.findUnique({
      where: { key: 'REFERRAL_REWARD' },
    });
    if (!setting) return this.defaultReward;
    const parsed = Number.parseInt(setting.value, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : this.defaultReward;
  }

  async setRewardAmount(amount: number, updatedByTelegramId: bigint): Promise<number> {
    if (!Number.isInteger(amount) || amount < 0 || amount > 100000) {
      throw new Error('Referral reward must be an integer between 0 and 100000');
    }
    await this.db.botSetting.upsert({
      where: { key: 'REFERRAL_REWARD' },
      update: { value: String(amount), updatedByTelegramId },
      create: {
        key: 'REFERRAL_REWARD',
        value: String(amount),
        description: 'Points rewarded per successful referral',
        updatedByTelegramId,
      },
    });
    return amount;
  }

  async applyReferral(
    referredUserId: string,
    referralCode: string
  ): Promise<ReferralApplyResult> {
    const cleanCode = referralCode.trim();
    if (!cleanCode) return { applied: false, reason: 'invalid_code' };

    const rewardAmount = await this.getRewardAmount();

    return this.db.$transaction(async (tx) => {
      const referredUser = await tx.user.findUnique({ where: { id: referredUserId } });
      if (!referredUser) return { applied: false, reason: 'invalid_code' };

      const existingReferral = await tx.referral.findUnique({
        where: { referredUserId },
      });
      if (existingReferral || referredUser.referredById) {
        return { applied: false, reason: 'already_referred' };
      }

      const referrer = await tx.user.findUnique({
        where: { referralCode: cleanCode },
      });
      if (!referrer) {
        return { applied: false, reason: 'invalid_code' };
      }

      if (referrer.id === referredUser.id || referrer.telegramId === referredUser.telegramId) {
        return { applied: false, reason: 'self_referral' };
      }

      await tx.referral.create({
        data: {
          referrerId: referrer.id,
          referredUserId: referredUser.id,
          rewardAmount,
          isRewarded: true,
          rewardedAt: new Date(),
        },
      });

      await tx.user.update({
        where: { id: referredUser.id },
        data: { referredById: referrer.id },
      });

      if (rewardAmount > 0) {
        await tx.user.update({
          where: { id: referrer.id },
          data: { referralPoints: { increment: rewardAmount } },
        });
      }

      logger.info('referral.rewarded', {
        referrerId: referrer.id,
        referredUserId: referredUser.id,
        rewardAmount,
      });

      return {
        applied: true,
        reason: 'rewarded',
        referrerTelegramId: referrer.telegramId,
        rewardAmount,
      };
    });
  }

  async getStats(userId: string): Promise<{
    totalInvited: number;
    rewardedCount: number;
    totalEarned: number;
  }> {
    const [totalInvited, rewardedAgg] = await Promise.all([
      this.db.referral.count({ where: { referrerId: userId } }),
      this.db.referral.aggregate({
        where: { referrerId: userId, isRewarded: true },
        _count: { id: true },
        _sum: { rewardAmount: true },
      }),
    ]);

    return {
      totalInvited,
      rewardedCount: rewardedAgg._count.id,
      totalEarned: rewardedAgg._sum.rewardAmount ?? 0,
    };
  }
}

export const referralService = new ReferralService();
