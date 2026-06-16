import { Worker } from 'bullmq';
import { createScrapingWorker } from './scrapingWorker';
import { createProposalWorker } from './proposalWorker';
import { createContentWorker, createDesignWorker, createVideoWorker } from './executionWorker';
import { createValidationWorker } from './validationWorker';
import { createAdWorker } from './adWorker';
import { createOptimizationWorker } from './optimizationWorker';
import { createAnalyticsWorker } from './analyticsWorker';
import { createEmailWorker } from './emailWorker';
import { createPaymentWorker } from './paymentWorker';
import { logger } from '../../utils/logger';

let workers: Worker[] = [];

export async function startAllWorkers(): Promise<void> {
  workers = [
    createScrapingWorker(),
    createProposalWorker(),
    createContentWorker(),
    createDesignWorker(),
    createVideoWorker(),
    createValidationWorker(),
    createAdWorker(),
    createOptimizationWorker(),
    createAnalyticsWorker(),
    createEmailWorker(),
    createPaymentWorker(),
  ];

  logger.info({ count: workers.length }, '✅ All BullMQ workers started');
}

export async function stopAllWorkers(): Promise<void> {
  await Promise.all(workers.map((w) => w.close()));
  workers = [];
  logger.info('All workers stopped');
}
