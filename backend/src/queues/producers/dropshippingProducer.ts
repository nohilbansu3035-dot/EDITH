import { getQueue } from '../scheduler';
import { QUEUE_NAMES } from '../../config/constants';
import { ScrapingJobData, ValidationJobData, AdsJobData, OptimizationJobData } from '../../types/queue';

export async function enqueueProductScan(data: ScrapingJobData): Promise<void> {
  const queue = getQueue(QUEUE_NAMES.SCRAPING);
  await queue.add('product-scan', data, { priority: 5 });
}

export async function enqueueProductValidation(data: ValidationJobData): Promise<void> {
  const queue = getQueue(QUEUE_NAMES.VALIDATION);
  await queue.add('validate-product', data, {
    jobId: `validation-${data.productId}`,
    priority: 3,
  });
}

export async function enqueueAdGeneration(data: AdsJobData): Promise<void> {
  const queue = getQueue(QUEUE_NAMES.ADS_GENERATION);
  await queue.add('generate-ads', data, {
    jobId: `ads-${data.storeId}`,
    priority: 3,
  });
}

export async function enqueueOptimization(data: OptimizationJobData): Promise<void> {
  const queue = getQueue(QUEUE_NAMES.OPTIMIZATION);
  await queue.add('optimize', data, { priority: 5 });
}
