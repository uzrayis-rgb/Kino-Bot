# 🎬 PLAYX KINO — Telegram Movie Bot

A brand-new, independent, production-ready Telegram movie bot built with **Node.js**, **TypeScript**, **Telegraf**, **PostgreSQL**, **Prisma ORM**, and **Zod**.

> **Important:** PLAYX KINO runs **100% inside Telegram**. There is no Telegram Mini App, no external movie website, and no external admin dashboard.

---

## ✨ Key Features

- **Dark Cinematic Uzbek & Russian Experience** (`uz` default, `ru` full translation stored in PostgreSQL)
- **Full Movie Catalog**: Movies, Series (Seasons & Episodes), Cartoons, Documentaries, Multi-Part Movies
- **Telegram `file_id` Video Delivery**: No large video files stored on Render disk
- **Two Delivery Modes** per movie/part/episode:
  - **Mode A (`DIRECT`)**: Send video directly inside Telegram
  - **Mode B (`CHANNEL_POST`)**: Show movie card with button linking to the channel post
- **Mandatory Subscription Enforcement**: Public, Private & Request-to-Join channels validated via Telegram Bot API (`getChat` & `getChatMember`)
- **Complete In-Telegram Admin Panel** (`/admin`): RBAC (`OWNER`, `ADMIN`, `MODERATOR`), movie/series/channel/user/premium/admin/settings management, CSV export, rate-limited advertising broadcasts with targeting & scheduling
- **User Features**: Code/title/genre/year search with pagination, favorites, duplicate-safe 1–5 star ratings, Top Movies, personal profile, search history, anti-abuse referral system
- **Render Ready**: `render.yaml`, polling & webhook modes, secret-verified webhook endpoint, `/health` check, Prisma migrations

---

## 📁 Project Structure

```text
src/
├── index.ts                      # Entry point (polling / webhook / health check)
├── bot.ts                        # Telegraf bot composition
├── config/env.ts                 # Zod-validated environment configuration
├── database/prisma.ts            # Prisma ORM singleton & health helpers
├── handlers/
│   ├── start.ts                  # /start, referrals & deep links
│   ├── user.ts                   # Shared helpers & wizard state
│   ├── movies.ts                 # Search, catalog, delivery (Mode A/B), ratings
│   ├── favorites.ts              # Favorites list & toggle
│   ├── profile.ts                # Profile & search history
│   ├── admin.ts                  # Full Telegram admin panel
│   ├── subscription.ts           # Mandatory subscription checks
│   ├── referral.ts               # Referral links & stats
│   └── language.ts               # Uzbek / Russian switcher
├── services/
│   ├── movie.service.ts
│   ├── user.service.ts
│   ├── channel.service.ts
│   ├── subscription.service.ts
│   ├── referral.service.ts
│   ├── statistics.service.ts
│   └── broadcast.service.ts
├── middleware/
│   ├── admin.middleware.ts       # RBAC & activity audit logging
│   ├── language.middleware.ts    # User registration, i18n, ban & rate limit
│   └── error.middleware.ts       # Centralized error handler
├── keyboards/
│   ├── user.keyboard.ts
│   └── admin.keyboard.ts
├── locales/
│   ├── uz.json
│   └── ru.json
└── utils/
    ├── logger.ts                 # Structured JSON logger with secret redaction
    └── validators.ts             # Zod schemas, HTML escaping & rate limiter
prisma/
├── schema.prisma                 # 19 PostgreSQL models + enums + indexes
└── migrations/                   # Initial SQL migration
tests/
├── bot.test.ts
├── movie.test.ts
└── subscription.test.ts
render.yaml
.env.example
```

---

## ⚙️ Environment Variables

Copy `.env.example` to `.env` and fill in your values:

| Variable | Required | Description |
| --- | --- | --- |
| `BOT_TOKEN` | Yes | Token from `@BotFather` |
| `BOT_USERNAME` | Yes | Bot username (without `@`) |
| `DATABASE_URL` | Yes | PostgreSQL connection URL |
| `ADMIN_IDS` | Yes | Comma-separated numeric Telegram user IDs of Owners |
| `BOT_MODE` | Yes | `polling` (local dev) or `webhook` (Render prod) |
| `WEBHOOK_URL` | Webhook only | Public Render HTTPS URL (e.g. `https://playx-kino-bot.onrender.com`) |
| `WEBHOOK_SECRET` | Recommended | Random secret (16+ chars) checked on every webhook call |
| `REFERRAL_REWARD` | Optional | Default referral points per friend (default `10`) |
| `NODE_ENV` | Optional | `development`, `test`, or `production` |

---

## 🚀 GitHub & Render Deployment (Background Worker)

1. Create a **new GitHub repository** and push this codebase.
2. In [Render](https://render.com), click **New → Blueprint** and connect the repository.
3. Render automatically reads `render.yaml` and provisions:
   - `playx-kino-db` (PostgreSQL)
   - `playx-kino-bot` (Node.js **Background Worker**, `BOT_MODE=polling` — no HTTP port required)
4. Set the secret environment variables in Render Dashboard:
   - `BOT_TOKEN`
   - `BOT_USERNAME`
   - `ADMIN_IDS`
5. Deploy! Render runs:
   - Build: `npm install --include=dev && npx prisma generate && npm run bot:build`
   - Pre-deploy: `npx prisma migrate deploy`
   - Start: `npm run bot:start`

> Because this is a **Background Worker** using Telegram long polling, Render does not scan for an HTTP port. A PostgreSQL advisory lock guarantees only **one** polling instance runs at a time. (Webhook mode remains available if you explicitly set `BOT_MODE=webhook` and `WEBHOOK_URL` on a Web Service.)

---

## 🧪 Testing

Run automated tests (uses mocked Prisma & Telegram Bot API responses):

```bash
npm test
npm run bot:build
```

### What Requires Real Telegram / PostgreSQL Credentials
- Live polling or webhook delivery with Telegram servers (`BOT_TOKEN`, `WEBHOOK_URL`)
- Real `getChat` / `getChatMember` channel checks and invite link creation
- Real video/poster `file_id` uploads and broadcast delivery
- Running `npx prisma migrate deploy` against a live PostgreSQL instance (`DATABASE_URL`)

---

## 🛡️ Admin Usage Guide

1. Add your numeric Telegram ID to `ADMIN_IDS`.
2. Open your bot in Telegram and send `/admin` (or tap **🛡️ Admin panel** on `/start`).
3. **Add a channel**: First promote the bot to **Administrator** in the target channel, then open **Channels → Add channel** and send `-100...`, `@username`, or `https://t.me/...`.
4. **Add a movie**: Open **Movies → Add movie** and follow the 10-step wizard (code, title, description, year, country/genres, language/quality, optional poster, Delivery Mode A/B, video upload or channel post URL, premium flag).
5. **Broadcasts**: Open **Advertising → New ad** to preview messages, target audiences (`ALL`, `LANGUAGE_UZ`, `LANGUAGE_RU`, `PREMIUM`, `FREE`), track sent/failed counts, and stop active campaigns anytime.
6. **Premium & Roles**: Use **Premium** to activate/deactivate timed subscriptions and **Admins** to grant `OWNER`, `ADMIN`, or `MODERATOR` access.
