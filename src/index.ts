import crypto from 'crypto';
import express from 'express';
import { getConfig } from './config/env.js';
import { checkDatabaseHealth, connectDatabase, disconnectDatabase } from './database/prisma.js';
import { createBot } from './bot.js';
import { broadcastService } from './services/broadcast.service.js';
import { userService } from './services/user.service.js';
import { logger } from './utils/logger.js';

let pollingStarted = false;

async function startServer(): Promise<void> {
  const config = getConfig();

  logger.info('app.starting', {
    mode: config.botMode,
    nodeEnv: config.nodeEnv,
    botUsername: config.botUsername,
    port: config.port,
  });

  await connectDatabase();

  const bot = createBot(config);
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', async (_req, res) => {
    const dbOk = await checkDatabaseHealth();
    res.status(dbOk ? 200 : 503).json({
      service: 'PLAYX KINO Bot',
      status: dbOk ? 'ok' : 'degraded',
      database: dbOk ? 'connected' : 'unavailable',
      mode: config.botMode,
      uptime: Math.floor(process.uptime()),
    });
  });

  app.get('/', (_req, res) => {
    res.status(200).json({
      name: 'PLAYX KINO Telegram Bot',
      status: 'running',
      interface: 'Telegram only',
    });
  });

  // Periodic maintenance: expire outdated premium subscriptions & run scheduled broadcasts
  const maintenanceTimer = setInterval(() => {
    void userService.expireOutdatedPremium().catch((err) => {
      logger.error('maintenance.premium_expire_failed', { error: err });
    });
  }, 5 * 60_000);
  maintenanceTimer.unref();

  broadcastService.startScheduler(bot.telegram, 60_000);

  if (config.botMode === 'webhook') {
    const webhookPath = '/telegram/webhook';
    const expectedSecret = config.webhookSecret;

    app.post(webhookPath, async (req, res) => {
      if (expectedSecret) {
        const provided = req.header('x-telegram-bot-api-secret-token') ?? '';
        const a = Buffer.from(provided);
        const b = Buffer.from(expectedSecret);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          logger.warn('webhook.invalid_secret');
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }
      }

      try {
        await bot.handleUpdate(req.body, res);
        if (!res.headersSent) {
          res.status(200).send('OK');
        }
      } catch (err) {
        logger.error('webhook.update_error', { error: err });
        if (!res.headersSent) {
          res.status(500).send('Error');
        }
      }
    });

    const targetUrl = `${config.webhookUrl!.replace(/\/$/, '')}${webhookPath}`;
    await bot.telegram.setWebhook(targetUrl, {
      secret_token: expectedSecret,
      drop_pending_updates: true,
    });
    logger.info('bot.webhook_registered', { url: targetUrl });
  } else {
    if (pollingStarted) {
      logger.warn('bot.polling_already_started');
    } else {
      pollingStarted = true;
      await bot.telegram.deleteWebhook({ drop_pending_updates: false });
      void bot.launch({ dropPendingUpdates: true }).then(() => {
        logger.info('bot.polling_started');
      });
    }
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    logger.info('http.listening', { port: config.port });
  });

  const shutdown = async (signal: string) => {
    logger.info('app.shutdown', { signal });
    clearInterval(maintenanceTimer);
    broadcastService.stopScheduler();
    try {
      bot.stop(signal);
    } catch {
      // Bot might not be polling
    }
    server.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch(async (error) => {
  logger.error('app.fatal_startup_error', { error });
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});
