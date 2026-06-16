import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '../../config/redis';
import { DropshippingAnalyticsService } from '../../services/dropshipping/AnalyticsService';
import { PaymentService } from '../../services/payment/PaymentService';
import { CrossLearningService } from '../../services/intelligence/CrossLearningService';
import { logger } from '../../utils/logger';

const ANALYTICS_QUEUE = 'analytics';

interface AnalyticsJobData {
  type: 'aggregate' | 'cross-learn' | 'report';
  period?: string;
  storeId?: string;
}

const dsAnalytics = new DropshippingAnalyticsService();
const paymentService = new PaymentService();
const crossLearning = new CrossLearningService();

export function createAnalyticsWorker(): Worker {
  const worker = new Worker(
    ANALYTICS_QUEUE,
    async (job: Job<AnalyticsJobData>) => {
      logger.info({ type: job.data.type }, 'Analytics job started');
      const start = Date.now();

      switch (job.data.type) {
        case 'aggregate': {
          const [dsOverview, earnings] = await Promise.all([
            dsAnalytics.getOverview(),
            paymentService.getEarnings(job.data.period ?? '30d'),
          ]);
          logger.info({ durationMs: Date.now() - start }, 'Analytics aggregation complete');
          return { dsOverview, earnings };
        }

        case 'cross-learn': {
          const insights = await crossLearning.getInsights();
          logger.info({ durationMs: Date.now() - start }, 'Cross-learning complete');
          return insights;
        }

        case 'report': {
          const [dsOverview, earnings] = await Promise.all([
            dsAnalytics.getOverview(),
            paymentService.getEarnings(job.data.period ?? '30d'),
          ]);
          return {
            generatedAt: new Date().toISOString(),
            period: job.data.period ?? '30d',
            earnings,
            dropshipping: dsOverview,
          };
        }

        default:
          throw new Error(`Unknown analytics job type: ${job.data.type}`);
      }
    },
    {
      connection: createRedisConnection(),
      concurrency: 1,
    },
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Analytics job failed');
  });

  return worker;
}
