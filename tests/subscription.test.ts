import { describe, expect, it, vi } from 'vitest';
import { ChannelType, PrismaClient } from '@prisma/client';
import { ChannelService } from '../src/services/channel.service.js';
import { SubscriptionService } from '../src/services/subscription.service.js';

describe('PLAYX KINO — Channel Validation & Mandatory Subscription Tests', () => {
  it('validates and saves a public channel only when bot is administrator', async () => {
    const upsert = vi.fn().mockImplementation(async ({ create }) => ({
      id: 'ch-1',
      ...create,
    }));
    const mockDb = {
      channel: { upsert },
    } as unknown as PrismaClient;

    const fakeTelegram = {
      getMe: vi.fn().mockResolvedValue({ id: 777 }),
      getChat: vi.fn().mockResolvedValue({
        id: -1001234567890,
        title: 'PLAYX Official',
        username: 'playxkino_official',
        type: 'channel',
      }),
      getChatMember: vi.fn().mockResolvedValue({
        status: 'administrator',
        can_invite_users: true,
      }),
    };

    const service = new ChannelService(mockDb);
    const result = await service.validateAndAddChannel(
      fakeTelegram,
      'https://t.me/playxkino_official',
      100001n
    );

    expect(result.valid).toBe(true);
    expect(result.channel?.channelType).toBe(ChannelType.PUBLIC);
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('rejects channel when bot is not an administrator', async () => {
    const upsert = vi.fn();
    const mockDb = { channel: { upsert } } as unknown as PrismaClient;

    const fakeTelegram = {
      getMe: vi.fn().mockResolvedValue({ id: 777 }),
      getChat: vi.fn().mockResolvedValue({
        id: -1009998887776,
        title: 'No Admin Channel',
        username: 'noadmin_test',
        type: 'channel',
      }),
      getChatMember: vi.fn().mockResolvedValue({ status: 'member' }),
    };

    const service = new ChannelService(mockDb);
    const result = await service.validateAndAddChannel(
      fakeTelegram,
      '@noadmin_test',
      100001n
    );

    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/administrator/i);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('allows subscribed members and restricted users with is_member=true', async () => {
    const channels = [
      { id: 'c1', channelId: '-1001', title: 'Ch1', publicLink: 'https://t.me/ch1', isActive: true, isMandatory: true },
      { id: 'c2', channelId: '-1002', title: 'Ch2', inviteLink: 'https://t.me/+abc', isActive: true, isMandatory: true },
    ];
    const mockDb = {
      channel: {
        findMany: vi.fn().mockResolvedValue(channels),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    } as unknown as PrismaClient;

    const fakeTelegram = {
      getChatMember: vi.fn().mockImplementation(async (chatId) => {
        if (chatId === '-1001') return { status: 'member' };
        return { status: 'restricted', is_member: true };
      }),
    };

    const service = new SubscriptionService(mockDb);
    const res = await service.verifyUserSubscription(fakeTelegram, 555n);

    expect(res.subscribed).toBe(true);
    expect(res.missingChannels).toHaveLength(0);
    expect(res.checkedCount).toBe(2);
  });

  it('detects missing channels and handles inaccessible channels without false rejection', async () => {
    const channels = [
      { id: 'c1', channelId: '-1001', title: 'Ch1', publicLink: 'https://t.me/ch1', isActive: true, isMandatory: true },
      { id: 'c2', channelId: '-1002', title: 'Ch2', inviteLink: 'https://t.me/+abc', isActive: true, isMandatory: true },
    ];
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const mockDb = {
      channel: {
        findMany: vi.fn().mockResolvedValue(channels),
        updateMany,
      },
    } as unknown as PrismaClient;

    const fakeTelegram = {
      getChatMember: vi.fn().mockImplementation(async (chatId) => {
        if (chatId === '-1001') return { status: 'left' };
        throw new Error('Forbidden: bot was kicked from the channel chat');
      }),
    };

    const service = new SubscriptionService(mockDb);
    const res = await service.verifyUserSubscription(fakeTelegram, 555n);

    expect(res.subscribed).toBe(false);
    expect(res.missingChannels.map((c) => c.channelId)).toEqual(['-1001']);
    expect(res.inaccessibleChannels.map((c) => c.channelId)).toEqual(['-1002']);
    expect(updateMany).toHaveBeenCalledTimes(1);
  });
});
