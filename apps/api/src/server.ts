import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/database.js';
import { logger } from './utils/logger.js';
import { registerScheduledJobs } from './jobs/index.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  registerScheduledJobs();
  logger.info(
    { port: env.PORT, apiPrefix: env.API_PREFIX, corsOrigin: env.CORS_ORIGIN },
    'Pharmacy ERP API server started',
  );
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Shutting down API server gracefully');
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
