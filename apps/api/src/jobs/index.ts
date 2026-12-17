import { logger } from '../utils/logger.js';

export function registerScheduledJobs(): void {
  // Background jobs (e.g., expiry alert scanner) will be registered in Phase 7.
  logger.debug('Background job registry initialized (no active foundation jobs)');
}
