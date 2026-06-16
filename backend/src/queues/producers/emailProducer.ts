import { getQueue } from '../scheduler';
import { QUEUE_NAMES } from '../../config/constants';
import { EmailJobData } from '../../types/queue';

export async function enqueueEmail(data: EmailJobData): Promise<void> {
  const queue = getQueue(QUEUE_NAMES.EMAIL);
  await queue.add('send-email', data, {
    priority: data.type === 'invoice' ? 2 : 5,
    attempts: 3,
    backoff: { type: 'fixed', delay: 5000 },
  });
}

export async function enqueueInvoiceEmail(to: string, templateData: Record<string, unknown>): Promise<void> {
  return enqueueEmail({ type: 'invoice', to, templateData });
}

export async function enqueueDeliveryEmail(to: string, templateData: Record<string, unknown>): Promise<void> {
  return enqueueEmail({ type: 'delivery', to, templateData });
}

export async function enqueuePaymentReminderEmail(to: string, templateData: Record<string, unknown>): Promise<void> {
  return enqueueEmail({ type: 'payment-reminder', to, templateData });
}
