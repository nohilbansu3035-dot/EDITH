import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '../../config/redis';
import { QUEUE_NAMES, QUEUE_CONCURRENCY } from '../../config/constants';
import { OptimizerAgent } from '../../services/agents/OptimizerAgent';
import { NotificationService } from '../../services/notification/NotificationService';
import { OptimizationJobData } from '../../types/queue';
import { logger } from '../../utils/logger';

const optimizer = new OptimizerAgent();
const notificationService = new NotificationService();

export function createOptimizationWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAMES.OPTIMIZATION,
    async (job: Job<OptimizationJobData>) => {
      logger.info({ type: job.data.type, storeId: job.data.storeId }, 'Running ad optimization cycle');
      const start = Date.now();

      const result = await optimizer.execute({
        storeId: job.data.storeId,
        type: job.data.type,
      });

      const killed = (result.killed as number) ?? 0;
      const scaled = (result.scaled as number) ?? 0;

      if (killed > 0) {
        await notificationService.log(
          'ad_killed',
          `Optimization cycle killed ${killed} underperforming ads`,
          { killed, scaled, storeId: job.data.storeId },
        );
      }

      logger.info(
        { killed, scaled, durationMs: Date.now() - start },
        'Optimization cycle complete',
      );

      return result;
    },
    {
      connection: createRedisConnection(),
      concurrency: QUEUE_CONCURRENCY[QUEUE_NAMES.OPTIMIZATION],
    },
  );

  worker.on('completed', (job) => {
    logger.debug({ jobId: job.id }, 'Optimization job completed');
  });

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Optimization job failed');
  });

  return worker;
}
