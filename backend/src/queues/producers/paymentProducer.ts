import { getQueue } from '../scheduler';
import { QUEUE_NAMES } from '../../config/constants';
import { PaymentJobData } from '../../types/queue';

export async function enqueuePaymentProcessing(data: PaymentJobData): Promise<void> {
  const queue = getQueue(QUEUE_NAMES.PAYMENT);
  await queue.add('process-payment', data, {
    priority: 1, // Highest priority
    attempts: 5,
    backoff: { type: 'exponential', delay: 1000 },
  });
}

export async function enqueuePayoutProcessing(data: PaymentJobData): Promise<void> {
  const queue = getQueue(QUEUE_NAMES.PAYMENT);
  await queue.add('process-payout', data, {
    priority: 2,
    attempts: 3,
  });
}
