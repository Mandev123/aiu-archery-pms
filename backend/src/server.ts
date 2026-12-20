import { createApp } from './app.js';
import { config } from './config/env.js';
import { logger } from './config/logger.js';
import { getPrimaryDataStore } from './repositories/factory.js';
import { startBackgroundSyncWorker, stopBackgroundSyncWorker } from './sync/syncEngine.js';

async function main(): Promise<void> {
  // Initialize database adapter & run migrations
  const store = getPrimaryDataStore();
  logger.info(
    {
      adapter: store.adapterName,
      deploymentMode: config.deploymentMode,
      allocationAuthority: config.allocationAuthority,
      timezone: config.timezone,
    },
    'AIU-PMS data store initialized'
  );

  const app = createApp(config.frontendDir);
  const server = app.listen(config.port, config.host, () => {
    logger.info({ host: config.host, port: config.port }, 'AIU-PMS backend listening');
  });

  startBackgroundSyncWorker();

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Shutting down AIU-PMS backend');
    stopBackgroundSyncWorker();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error({ err }, 'Fatal error starting AIU-PMS backend');
  process.exit(1);
});
