/**
 * EDITH Desktop — Job Scheduler
 * Replaces BullMQ repeatable jobs with setInterval.
 * Runs background scans and optimizations on a timer.
 */

import { env } from '../config/env';
import { logger } from '../utils/logger';
import { getQueue, getQueues, closeAllQueues } from './inMemoryQueue';

// Keep interval handles so we can clear them on shutdown
const intervals: NodeJS.Timeout[] = [];

export function getSchedulerQueues() {
  return getQueues();
}

export async function setupRepeatingJobs(): Promise<void> {
  const scanIntervalMs  = env.JOB_SCAN_INTERVAL_HOURS  * 60 * 60 * 1000;
  const adOptIntervalMs = env.AD_OPTIMIZATION_INTERVAL_HOURS * 60 * 60 * 1000;

  // Freelance job scan every N hours
  const scanInterval = setInterval(async () => {
    const q = getQueue('scraping');
    await q.add('scan-freelance-jobs', { type: 'freelance', platforms: ['upwork', 'fiverr'] });
  }, scanIntervalMs);

  // Product scan every N hours
  const productInterval = setInterval(async () => {
    const q = getQueue('scraping');
    await q.add('scan-dropshipping-products', { type: 'dropshipping', sources: ['aliexpress', 'tiktok'] });
  }, scanIntervalMs);

  // Ad optimization every 6 hours
  const adInterval = setInterval(async () => {
    const q = getQueue('optimization');
    await q.add('optimize-ads', { type: 'ads' });
  }, adOptIntervalMs);

  intervals.push(scanInterval, productInterval, adInterval);

  logger.info({
    jobScanInterval:  `${env.JOB_SCAN_INTERVAL_HOURS}h`,
    adOptInterval:    `${env.AD_OPTIMIZATION_INTERVAL_HOURS}h`,
  }, '⏰ Repeating jobs scheduled (in-memory)');
}

export async function closeQueues(): Promise<void> {
  intervals.forEach(clearInterval);
  intervals.length = 0;
  await closeAllQueues();
  logger.info('All in-memory queues closed');
}

// Re-export for health controller
export { getQueues };
