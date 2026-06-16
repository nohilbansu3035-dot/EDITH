import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '../../config/redis';
import { QUEUE_NAMES, QUEUE_CONCURRENCY } from '../../config/constants';
import { JobDiscoveryService } from '../../services/freelance/JobDiscoveryService';
import { ProductDiscoveryService } from '../../services/dropshipping/ProductDiscoveryService';
import { NotificationService } from '../../services/notification/NotificationService';
import { ScrapingJobData } from '../../types/queue';
import { logger } from '../../utils/logger';

const jobDiscovery = new JobDiscoveryService();
const productDiscovery = new ProductDiscoveryService();
const notificationService = new NotificationService();

export function createScrapingWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAMES.SCRAPING,
    async (job: Job<ScrapingJobData>) => {
      logger.info({ jobName: job.name, type: job.data.type }, 'Scraping job started');
      const start = Date.now();

      if (job.data.type === 'freelance') {
        const result = await jobDiscovery.scan({
          platforms: job.data.platforms,
        });
        if (result.newJobs > 0) {
          await notificationService.jobFound(result.newJobs, job.data.platforms?.join(', ') ?? 'all');
        }
        logger.info({ newJobs: result.newJobs, durationMs: Date.now() - start }, 'Freelance scan complete');
        return result;
      }

      if (job.data.type === 'dropshipping') {
        const result = await productDiscovery.scan({
          sources: job.data.options?.sources as string[] | undefined,
        });
        logger.info({ newProducts: result.newProducts, durationMs: Date.now() - start }, 'Product scan complete');
        return result;
      }

      throw new Error(`Unknown scraping type: ${job.data.type}`);
    },
    {
      connection: createRedisConnection(),
      concurrency: QUEUE_CONCURRENCY[QUEUE_NAMES.SCRAPING],
    },
  );

  worker.on('completed', (job) => {
    logger.debug({ jobId: job.id, name: job.name }, 'Scraping job completed');
  });

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Scraping job failed');
  });

  return worker;
}
