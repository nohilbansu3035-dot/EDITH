import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '../../config/redis';
import { QUEUE_NAMES, QUEUE_CONCURRENCY } from '../../config/constants';
import { AdGenerationService } from '../../services/dropshipping/AdGenerationService';
import { AdsJobData } from '../../types/queue';
import { logger } from '../../utils/logger';

const adService = new AdGenerationService();

export function createAdWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAMES.ADS_GENERATION,
    async (job: Job<AdsJobData>) => {
      logger.info({ storeId: job.data.storeId }, 'Generating ads');
      return await adService.generateAds(job.data.storeId, {
        platforms: job.data.platforms,
        budget: job.data.budget,
        creativeTypes: job.data.creativeTypes,
      });
    },
    {
      connection: createRedisConnection(),
      concurrency: QUEUE_CONCURRENCY[QUEUE_NAMES.ADS_GENERATION],
    },
  );

  worker.on('completed', (job) => {
    logger.debug({ jobId: job.id }, 'Ad generation job completed');
  });

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Ad generation failed');
  });

  return worker;
}
