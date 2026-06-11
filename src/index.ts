import { createApp } from './app';
import { config } from './config';
import { checkDbConnection } from './db/pool';
import { logger } from './utils/logger';

async function bootstrap(): Promise<void> {
  try {
    await checkDbConnection();
  } catch (err) {
    logger.warn('PostgreSQL unavailable — starting without DB (routes will return 503)', { error: (err as Error).message });
  }

  const app = createApp();

  const server = app.listen(config.port, () => {
    logger.info(`Travel Experiences API running`, {
      port: config.port,
      env: config.env,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully`);
    server.close(() => {
      logger.info('HTTP server closed');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  logger.error('Failed to start server', { error: err.message });
  process.exit(1);
});
