import { Queue, QueueOptions } from 'bullmq';
import { createRedisConnection } from '../config/redis';
import { QUEUE_NAMES } from '../config/constants';
import { env } from '../config/env';
import { logger } from '../utils/logger';

const connection = createRedisConnection();

const defaultQueueOptions: QueueOptions = {
  connection,
  defaultJobOptions: {
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 50 },
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
  },
};

// Create all queues
const queueInstances: Record<string, Queue> = {};

function createQueue(name: string): Queue {
  if (!queueInstances[name]) {
    queueInstances[name] = new Queue(name, defaultQueueOptions);
  }
  return queueInstances[name];
}

export function getQueues(): Record<string, Queue> {
  for (const name of Object.values(QUEUE_NAMES)) {
    createQueue(name);
  }
  return queueInstances;
}

export function getQueue(name: string): Queue {
  return createQueue(name);
}

export async function setupRepeatingJobs(): Promise<void> {
  const scrapingQueue = getQueue(QUEUE_NAMES.SCRAPING);
  const optimizationQueue = getQueue(QUEUE_NAMES.OPTIMIZATION);

  // Remove old repeatable jobs first
  try {
    const existingScraping = await scrapingQueue.getRepeatableJobs();
    for (const job of existingScraping) {
      await scrapingQueue.removeRepeatableByKey(job.key);
    }
    const existingOpt = await optimizationQueue.getRepeatableJobs();
    for (const job of existingOpt) {
      await optimizationQueue.removeRepeatableByKey(job.key);
    }
  } catch {
    // Ignore cleanup errors
  }

  // Freelance job scan every N hours
  await scrapingQueue.add(
    'scan-freelance-jobs',
    { type: 'freelance', platforms: ['upwork', 'fiverr', 'toptal', 'contra', 'peopleperhour', 'freelancer'] },
    {
      repeat: { every: env.JOB_SCAN_INTERVAL_HOURS * 60 * 60 * 1000 },
      jobId: 'recurring-freelance-scan',
    },
  );

  // Product scan every N hours
  await scrapingQueue.add(
    'scan-dropshipping-products',
    { type: 'dropshipping', sources: ['aliexpress', 'tiktok'] },
    {
      repeat: { every: env.JOB_SCAN_INTERVAL_HOURS * 60 * 60 * 1000 },
      jobId: 'recurring-product-scan',
    },
  );

  // Ad optimization every 6 hours
  await optimizationQueue.add(
    'optimize-ads',
    { type: 'ads' },
    {
      repeat: { every: env.AD_OPTIMIZATION_INTERVAL_HOURS * 60 * 60 * 1000 },
      jobId: 'recurring-ad-optimization',
    },
  );

  logger.info(
    {
      jobScanInterval: `${env.JOB_SCAN_INTERVAL_HOURS}h`,
      adOptInterval: `${env.AD_OPTIMIZATION_INTERVAL_HOURS}h`,
    },
    'Repeating jobs scheduled',
  );
}

export async function closeQueues(): Promise<void> {
  for (const queue of Object.values(queueInstances)) {
    await queue.close();
  }
  await connection.quit();
  logger.info('All queues closed');
}
