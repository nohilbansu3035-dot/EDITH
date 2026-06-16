import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '../../config/redis';
import { QUEUE_NAMES, QUEUE_CONCURRENCY } from '../../config/constants';
import { PaymentService } from '../../services/payment/PaymentService';
import { NotificationService } from '../../services/notification/NotificationService';
import { PaymentJobData } from '../../types/queue';
import { logger } from '../../utils/logger';

const paymentService = new PaymentService();
const notificationService = new NotificationService();

export function createPaymentWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAMES.PAYMENT,
    async (job: Job<PaymentJobData>) => {
      logger.info({ type: job.data.type, paymentId: job.data.paymentId }, 'Processing payment job');

      if (job.data.type === 'process' && job.data.amount) {
        await notificationService.paymentReceived(
          job.data.amount,
          'USD',
          job.data.invoiceId ?? 'N/A',
        );
      }

      return { processed: true, type: job.data.type };
    },
    {
      connection: createRedisConnection(),
      concurrency: QUEUE_CONCURRENCY[QUEUE_NAMES.PAYMENT],
    },
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Payment job failed');
  });

  return worker;
}
