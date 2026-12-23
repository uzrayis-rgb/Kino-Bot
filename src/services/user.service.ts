import crypto from 'crypto';
import { Language, Prisma, PrismaClient, User } from '@prisma/client';
import { prisma as defaultPrisma } from '../database/prisma.js';
import { logger } from '../utils/logger.js';

export interface TelegramProfileInput {
  telegramId: bigint;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

export class UserService {
  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  private generateReferralCode(telegramId: bigint): string {
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `PX${telegramId.toString(36).toUpperCase()}${suffix}`;
  }

  async findOrCreateUser(
    input: TelegramProfileInput,
    defaultLanguage: Language = Language.UZ
  ): Promise<{ user: User; isNew: boolean }> {
    const existing = await this.db.user.findUnique({
      where: { telegramId: input.telegramId },
    });

    if (existing) {
      const needsProfileUpdate =
        existing.username !== (input.username ?? null) ||
        existing.firstName !== (input.firstName ?? null) ||
        existing.lastName !== (input.lastName ?? null);

      const updated = await this.db.user.update({
        where: { id: existing.id },
        data: {
          ...(needsProfileUpdate
            ? {
                username: input.username ?? null,
                firstName: input.firstName ?? null,
                lastName: input.lastName ?? null,
              }
            : {}),
          lastActiveAt: new Date(),
        },
      });
      return { user: updated, isNew: false };
    }

    const referralCode = this.generateReferralCode(input.telegramId);
    const created = await this.db.user.create({
      data: {
        telegramId: input.telegramId,
        username: input.username ?? null,
        firstName: input.firstName ?? null,
        lastName: input.lastName ?? null,
        language: defaultLanguage,
        referralCode,
      },
    });
    return { user: created, isNew: true };
  }

  async getByTelegramId(telegramId: bigint): Promise<User | null> {
    return this.db.user.findUnique({ where: { telegramId } });
  }

  async getById(id: string): Promise<User | null> {
    return this.db.user.findUnique({ where: { id } });
  }

  async setLanguage(telegramId: bigint, language: Language): Promise<User> {
    return this.db.user.update({
      where: { telegramId },
      data: { language, lastActiveAt: new Date() },
    });
  }

  async banUser(telegramId: bigint, reason = 'Admin qarori'): Promise<User> {
    return this.db.user.update({
      where: { telegramId },
      data: { isBanned: true, banReason: reason.slice(0, 300) },
    });
  }

  async unbanUser(telegramId: bigint): Promise<User> {
    return this.db.user.update({
      where: { telegramId },
      data: { isBanned: false, banReason: null },
    });
  }

  async searchUsers(query: string, limit = 10): Promise<User[]> {
    const trimmed = query.trim().replace(/^@/, '');
    const where: Prisma.UserWhereInput = /^\d+$/.test(trimmed)
      ? { telegramId: BigInt(trimmed) }
      : {
          OR: [
            { username: { contains: trimmed, mode: 'insensitive' } },
            { firstName: { contains: trimmed, mode: 'insensitive' } },
            { lastName: { contains: trimmed, mode: 'insensitive' } },
          ],
        };

    return this.db.user.findMany({
      where,
      take: limit,
      orderBy: { createdAt: 'desc' },
    });
  }

  async getProfileStats(userId: string): Promise<{
    favoritesCount: number;
    viewsCount: number;
    referralsCount: number;
  }> {
    const [favoritesCount, viewsCount, referralsCount] = await Promise.all([
      this.db.favorite.count({ where: { userId } }),
      this.db.movieView.count({ where: { userId } }),
      this.db.referral.count({ where: { referrerId: userId } }),
    ]);
    return { favoritesCount, viewsCount, referralsCount };
  }

  async toggleFavorite(userId: string, movieId: string): Promise<boolean> {
    const existing = await this.db.favorite.findUnique({
      where: { userId_movieId: { userId, movieId } },
    });
    if (existing) {
      await this.db.favorite.delete({ where: { id: existing.id } });
      return false;
    }
    await this.db.favorite.create({ data: { userId, movieId } });
    return true;
  }

  async isFavorite(userId: string, movieId: string): Promise<boolean> {
    const existing = await this.db.favorite.findUnique({
      where: { userId_movieId: { userId, movieId } },
      select: { id: true },
    });
    return Boolean(existing);
  }

  async listFavorites(userId: string, page = 1, pageSize = 8) {
    const skip = Math.max(0, page - 1) * pageSize;
    const [items, total] = await Promise.all([
      this.db.favorite.findMany({
        where: { userId, movie: { isActive: true } },
        include: { movie: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      this.db.favorite.count({
        where: { userId, movie: { isActive: true } },
      }),
    ]);
    return {
      items,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async recordSearch(userId: string, query: string, resultsCount: number): Promise<void> {
    const normalized = query.trim().slice(0, 120);
    if (!normalized) return;
    await this.db.searchHistory.create({
      data: { userId, query: normalized, resultsCount },
    });
  }

  async getSearchHistory(userId: string, limit = 10) {
    return this.db.searchHistory.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async grantPremium(
    telegramId: bigint,
    durationDays: number,
    grantedByTelegramId: bigint,
    note?: string
  ): Promise<User> {
    if (durationDays <= 0 || durationDays > 3650) {
      throw new Error('Duration must be between 1 and 3650 days');
    }

    return this.db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { telegramId } });
      if (!user) throw new Error('User not found');

      const now = new Date();
      const baseDate =
        user.isPremium && user.premiumExpiresAt && user.premiumExpiresAt > now
          ? user.premiumExpiresAt
          : now;
      const expiresAt = new Date(baseDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

      await tx.premiumSubscription.create({
        data: {
          userId: user.id,
          isActive: true,
          startsAt: now,
          expiresAt,
          grantedByTelegramId,
          note: note?.slice(0, 250) ?? `Admin grant (${durationDays} days)`,
        },
      });

      return tx.user.update({
        where: { id: user.id },
        data: { isPremium: true, premiumExpiresAt: expiresAt },
      });
    });
  }

  async revokePremium(telegramId: bigint): Promise<User> {
    return this.db.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { telegramId } });
      if (!user) throw new Error('User not found');

      await tx.premiumSubscription.updateMany({
        where: { userId: user.id, isActive: true },
        data: { isActive: false },
      });

      return tx.user.update({
        where: { id: user.id },
        data: { isPremium: false, premiumExpiresAt: null },
      });
    });
  }

  async expireOutdatedPremium(now = new Date()): Promise<number> {
    const expiredUsers = await this.db.user.findMany({
      where: {
        isPremium: true,
        premiumExpiresAt: { lt: now },
      },
      select: { id: true },
    });

    if (expiredUsers.length === 0) return 0;
    const ids = expiredUsers.map((u) => u.id);

    await this.db.$transaction([
      this.db.premiumSubscription.updateMany({
        where: { userId: { in: ids }, isActive: true, expiresAt: { lt: now } },
        data: { isActive: false },
      }),
      this.db.user.updateMany({
        where: { id: { in: ids } },
        data: { isPremium: false, premiumExpiresAt: null },
      }),
    ]);

    logger.info('premium.expired', { count: ids.length });
    return ids.length;
  }

  async listPremiumUsers(limit = 30): Promise<User[]> {
    await this.expireOutdatedPremium();
    return this.db.user.findMany({
      where: { isPremium: true },
      orderBy: { premiumExpiresAt: 'asc' },
      take: limit,
    });
  }

  async isUserPremiumActive(user: Pick<User, 'id' | 'isPremium' | 'premiumExpiresAt'>): Promise<boolean> {
    if (!user.isPremium) return false;
    if (!user.premiumExpiresAt) return true;
    if (user.premiumExpiresAt > new Date()) return true;

    await this.db.user.update({
      where: { id: user.id },
      data: { isPremium: false, premiumExpiresAt: null },
    });
    return false;
  }
}

export const userService = new UserService();
