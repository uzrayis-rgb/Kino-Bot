import { describe, expect, it, vi } from 'vitest';
import { DeliveryMode, MovieType, PrismaClient } from '@prisma/client';
import { MovieService } from '../src/services/movie.service.js';
import { UserService } from '../src/services/user.service.js';

describe('PLAYX KINO — Movie Catalog, Search, Favorites & Rating Tests', () => {
  it('creates a movie with a unique code and rejects duplicate codes', async () => {
    const moviesByCode = new Map<string, { id: string; code: string; title: string }>();

    const mockTx = {
      movie: {
        create: vi.fn().mockImplementation(async ({ data }) => {
          const rec = { id: `mv-${data.code}`, ...data };
          moviesByCode.set(data.code, rec);
          return rec;
        }),
        findUniqueOrThrow: vi.fn().mockImplementation(async ({ where }) => {
          const found = [...moviesByCode.values()].find((m) => m.id === where.id);
          return { ...found, genres: [], parts: [], series: null };
        }),
      },
      genre: {
        upsert: vi.fn().mockResolvedValue({ id: 'g1', nameUz: 'Fantastika', nameRu: 'Фантастика', slug: 'fantastika' }),
      },
      movieGenre: { create: vi.fn().mockResolvedValue({}) },
      series: { create: vi.fn().mockResolvedValue({}) },
    };

    const mockDb = {
      movie: {
        findUnique: vi.fn().mockImplementation(async ({ where }) => moviesByCode.get(where.code) ?? null),
      },
      $transaction: vi.fn().mockImplementation(async (cb) => cb(mockTx)),
    } as unknown as PrismaClient;

    const service = new MovieService(mockDb);
    const created = await service.createMovie({
      code: 'px101',
      title: 'Interstellar',
      description: 'Sci-fi masterpiece',
      releaseYear: 2014,
      movieType: MovieType.MOVIE,
      deliveryMode: DeliveryMode.DIRECT,
      videoFileId: 'BAACAgIAAxkBAAIB',
      genreNames: ['Fantastika'],
    });

    expect(created.code).toBe('PX101');
    await expect(
      service.createMovie({
        code: 'PX101',
        title: 'Duplicate',
        description: 'Should fail',
        releaseYear: 2020,
      })
    ).rejects.toThrow(/already exists/);
  });

  it('searches movies by title/code/year with pagination metadata', async () => {
    const sampleMovies = [
      { id: '1', code: '101', title: 'Avatar', releaseYear: 2009, viewCount: 500, ratingAverage: 4.8 },
    ];
    const mockDb = {
      movie: {
        findMany: vi.fn().mockResolvedValue(sampleMovies),
        count: vi.fn().mockResolvedValue(12),
      },
    } as unknown as PrismaClient;

    const service = new MovieService(mockDb);
    const result = await service.searchMovies('Avatar', { page: 1, pageSize: 5 });

    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(12);
    expect(result.totalPages).toBe(3);
  });

  it('toggles favorites cleanly (add then remove)', async () => {
    let favExists = false;
    const mockDb = {
      favorite: {
        findUnique: vi.fn().mockImplementation(async () => (favExists ? { id: 'fav-1' } : null)),
        create: vi.fn().mockImplementation(async () => {
          favExists = true;
          return { id: 'fav-1' };
        }),
        delete: vi.fn().mockImplementation(async () => {
          favExists = false;
          return { id: 'fav-1' };
        }),
      },
    } as unknown as PrismaClient;

    const service = new UserService(mockDb);
    expect(await service.toggleFavorite('u1', 'm1')).toBe(true);
    expect(await service.toggleFavorite('u1', 'm1')).toBe(false);
  });

  it('prevents duplicate ratings from the same user and recalculates average', async () => {
    let existingRating: { value: number } | null = null;
    const mockTx = {
      rating: {
        findUnique: vi.fn().mockImplementation(async () => existingRating),
        create: vi.fn().mockImplementation(async ({ data }) => {
          existingRating = { value: data.value };
          return existingRating;
        }),
        aggregate: vi.fn().mockResolvedValue({ _avg: { value: 4.5 }, _count: { value: 2 } }),
      },
      movie: {
        update: vi.fn().mockResolvedValue({}),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ ratingAverage: 4.5, ratingCount: 2 }),
      },
    };
    const mockDb = {
      $transaction: vi.fn().mockImplementation(async (cb) => cb(mockTx)),
    } as unknown as PrismaClient;

    const service = new MovieService(mockDb);
    const first = await service.rateMovie('u1', 'm1', 5);
    expect(first.created).toBe(true);
    expect(first.average).toBe(4.5);

    const second = await service.rateMovie('u1', 'm1', 1);
    expect(second.created).toBe(false);
    expect(second.existingValue).toBe(5);
    expect(mockTx.rating.create).toHaveBeenCalledTimes(1);
  });
});
