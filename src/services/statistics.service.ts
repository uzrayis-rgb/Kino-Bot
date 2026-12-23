import { MovieType, PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../database/prisma.js';

export interface BotStatistics {
  users: {
    total: number;
    activeToday: number;
    activeWeek: number;
    newToday: number;
    banned: number;
    premium: number;
    uzCount: number;
    ruCount: number;
  };
  catalog: {
    totalMovies: number;
    movies: number;
    series: number;
    cartoons: number;
    documentaries: number;
    totalParts: number;
    totalEpisodes: number;
    totalViews: number;
    totalFavorites: number;
    totalRatings: number;
  };
  channels: {
    total: number;
    mandatory: number;
  };
  referrals: {
    total: number;
    totalRewardPoints: number;
  };
  ads: {
    total: number;
    sentMessages: number;
    failedMessages: number;
  };
  topMovies: Array<{ code: string; title: string; viewCount: number; ratingAverage: number }>;
}

export class StatisticsService {
  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async getOverview(): Promise<BotStatistics> {
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      activeToday,
      activeWeek,
      newToday,
      banned,
      premium,
      uzCount,
      ruCount,
      totalMovies,
      moviesCount,
      seriesCount,
      cartoonsCount,
      docsCount,
      totalParts,
      totalEpisodes,
      viewsAgg,
      totalFavorites,
      totalRatings,
      totalChannels,
      mandatoryChannels,
      totalReferrals,
      referralSum,
      adStats,
      topMovies,
    ] = await Promise.all([
      this.db.user.count(),
      this.db.user.count({ where: { lastActiveAt: { gte: dayAgo } } }),
      this.db.user.count({ where: { lastActiveAt: { gte: weekAgo } } }),
      this.db.user.count({ where: { createdAt: { gte: startOfToday } } }),
      this.db.user.count({ where: { isBanned: true } }),
      this.db.user.count({ where: { isPremium: true } }),
      this.db.user.count({ where: { language: 'UZ' } }),
      this.db.user.count({ where: { language: 'RU' } }),
      this.db.movie.count({ where: { isActive: true } }),
      this.db.movie.count({ where: { isActive: true, movieType: MovieType.MOVIE } }),
      this.db.movie.count({ where: { isActive: true, movieType: MovieType.SERIES } }),
      this.db.movie.count({ where: { isActive: true, movieType: MovieType.CARTOON } }),
      this.db.movie.count({ where: { isActive: true, movieType: MovieType.DOCUMENTARY } }),
      this.db.moviePart.count({ where: { isActive: true } }),
      this.db.episode.count({ where: { isActive: true } }),
      this.db.movie.aggregate({ _sum: { viewCount: true } }),
      this.db.favorite.count(),
      this.db.rating.count(),
      this.db.channel.count(),
      this.db.channel.count({ where: { isActive: true, isMandatory: true } }),
      this.db.referral.count(),
      this.db.referral.aggregate({ _sum: { rewardAmount: true } }),
      this.db.advertisement.aggregate({
        _count: { id: true },
        _sum: { sentCount: true, failedCount: true },
      }),
      this.db.movie.findMany({
        where: { isActive: true },
        orderBy: { viewCount: 'desc' },
        take: 5,
        select: { code: true, title: true, viewCount: true, ratingAverage: true },
      }),
    ]);

    return {
      users: {
        total: totalUsers,
        activeToday,
        activeWeek,
        newToday,
        banned,
        premium,
        uzCount,
        ruCount,
      },
      catalog: {
        totalMovies,
        movies: moviesCount,
        series: seriesCount,
        cartoons: cartoonsCount,
        documentaries: docsCount,
        totalParts,
        totalEpisodes,
        totalViews: viewsAgg._sum.viewCount ?? 0,
        totalFavorites,
        totalRatings,
      },
      channels: {
        total: totalChannels,
        mandatory: mandatoryChannels,
      },
      referrals: {
        total: totalReferrals,
        totalRewardPoints: referralSum._sum.rewardAmount ?? 0,
      },
      ads: {
        total: adStats._count.id,
        sentMessages: adStats._sum.sentCount ?? 0,
        failedMessages: adStats._sum.failedCount ?? 0,
      },
      topMovies,
    };
  }

  async exportCsvReport(): Promise<string> {
    const movies = await this.db.movie.findMany({
      orderBy: { viewCount: 'desc' },
      select: {
        code: true,
        title: true,
        movieType: true,
        releaseYear: true,
        viewCount: true,
        ratingAverage: true,
        ratingCount: true,
        isActive: true,
      },
    });

    const escape = (val: string | number | boolean) =>
      `"${String(val).replace(/"/g, '""')}"`;

    const lines = [
      'Code,Title,Type,Year,Views,Rating,RatingCount,Active',
      ...movies.map((m) =>
        [
          escape(m.code),
          escape(m.title),
          escape(m.movieType),
          escape(m.releaseYear),
          escape(m.viewCount),
          escape(m.ratingAverage),
          escape(m.ratingCount),
          escape(m.isActive),
        ].join(',')
      ),
    ];

    return lines.join('\n');
  }
}

export const statisticsService = new StatisticsService();
