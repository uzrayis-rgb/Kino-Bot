import {
  DeliveryMode,
  Genre,
  Movie,
  MovieType,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { prisma as defaultPrisma } from '../database/prisma.js';
import { movieCodeSchema } from '../utils/validators.js';

export interface CreateMovieInput {
  code?: string;
  title: string;
  altTitle?: string;
  description: string;
  releaseYear: number;
  country?: string;
  movieLanguage?: string;
  movieType?: MovieType;
  deliveryMode?: DeliveryMode;
  posterFileId?: string;
  videoFileId?: string;
  channelPostUrl?: string;
  channelChatId?: string;
  channelMsgId?: number;
  durationMinutes?: number;
  quality?: string;
  isPremiumOnly?: boolean;
  createdById?: bigint;
  genreNames?: string[];
}

export interface MovieWithDetails extends Movie {
  genres: Array<{ genre: Genre }>;
  parts: Array<{
    id: string;
    partNumber: number;
    title: string;
    videoFileId: string | null;
    deliveryMode: DeliveryMode;
    channelPostUrl: string | null;
    durationMinutes: number | null;
    viewCount: number;
    isActive: boolean;
  }>;
  series: {
    id: string;
    totalSeasons: number;
    totalEpisodes: number;
    isOngoing: boolean;
    seasons: Array<{
      id: string;
      seasonNumber: number;
      title: string;
      episodes: Array<{
        id: string;
        episodeNumber: number;
        title: string;
        videoFileId: string | null;
        deliveryMode: DeliveryMode;
        channelPostUrl: string | null;
        durationMinutes: number | null;
        viewCount: number;
        isActive: boolean;
      }>;
    }>;
  } | null;
}

const movieInclude = {
  genres: { include: { genre: true } },
  parts: {
    where: { isActive: true },
    orderBy: { partNumber: 'asc' as const },
  },
  series: {
    include: {
      seasons: {
        orderBy: { seasonNumber: 'asc' as const },
        include: {
          episodes: {
            where: { isActive: true },
            orderBy: { episodeNumber: 'asc' as const },
          },
        },
      },
    },
  },
};

export class MovieService {
  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async generateNextCode(): Promise<string> {
    const movies = await this.db.movie.findMany({
      select: { code: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    let maxNum = 100;
    for (const m of movies) {
      if (/^\d+$/.test(m.code)) {
        const val = Number.parseInt(m.code, 10);
        if (val > maxNum) maxNum = val;
      }
    }
    let candidate = String(maxNum + 1);
    while (await this.db.movie.findUnique({ where: { code: candidate }, select: { id: true } })) {
      maxNum += 1;
      candidate = String(maxNum + 1);
    }
    return candidate;
  }

  private slugifyGenre(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9а-яёoʻgʻ\s-]/gi, '')
      .replace(/\s+/g, '-')
      .slice(0, 60) || `genre-${Date.now()}`;
  }

  async createMovie(input: CreateMovieInput): Promise<MovieWithDetails> {
    const code = input.code
      ? movieCodeSchema.parse(input.code)
      : await this.generateNextCode();

    const existing = await this.db.movie.findUnique({ where: { code } });
    if (existing) {
      throw new Error(`Movie code "${code}" already exists`);
    }

    return this.db.$transaction(async (tx) => {
      const created = await tx.movie.create({
        data: {
          code,
          title: input.title.trim(),
          altTitle: input.altTitle?.trim() || null,
          description: input.description.trim(),
          releaseYear: input.releaseYear,
          country: input.country?.trim() || "Noma'lum",
          movieLanguage: input.movieLanguage?.trim() || "O'zbek",
          movieType: input.movieType ?? MovieType.MOVIE,
          deliveryMode: input.deliveryMode ?? DeliveryMode.DIRECT,
          posterFileId: input.posterFileId || null,
          videoFileId: input.videoFileId || null,
          channelPostUrl: input.channelPostUrl || null,
          channelChatId: input.channelChatId || null,
          channelMsgId: input.channelMsgId ?? null,
          durationMinutes: input.durationMinutes ?? null,
          quality: input.quality?.trim() || 'HD',
          isPremiumOnly: input.isPremiumOnly ?? false,
          createdById: input.createdById ?? null,
        },
      });

      if (input.genreNames && input.genreNames.length > 0) {
        for (const rawName of input.genreNames) {
          const name = rawName.trim();
          if (!name) continue;
          const slug = this.slugifyGenre(name);
          const genre = await tx.genre.upsert({
            where: { slug },
            update: {},
            create: { nameUz: name, nameRu: name, slug },
          });
          await tx.movieGenre.create({
            data: { movieId: created.id, genreId: genre.id },
          });
        }
      }

      if (created.movieType === MovieType.SERIES) {
        await tx.series.create({
          data: { movieId: created.id, totalSeasons: 0, totalEpisodes: 0, isOngoing: true },
        });
      }

      return tx.movie.findUniqueOrThrow({
        where: { id: created.id },
        include: movieInclude,
      });
    });
  }

  async updateMovie(
    movieId: string,
    data: Partial<Omit<CreateMovieInput, 'genreNames' | 'createdById'>> & {
      isActive?: boolean;
    }
  ): Promise<MovieWithDetails> {
    if (data.code) {
      const normalized = movieCodeSchema.parse(data.code);
      const conflict = await this.db.movie.findFirst({
        where: { code: normalized, NOT: { id: movieId } },
      });
      if (conflict) {
        throw new Error(`Movie code "${normalized}" already exists`);
      }
      data.code = normalized;
    }

    return this.db.movie.update({
      where: { id: movieId },
      data: {
        ...(data.code !== undefined ? { code: data.code } : {}),
        ...(data.title !== undefined ? { title: data.title.trim() } : {}),
        ...(data.altTitle !== undefined ? { altTitle: data.altTitle.trim() || null } : {}),
        ...(data.description !== undefined ? { description: data.description.trim() } : {}),
        ...(data.releaseYear !== undefined ? { releaseYear: data.releaseYear } : {}),
        ...(data.country !== undefined ? { country: data.country.trim() } : {}),
        ...(data.movieLanguage !== undefined ? { movieLanguage: data.movieLanguage.trim() } : {}),
        ...(data.movieType !== undefined ? { movieType: data.movieType } : {}),
        ...(data.deliveryMode !== undefined ? { deliveryMode: data.deliveryMode } : {}),
        ...(data.posterFileId !== undefined ? { posterFileId: data.posterFileId || null } : {}),
        ...(data.videoFileId !== undefined ? { videoFileId: data.videoFileId || null } : {}),
        ...(data.channelPostUrl !== undefined ? { channelPostUrl: data.channelPostUrl || null } : {}),
        ...(data.durationMinutes !== undefined ? { durationMinutes: data.durationMinutes } : {}),
        ...(data.quality !== undefined ? { quality: data.quality } : {}),
        ...(data.isPremiumOnly !== undefined ? { isPremiumOnly: data.isPremiumOnly } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
      include: movieInclude,
    });
  }

  async deleteMovie(movieId: string): Promise<void> {
    await this.db.movie.delete({ where: { id: movieId } });
  }

  async getByCode(code: string): Promise<MovieWithDetails | null> {
    const normalized = code.trim().toUpperCase();
    return this.db.movie.findFirst({
      where: { code: normalized, isActive: true },
      include: movieInclude,
    });
  }

  async getById(id: string): Promise<MovieWithDetails | null> {
    return this.db.movie.findUnique({
      where: { id },
      include: movieInclude,
    });
  }

  async searchMovies(
    query: string,
    options: { page?: number; pageSize?: number; movieType?: MovieType } = {}
  ) {
    const trimmed = query.trim();
    const page = Math.max(1, options.page ?? 1);
    const pageSize = Math.min(20, Math.max(1, options.pageSize ?? 8));
    const skip = (page - 1) * pageSize;

    const isYear = /^\d{4}$/.test(trimmed);
    const where: Prisma.MovieWhereInput = {
      isActive: true,
      ...(options.movieType ? { movieType: options.movieType } : {}),
      OR: [
        { code: { equals: trimmed.toUpperCase() } },
        { title: { contains: trimmed, mode: 'insensitive' } },
        { altTitle: { contains: trimmed, mode: 'insensitive' } },
        {
          genres: {
            some: {
              genre: {
                OR: [
                  { nameUz: { contains: trimmed, mode: 'insensitive' } },
                  { nameRu: { contains: trimmed, mode: 'insensitive' } },
                  { slug: { contains: trimmed.toLowerCase(), mode: 'insensitive' } },
                ],
              },
            },
          },
        },
        ...(isYear ? [{ releaseYear: Number.parseInt(trimmed, 10) }] : []),
      ],
    };

    const [items, total] = await Promise.all([
      this.db.movie.findMany({
        where,
        include: movieInclude,
        orderBy: [{ viewCount: 'desc' }, { ratingAverage: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: pageSize,
      }),
      this.db.movie.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async getByGenre(genreId: string, page = 1, pageSize = 8) {
    const skip = (Math.max(1, page) - 1) * pageSize;
    const where: Prisma.MovieWhereInput = {
      isActive: true,
      genres: { some: { genreId } },
    };
    const [items, total] = await Promise.all([
      this.db.movie.findMany({
        where,
        include: movieInclude,
        orderBy: [{ ratingAverage: 'desc' }, { viewCount: 'desc' }],
        skip,
        take: pageSize,
      }),
      this.db.movie.count({ where }),
    ]);
    return { items, total, page, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  async getByYear(year: number, page = 1, pageSize = 8) {
    const skip = (Math.max(1, page) - 1) * pageSize;
    const where: Prisma.MovieWhereInput = { isActive: true, releaseYear: year };
    const [items, total] = await Promise.all([
      this.db.movie.findMany({
        where,
        include: movieInclude,
        orderBy: [{ ratingAverage: 'desc' }, { viewCount: 'desc' }],
        skip,
        take: pageSize,
      }),
      this.db.movie.count({ where }),
    ]);
    return { items, total, page, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  async getTopMovies(mode: 'rated' | 'watched' | 'latest', limit = 10) {
    const orderBy: Prisma.MovieOrderByWithRelationInput[] =
      mode === 'rated'
        ? [{ ratingAverage: 'desc' }, { ratingCount: 'desc' }, { viewCount: 'desc' }]
        : mode === 'watched'
          ? [{ viewCount: 'desc' }, { ratingAverage: 'desc' }]
          : [{ createdAt: 'desc' }];

    return this.db.movie.findMany({
      where: { isActive: true },
      include: movieInclude,
      orderBy,
      take: limit,
    });
  }

  async listGenres(): Promise<Genre[]> {
    return this.db.genre.findMany({
      where: { isActive: true },
      orderBy: { nameUz: 'asc' },
    });
  }

  async upsertGenre(nameUz: string, nameRu: string): Promise<Genre> {
    const slug = this.slugifyGenre(nameUz);
    return this.db.genre.upsert({
      where: { slug },
      update: { nameUz: nameUz.trim(), nameRu: nameRu.trim(), isActive: true },
      create: { nameUz: nameUz.trim(), nameRu: nameRu.trim(), slug },
    });
  }

  async listAvailableYears(limit = 12): Promise<number[]> {
    const rows = await this.db.movie.findMany({
      where: { isActive: true },
      select: { releaseYear: true },
      distinct: ['releaseYear'],
      orderBy: { releaseYear: 'desc' },
      take: limit,
    });
    return rows.map((r) => r.releaseYear);
  }

  async listAllMovies(page = 1, pageSize = 10, movieType?: MovieType, onlyActive = false) {
    const skip = (Math.max(1, page) - 1) * pageSize;
    const where: Prisma.MovieWhereInput = {
      ...(movieType ? { movieType } : {}),
      ...(onlyActive ? { isActive: true } : {}),
    };
    const [items, total] = await Promise.all([
      this.db.movie.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      this.db.movie.count({ where }),
    ]);
    return { items, total, page, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  async addPart(input: {
    movieId: string;
    partNumber: number;
    title: string;
    videoFileId?: string;
    deliveryMode?: DeliveryMode;
    channelPostUrl?: string;
    durationMinutes?: number;
  }) {
    return this.db.moviePart.upsert({
      where: {
        movieId_partNumber: {
          movieId: input.movieId,
          partNumber: input.partNumber,
        },
      },
      update: {
        title: input.title.trim(),
        videoFileId: input.videoFileId ?? null,
        deliveryMode: input.deliveryMode ?? DeliveryMode.DIRECT,
        channelPostUrl: input.channelPostUrl ?? null,
        durationMinutes: input.durationMinutes ?? null,
        isActive: true,
      },
      create: {
        movieId: input.movieId,
        partNumber: input.partNumber,
        title: input.title.trim(),
        videoFileId: input.videoFileId ?? null,
        deliveryMode: input.deliveryMode ?? DeliveryMode.DIRECT,
        channelPostUrl: input.channelPostUrl ?? null,
        durationMinutes: input.durationMinutes ?? null,
      },
    });
  }

  async getPart(partId: string) {
    return this.db.moviePart.findUnique({
      where: { id: partId },
      include: { movie: true },
    });
  }

  async addSeasonAndEpisode(input: {
    movieId: string;
    seasonNumber: number;
    seasonTitle?: string;
    episodeNumber: number;
    episodeTitle: string;
    videoFileId?: string;
    deliveryMode?: DeliveryMode;
    channelPostUrl?: string;
    durationMinutes?: number;
  }) {
    return this.db.$transaction(async (tx) => {
      let series = await tx.series.findUnique({ where: { movieId: input.movieId } });
      if (!series) {
        series = await tx.series.create({
          data: { movieId: input.movieId, totalSeasons: 0, totalEpisodes: 0, isOngoing: true },
        });
      }

      const season = await tx.season.upsert({
        where: {
          seriesId_seasonNumber: {
            seriesId: series.id,
            seasonNumber: input.seasonNumber,
          },
        },
        update: input.seasonTitle ? { title: input.seasonTitle.trim() } : {},
        create: {
          seriesId: series.id,
          seasonNumber: input.seasonNumber,
          title: input.seasonTitle?.trim() || `${input.seasonNumber}-fasl`,
        },
      });

      const episode = await tx.episode.upsert({
        where: {
          seasonId_episodeNumber: {
            seasonId: season.id,
            episodeNumber: input.episodeNumber,
          },
        },
        update: {
          title: input.episodeTitle.trim(),
          videoFileId: input.videoFileId ?? null,
          deliveryMode: input.deliveryMode ?? DeliveryMode.DIRECT,
          channelPostUrl: input.channelPostUrl ?? null,
          durationMinutes: input.durationMinutes ?? null,
          isActive: true,
        },
        create: {
          seasonId: season.id,
          episodeNumber: input.episodeNumber,
          title: input.episodeTitle.trim(),
          videoFileId: input.videoFileId ?? null,
          deliveryMode: input.deliveryMode ?? DeliveryMode.DIRECT,
          channelPostUrl: input.channelPostUrl ?? null,
          durationMinutes: input.durationMinutes ?? null,
        },
      });

      const [totalSeasons, totalEpisodes] = await Promise.all([
        tx.season.count({ where: { seriesId: series.id } }),
        tx.episode.count({ where: { season: { seriesId: series.id }, isActive: true } }),
      ]);

      await tx.series.update({
        where: { id: series.id },
        data: { totalSeasons, totalEpisodes },
      });

      return { series, season, episode };
    });
  }

  async getEpisode(episodeId: string) {
    return this.db.episode.findUnique({
      where: { id: episodeId },
      include: { season: { include: { series: { include: { movie: true } } } } },
    });
  }

  async recordView(
    userId: string,
    movieId: string,
    partId?: string,
    episodeId?: string
  ): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.movieView.create({
        data: {
          userId,
          movieId,
          partId: partId ?? null,
          episodeId: episodeId ?? null,
        },
      });
      await tx.movie.update({
        where: { id: movieId },
        data: { viewCount: { increment: 1 } },
      });
      if (partId) {
        await tx.moviePart.update({
          where: { id: partId },
          data: { viewCount: { increment: 1 } },
        });
      }
      if (episodeId) {
        await tx.episode.update({
          where: { id: episodeId },
          data: { viewCount: { increment: 1 } },
        });
      }
    });
  }

  async rateMovie(
    userId: string,
    movieId: string,
    value: number
  ): Promise<{ created: boolean; existingValue?: number; average: number; count: number }> {
    if (!Number.isInteger(value) || value < 1 || value > 5) {
      throw new Error('Rating must be an integer between 1 and 5');
    }

    return this.db.$transaction(async (tx) => {
      const existing = await tx.rating.findUnique({
        where: { userId_movieId: { userId, movieId } },
      });

      if (existing) {
        const movie = await tx.movie.findUniqueOrThrow({
          where: { id: movieId },
          select: { ratingAverage: true, ratingCount: true },
        });
        return {
          created: false,
          existingValue: existing.value,
          average: movie.ratingAverage,
          count: movie.ratingCount,
        };
      }

      await tx.rating.create({
        data: { userId, movieId, value },
      });

      const agg = await tx.rating.aggregate({
        where: { movieId },
        _avg: { value: true },
        _count: { value: true },
      });

      const average = Number((agg._avg.value ?? 0).toFixed(2));
      const count = agg._count.value;

      await tx.movie.update({
        where: { id: movieId },
        data: { ratingAverage: average, ratingCount: count },
      });

      return { created: true, average, count };
    });
  }
}

export const movieService = new MovieService();
