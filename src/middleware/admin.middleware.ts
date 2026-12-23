import { Admin, AdminRole, Prisma, PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../database/prisma.js';
import { logger } from '../utils/logger.js';
import { AdminPermissions, BotContext } from './language.middleware.js';

export type PermissionKey = keyof Omit<AdminPermissions, 'id' | 'telegramId' | 'role'>;

export function roleDefaults(role: AdminRole): Omit<AdminPermissions, 'id' | 'telegramId' | 'role'> {
  if (role === AdminRole.OWNER) {
    return {
      canManageMovies: true,
      canManageSeries: true,
      canManageChannels: true,
      canManageUsers: true,
      canBroadcast: true,
      canManagePremium: true,
      canManageAdmins: true,
      canViewStats: true,
      canManageSettings: true,
    };
  }
  if (role === AdminRole.ADMIN) {
    return {
      canManageMovies: true,
      canManageSeries: true,
      canManageChannels: true,
      canManageUsers: true,
      canBroadcast: true,
      canManagePremium: true,
      canManageAdmins: false,
      canViewStats: true,
      canManageSettings: false,
    };
  }
  return {
    canManageMovies: true,
    canManageSeries: true,
    canManageChannels: false,
    canManageUsers: false,
    canBroadcast: false,
    canManagePremium: false,
    canManageAdmins: false,
    canViewStats: true,
    canManageSettings: false,
  };
}

export async function resolveAdminPermissions(
  telegramId: bigint,
  envOwnerIds: bigint[] = [],
  db: PrismaClient = defaultPrisma
): Promise<AdminPermissions | null> {
  if (envOwnerIds.includes(telegramId)) {
    const dbRecord = await db.admin.findUnique({ where: { telegramId } });
    return {
      id: dbRecord?.id ?? null,
      telegramId,
      role: AdminRole.OWNER,
      ...roleDefaults(AdminRole.OWNER),
    };
  }

  const record: Admin | null = await db.admin.findUnique({
    where: { telegramId },
  });

  if (!record || !record.isActive) {
    return null;
  }

  return {
    id: record.id,
    telegramId: record.telegramId,
    role: record.role,
    canManageMovies: record.canManageMovies,
    canManageSeries: record.canManageSeries,
    canManageChannels: record.canManageChannels,
    canManageUsers: record.canManageUsers,
    canBroadcast: record.canBroadcast,
    canManagePremium: record.canManagePremium,
    canManageAdmins: record.canManageAdmins,
    canViewStats: record.canViewStats,
    canManageSettings: record.canManageSettings,
  };
}

export async function requireAdmin(
  ctx: BotContext,
  envOwnerIds: bigint[],
  permission?: PermissionKey,
  db: PrismaClient = defaultPrisma
): Promise<AdminPermissions | null> {
  if (!ctx.from) return null;
  const perms = await resolveAdminPermissions(BigInt(ctx.from.id), envOwnerIds, db);
  if (!perms) {
    const msg = ctx.botState.t('errors.unauthorized');
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery(msg, { show_alert: true }).catch(() => undefined);
    } else {
      await ctx.reply(msg).catch(() => undefined);
    }
    return null;
  }

  if (permission && !perms[permission]) {
    const msg = ctx.botState.t('errors.unauthorized');
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery(msg, { show_alert: true }).catch(() => undefined);
    } else {
      await ctx.reply(msg).catch(() => undefined);
    }
    return null;
  }

  ctx.botState.adminPermissions = perms;
  return perms;
}

export async function logAdminActivity(
  perms: AdminPermissions,
  action: string,
  targetType?: string,
  targetId?: string,
  details?: Record<string, unknown>,
  db: PrismaClient = defaultPrisma
): Promise<void> {
  try {
    await db.adminActivity.create({
      data: {
        adminId: perms.id,
        adminTelegramId: perms.telegramId,
        action,
        targetType: targetType ?? null,
        targetId: targetId ?? null,
        details: details ? (details as Prisma.InputJsonValue) : undefined,
      },
    });
  } catch (error) {
    logger.warn('admin_activity.log_failed', { action, error });
  }
}

export function hasPermission(perms: AdminPermissions | null, permission: PermissionKey): boolean {
  if (!perms) return false;
  if (perms.role === AdminRole.OWNER) return true;
  return Boolean(perms[permission]);
}
