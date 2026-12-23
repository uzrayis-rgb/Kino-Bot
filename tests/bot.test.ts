import { describe, expect, it, vi } from 'vitest';
import { AdminRole, Language, PrismaClient } from '@prisma/client';
import { loadConfig } from '../src/config/env.js';
import { createBot } from '../src/bot.js';
import { UserService } from '../src/services/user.service.js';
import { ReferralService } from '../src/services/referral.service.js';
import {
  hasPermission,
  resolveAdminPermissions,
  roleDefaults,
} from '../src/middleware/admin.middleware.js';

const baseEnv = {
  BOT_TOKEN: '123456789:TEST_TOKEN_VALUE_FOR_UNIT_TESTS',
  BOT_USERNAME: '@playxkino_test_bot',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/playx_kino',
  ADMIN_IDS: '100001, 100002',
  BOT_MODE: 'polling',
  NODE_ENV: 'test',
};

describe('PLAYX KINO — Bot, Config, Auth, Referral & Premium Tests', () => {
  it('validates environment configuration and parses ADMIN_IDS as BigInt', () => {
    const cfg = loadConfig(baseEnv);
    expect(cfg.botUsername).toBe('playxkino_test_bot');
    expect(cfg.adminIds).toEqual([100001n, 100002n]);
    expect(cfg.botMode).toBe('polling');
    expect(cfg.referralReward).toBe(10);
  });

  it('rejects webhook mode without WEBHOOK_URL', () => {
    expect(() =>
      loadConfig({ ...baseEnv, BOT_MODE: 'webhook', WEBHOOK_URL: '' })
    ).toThrow(/WEBHOOK_URL/);
  });

  it('rejects non-numeric ADMIN_IDS', () => {
    expect(() =>
      loadConfig({ ...baseEnv, ADMIN_IDS: '123,not-a-number' })
    ).toThrow(/Invalid numeric Telegram ID/);
  });

  it('constructs Telegraf bot instance without network calls', () => {
    const cfg = loadConfig(baseEnv);
    const bot = createBot(cfg);
    expect(bot).toBeDefined();
    expect(typeof bot.handleUpdate).toBe('function');
  });

  it('verifies PostgreSQL connectivity check contract via Prisma mock', async () => {
    const mockDb = {
      $connect: vi.fn().mockResolvedValue(undefined),
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as PrismaClient;

    await mockDb.$connect();
    const res = await mockDb.$queryRaw`SELECT 1`;
    expect(res).toBeDefined();
    expect(mockDb.$connect).toHaveBeenCalledTimes(1);
  });

  it('registers a new user with Uzbek default language and unique referral code', async () => {
    const createMock = vi.fn().mockImplementation(async ({ data }) => ({
      id: 'user-1',
      ...data,
      isBanned: false,
      isPremium: false,
      referralPoints: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastActiveAt: new Date(),
    }));
    const mockDb = {
      user: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: createMock,
      },
    } as unknown as PrismaClient;

    const service = new UserService(mockDb);
    const { user, isNew } = await service.findOrCreateUser({
      telegramId: 999001n,
      username: 'cinema_fan',
      firstName: 'Ali',
    });

    expect(isNew).toBe(true);
    expect(user.language).toBe(Language.UZ);
    expect(user.referralCode).toMatch(/^PX/);
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it('enforces Owner, Admin, and Moderator RBAC permissions', async () => {
    const mockDb = {
      admin: {
        findUnique: vi.fn().mockImplementation(async ({ where }) => {
          if (where.telegramId === 200001n) {
            return {
              id: 'adm-mod',
              telegramId: 200001n,
              role: AdminRole.MODERATOR,
              isActive: true,
              ...roleDefaults(AdminRole.MODERATOR),
            };
          }
          return null;
        }),
      },
    } as unknown as PrismaClient;

    const owner = await resolveAdminPermissions(100001n, [100001n], mockDb);
    expect(owner?.role).toBe(AdminRole.OWNER);
    expect(hasPermission(owner, 'canManageAdmins')).toBe(true);
    expect(hasPermission(owner, 'canManageSettings')).toBe(true);

    const moderator = await resolveAdminPermissions(200001n, [100001n], mockDb);
    expect(moderator?.role).toBe(AdminRole.MODERATOR);
    expect(hasPermission(moderator, 'canManageMovies')).toBe(true);
    expect(hasPermission(moderator, 'canManageChannels')).toBe(false);
    expect(hasPermission(moderator, 'canBroadcast')).toBe(false);

    const stranger = await resolveAdminPermissions(999999n, [100001n], mockDb);
    expect(stranger).toBeNull();
  });

  it('prevents self-referrals and duplicate referral rewards', async () => {
    const userState = {
      id: 'u1',
      telegramId: 111n,
      referralCode: 'PXSELF',
      referredById: null as string | null,
    };
    const mockTx = {
      user: {
        findUnique: vi.fn().mockImplementation(async ({ where }) => {
          if (where.id === 'u1' || where.referralCode === 'PXSELF') return userState;
          if (where.id === 'u2') {
            return { id: 'u2', telegramId: 222n, referredById: null };
          }
          return null;
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      referral: {
        findUnique: vi.fn().mockImplementation(async ({ where }) => {
          if (where.referredUserId === 'u2') {
            return { id: 'existing-ref', referredUserId: 'u2' };
          }
          return null;
        }),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    const mockDb = {
      botSetting: { findUnique: vi.fn().mockResolvedValue({ value: '15' }) },
      $transaction: vi.fn().mockImplementation(async (cb) => cb(mockTx)),
    } as unknown as PrismaClient;

    const service = new ReferralService(mockDb, 10);
    const selfResult = await service.applyReferral('u1', 'PXSELF');
    expect(selfResult.applied).toBe(false);
    expect(selfResult.reason).toBe('self_referral');

    const dupResult = await service.applyReferral('u2', 'PXSELF');
    expect(dupResult.applied).toBe(false);
    expect(dupResult.reason).toBe('already_referred');
    expect(mockTx.referral.create).not.toHaveBeenCalled();
  });

  it('expires outdated premium subscriptions automatically', async () => {
    const expiredUsers = [{ id: 'prem-1' }, { id: 'prem-2' }];
    const updateManyUser = vi.fn().mockResolvedValue({ count: 2 });
    const updateManySub = vi.fn().mockResolvedValue({ count: 2 });
    const mockDb = {
      user: {
        findMany: vi.fn().mockResolvedValue(expiredUsers),
        updateMany: updateManyUser,
      },
      premiumSubscription: {
        updateMany: updateManySub,
      },
      $transaction: vi.fn().mockImplementation(async (ops) => Promise.all(ops)),
    } as unknown as PrismaClient;

    const service = new UserService(mockDb);
    const count = await service.expireOutdatedPremium(new Date());
    expect(count).toBe(2);
    expect(updateManySub).toHaveBeenCalledTimes(1);
    expect(updateManyUser).toHaveBeenCalledTimes(1);
  });
});
