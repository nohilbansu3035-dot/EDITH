import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '../../config/redis';
import { QUEUE_NAMES, QUEUE_CONCURRENCY } from '../../config/constants';
import { ValidationService } from '../../services/dropshipping/ValidationService';
import { ValidationJobData } from '../../types/queue';
import { logger } from '../../utils/logger';

const validationService = new ValidationService();

export function createValidationWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAMES.VALIDATION,
    async (job: Job<ValidationJobData>) => {
      logger.info({ productId: job.data.productId }, 'Running product validation');
      await validationService.startValidation(job.data.productId);
      return { productId: job.data.productId, completed: true };
    },
    {
      connection: createRedisConnection(),
      concurrency: QUEUE_CONCURRENCY[QUEUE_NAMES.VALIDATION],
    },
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Validation job failed');
  });

  return worker;
}
