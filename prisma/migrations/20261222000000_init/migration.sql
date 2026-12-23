-- PLAYX KINO — Initial PostgreSQL Migration
-- Generated from prisma/schema.prisma

CREATE TYPE "Language" AS ENUM ('UZ', 'RU');
CREATE TYPE "AdminRole" AS ENUM ('OWNER', 'ADMIN', 'MODERATOR');
CREATE TYPE "MovieType" AS ENUM ('MOVIE', 'SERIES', 'CARTOON', 'DOCUMENTARY');
CREATE TYPE "DeliveryMode" AS ENUM ('DIRECT', 'CHANNEL_POST');
CREATE TYPE "ChannelType" AS ENUM ('PUBLIC', 'PRIVATE', 'REQUEST_JOIN');
CREATE TYPE "AdTargetType" AS ENUM ('ALL', 'LANGUAGE_UZ', 'LANGUAGE_RU', 'PREMIUM', 'FREE');
CREATE TYPE "AdStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'RUNNING', 'PAUSED', 'COMPLETED', 'STOPPED', 'FAILED');
CREATE TYPE "AdDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "username" TEXT,
    "firstName" TEXT,
    "lastName" TEXT,
    "language" "Language" NOT NULL DEFAULT 'UZ',
    "isBanned" BOOLEAN NOT NULL DEFAULT false,
    "banReason" TEXT,
    "isPremium" BOOLEAN NOT NULL DEFAULT false,
    "premiumExpiresAt" TIMESTAMP(3),
    "referralCode" TEXT NOT NULL,
    "referredById" TEXT,
    "referralPoints" INTEGER NOT NULL DEFAULT 0,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Admin" (
    "id" TEXT NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "username" TEXT,
    "fullName" TEXT,
    "role" "AdminRole" NOT NULL DEFAULT 'MODERATOR',
    "canManageMovies" BOOLEAN NOT NULL DEFAULT true,
    "canManageSeries" BOOLEAN NOT NULL DEFAULT true,
    "canManageChannels" BOOLEAN NOT NULL DEFAULT false,
    "canManageUsers" BOOLEAN NOT NULL DEFAULT false,
    "canBroadcast" BOOLEAN NOT NULL DEFAULT false,
    "canManagePremium" BOOLEAN NOT NULL DEFAULT false,
    "canManageAdmins" BOOLEAN NOT NULL DEFAULT false,
    "canViewStats" BOOLEAN NOT NULL DEFAULT true,
    "canManageSettings" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "addedByTelegramId" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Admin_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Genre" (
    "id" TEXT NOT NULL,
    "nameUz" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Genre_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Movie" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "altTitle" TEXT,
    "description" TEXT NOT NULL,
    "releaseYear" INTEGER NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'Unknown',
    "movieLanguage" TEXT NOT NULL DEFAULT 'O''zbek',
    "movieType" "MovieType" NOT NULL DEFAULT 'MOVIE',
    "deliveryMode" "DeliveryMode" NOT NULL DEFAULT 'DIRECT',
    "posterFileId" TEXT,
    "videoFileId" TEXT,
    "channelPostUrl" TEXT,
    "channelChatId" TEXT,
    "channelMsgId" INTEGER,
    "durationMinutes" INTEGER,
    "quality" TEXT DEFAULT 'HD',
    "ratingAverage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ratingCount" INTEGER NOT NULL DEFAULT 0,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "isPremiumOnly" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Movie_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MovieGenre" (
    "movieId" TEXT NOT NULL,
    "genreId" TEXT NOT NULL,
    CONSTRAINT "MovieGenre_pkey" PRIMARY KEY ("movieId","genreId")
);

CREATE TABLE "MoviePart" (
    "id" TEXT NOT NULL,
    "movieId" TEXT NOT NULL,
    "partNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "videoFileId" TEXT,
    "deliveryMode" "DeliveryMode" NOT NULL DEFAULT 'DIRECT',
    "channelPostUrl" TEXT,
    "durationMinutes" INTEGER,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MoviePart_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Series" (
    "id" TEXT NOT NULL,
    "movieId" TEXT NOT NULL,
    "totalSeasons" INTEGER NOT NULL DEFAULT 0,
    "totalEpisodes" INTEGER NOT NULL DEFAULT 0,
    "isOngoing" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Series_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Season" (
    "id" TEXT NOT NULL,
    "seriesId" TEXT NOT NULL,
    "seasonNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Season_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Episode" (
    "id" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "episodeNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "videoFileId" TEXT,
    "deliveryMode" "DeliveryMode" NOT NULL DEFAULT 'DIRECT',
    "channelPostUrl" TEXT,
    "durationMinutes" INTEGER,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Episode_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Channel" (
    "id" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "username" TEXT,
    "publicLink" TEXT,
    "inviteLink" TEXT,
    "channelType" "ChannelType" NOT NULL DEFAULT 'PUBLIC',
    "isMandatory" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "botIsAdmin" BOOLEAN NOT NULL DEFAULT false,
    "canInviteUsers" BOOLEAN NOT NULL DEFAULT false,
    "lastCheckedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "addedByTelegramId" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Channel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Favorite" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "movieId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Favorite_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Rating" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "movieId" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Rating_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MovieView" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "movieId" TEXT NOT NULL,
    "partId" TEXT,
    "episodeId" TEXT,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MovieView_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SearchHistory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "resultsCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SearchHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Referral" (
    "id" TEXT NOT NULL,
    "referrerId" TEXT NOT NULL,
    "referredUserId" TEXT NOT NULL,
    "rewardAmount" INTEGER NOT NULL DEFAULT 0,
    "isRewarded" BOOLEAN NOT NULL DEFAULT false,
    "rewardedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PremiumSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "grantedByTelegramId" BIGINT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PremiumSubscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Advertisement" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "messageText" TEXT NOT NULL,
    "mediaFileId" TEXT,
    "mediaType" TEXT,
    "buttonText" TEXT,
    "buttonUrl" TEXT,
    "targetType" "AdTargetType" NOT NULL DEFAULT 'ALL',
    "status" "AdStatus" NOT NULL DEFAULT 'DRAFT',
    "scheduledAt" TIMESTAMP(3),
    "totalTargets" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "stopRequested" BOOLEAN NOT NULL DEFAULT false,
    "createdByTelegramId" BIGINT NOT NULL,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Advertisement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdvertisementDelivery" (
    "id" TEXT NOT NULL,
    "advertisementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "AdDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "errorMessage" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdvertisementDelivery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BotSetting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "description" TEXT,
    "updatedByTelegramId" BIGINT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BotSetting_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdminActivity" (
    "id" TEXT NOT NULL,
    "adminId" TEXT,
    "adminTelegramId" BIGINT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdminActivity_pkey" PRIMARY KEY ("id")
);

-- Unique indexes
CREATE UNIQUE INDEX "User_telegramId_key" ON "User"("telegramId");
CREATE UNIQUE INDEX "User_referralCode_key" ON "User"("referralCode");
CREATE UNIQUE INDEX "Admin_telegramId_key" ON "Admin"("telegramId");
CREATE UNIQUE INDEX "Genre_nameUz_key" ON "Genre"("nameUz");
CREATE UNIQUE INDEX "Genre_slug_key" ON "Genre"("slug");
CREATE UNIQUE INDEX "Movie_code_key" ON "Movie"("code");
CREATE UNIQUE INDEX "MoviePart_movieId_partNumber_key" ON "MoviePart"("movieId", "partNumber");
CREATE UNIQUE INDEX "Series_movieId_key" ON "Series"("movieId");
CREATE UNIQUE INDEX "Season_seriesId_seasonNumber_key" ON "Season"("seriesId", "seasonNumber");
CREATE UNIQUE INDEX "Episode_seasonId_episodeNumber_key" ON "Episode"("seasonId", "episodeNumber");
CREATE UNIQUE INDEX "Channel_channelId_key" ON "Channel"("channelId");
CREATE UNIQUE INDEX "Favorite_userId_movieId_key" ON "Favorite"("userId", "movieId");
CREATE UNIQUE INDEX "Rating_userId_movieId_key" ON "Rating"("userId", "movieId");
CREATE UNIQUE INDEX "Referral_referredUserId_key" ON "Referral"("referredUserId");
CREATE UNIQUE INDEX "AdvertisementDelivery_advertisementId_userId_key" ON "AdvertisementDelivery"("advertisementId", "userId");
CREATE UNIQUE INDEX "BotSetting_key_key" ON "BotSetting"("key");

-- Performance indexes
CREATE INDEX "User_telegramId_idx" ON "User"("telegramId");
CREATE INDEX "User_username_idx" ON "User"("username");
CREATE INDEX "User_language_idx" ON "User"("language");
CREATE INDEX "User_isBanned_idx" ON "User"("isBanned");
CREATE INDEX "User_isPremium_premiumExpiresAt_idx" ON "User"("isPremium", "premiumExpiresAt");
CREATE INDEX "User_createdAt_idx" ON "User"("createdAt");
CREATE INDEX "Admin_telegramId_idx" ON "Admin"("telegramId");
CREATE INDEX "Admin_role_isActive_idx" ON "Admin"("role", "isActive");
CREATE INDEX "Genre_slug_idx" ON "Genre"("slug");
CREATE INDEX "Genre_isActive_idx" ON "Genre"("isActive");
CREATE INDEX "Movie_code_idx" ON "Movie"("code");
CREATE INDEX "Movie_title_idx" ON "Movie"("title");
CREATE INDEX "Movie_altTitle_idx" ON "Movie"("altTitle");
CREATE INDEX "Movie_releaseYear_idx" ON "Movie"("releaseYear");
CREATE INDEX "Movie_movieType_isActive_idx" ON "Movie"("movieType", "isActive");
CREATE INDEX "Movie_ratingAverage_idx" ON "Movie"("ratingAverage");
CREATE INDEX "Movie_viewCount_idx" ON "Movie"("viewCount");
CREATE INDEX "Movie_createdAt_idx" ON "Movie"("createdAt");
CREATE INDEX "MovieGenre_genreId_idx" ON "MovieGenre"("genreId");
CREATE INDEX "MoviePart_movieId_isActive_idx" ON "MoviePart"("movieId", "isActive");
CREATE INDEX "Season_seriesId_idx" ON "Season"("seriesId");
CREATE INDEX "Episode_seasonId_isActive_idx" ON "Episode"("seasonId", "isActive");
CREATE INDEX "Channel_isActive_isMandatory_sortOrder_idx" ON "Channel"("isActive", "isMandatory", "sortOrder");
CREATE INDEX "Favorite_userId_createdAt_idx" ON "Favorite"("userId", "createdAt");
CREATE INDEX "Favorite_movieId_idx" ON "Favorite"("movieId");
CREATE INDEX "Rating_movieId_idx" ON "Rating"("movieId");
CREATE INDEX "MovieView_movieId_viewedAt_idx" ON "MovieView"("movieId", "viewedAt");
CREATE INDEX "MovieView_userId_viewedAt_idx" ON "MovieView"("userId", "viewedAt");
CREATE INDEX "SearchHistory_userId_createdAt_idx" ON "SearchHistory"("userId", "createdAt");
CREATE INDEX "SearchHistory_query_idx" ON "SearchHistory"("query");
CREATE INDEX "Referral_referrerId_createdAt_idx" ON "Referral"("referrerId", "createdAt");
CREATE INDEX "PremiumSubscription_userId_isActive_idx" ON "PremiumSubscription"("userId", "isActive");
CREATE INDEX "PremiumSubscription_isActive_expiresAt_idx" ON "PremiumSubscription"("isActive", "expiresAt");
CREATE INDEX "Advertisement_status_scheduledAt_idx" ON "Advertisement"("status", "scheduledAt");
CREATE INDEX "Advertisement_createdAt_idx" ON "Advertisement"("createdAt");
CREATE INDEX "AdvertisementDelivery_advertisementId_status_idx" ON "AdvertisementDelivery"("advertisementId", "status");
CREATE INDEX "AdminActivity_adminTelegramId_createdAt_idx" ON "AdminActivity"("adminTelegramId", "createdAt");
CREATE INDEX "AdminActivity_action_createdAt_idx" ON "AdminActivity"("action", "createdAt");

-- Foreign keys
ALTER TABLE "User" ADD CONSTRAINT "User_referredById_fkey" FOREIGN KEY ("referredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MovieGenre" ADD CONSTRAINT "MovieGenre_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MovieGenre" ADD CONSTRAINT "MovieGenre_genreId_fkey" FOREIGN KEY ("genreId") REFERENCES "Genre"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MoviePart" ADD CONSTRAINT "MoviePart_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Series" ADD CONSTRAINT "Series_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Season" ADD CONSTRAINT "Season_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Episode" ADD CONSTRAINT "Episode_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Favorite" ADD CONSTRAINT "Favorite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Favorite" ADD CONSTRAINT "Favorite_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MovieView" ADD CONSTRAINT "MovieView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MovieView" ADD CONSTRAINT "MovieView_movieId_fkey" FOREIGN KEY ("movieId") REFERENCES "Movie"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MovieView" ADD CONSTRAINT "MovieView_partId_fkey" FOREIGN KEY ("partId") REFERENCES "MoviePart"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MovieView" ADD CONSTRAINT "MovieView_episodeId_fkey" FOREIGN KEY ("episodeId") REFERENCES "Episode"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SearchHistory" ADD CONSTRAINT "SearchHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_referredUserId_fkey" FOREIGN KEY ("referredUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PremiumSubscription" ADD CONSTRAINT "PremiumSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AdvertisementDelivery" ADD CONSTRAINT "AdvertisementDelivery_advertisementId_fkey" FOREIGN KEY ("advertisementId") REFERENCES "Advertisement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AdvertisementDelivery" ADD CONSTRAINT "AdvertisementDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AdminActivity" ADD CONSTRAINT "AdminActivity_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
