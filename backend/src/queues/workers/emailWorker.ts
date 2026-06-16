import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '../../config/redis';
import { QUEUE_NAMES, QUEUE_CONCURRENCY } from '../../config/constants';
import { EmailService } from '../../services/email/EmailService';
import { EmailJobData } from '../../types/queue';
import { logger } from '../../utils/logger';

const emailService = new EmailService();

export function createEmailWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAMES.EMAIL,
    async (job: Job<EmailJobData>) => {
      logger.info({ to: job.data.to, type: job.data.type }, 'Sending email');

      const { type, to, templateData } = job.data;
      const d = templateData as Record<string, string>;

      switch (type) {
        case 'proposal':
          return emailService.sendProposalReady(to, {
            clientName: d.clientName,
            jobTitle: d.jobTitle,
            proposalLink: d.proposalLink,
          });
        case 'invoice':
          return emailService.sendInvoice(to, {
            clientName: d.clientName,
            invoiceNumber: d.invoiceNumber,
            total: d.total,
            dueDate: d.dueDate,
            paymentLink: d.paymentLink,
          });
        case 'delivery':
          return emailService.sendDelivery(to, {
            clientName: d.clientName,
            jobTitle: d.jobTitle,
            deliveryMessage: d.deliveryMessage,
            downloadLink: d.downloadLink,
          });
        case 'payment-received':
          return emailService.sendPaymentReceived(to, {
            clientName: d.clientName,
            amount: d.amount,
            invoiceNumber: d.invoiceNumber,
          });
        case 'payment-reminder':
          return emailService.sendPaymentReminder(to, {
            clientName: d.clientName,
            invoiceNumber: d.invoiceNumber,
            total: d.total,
            dueDate: d.dueDate,
            paymentLink: d.paymentLink,
          });
        default:
          throw new Error(`Unknown email type: ${type}`);
      }
    },
    {
      connection: createRedisConnection(),
      concurrency: QUEUE_CONCURRENCY[QUEUE_NAMES.EMAIL],
    },
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, to: job?.data?.to, err }, 'Email job failed');
  });

  return worker;
}
