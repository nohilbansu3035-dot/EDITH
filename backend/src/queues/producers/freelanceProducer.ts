import { getQueue } from '../scheduler';
import { QUEUE_NAMES } from '../../config/constants';
import { ScrapingJobData, ProposalJobData, ExecutionJobData } from '../../types/queue';

export async function enqueueFreelanceScan(data: ScrapingJobData): Promise<void> {
  const queue = getQueue(QUEUE_NAMES.SCRAPING);
  await queue.add('freelance-scan', data, { priority: 5 });
}

export async function enqueueProposalGeneration(data: ProposalJobData): Promise<void> {
  const queue = getQueue(QUEUE_NAMES.PROPOSALS);
  await queue.add('generate-proposal', data, {
    jobId: `proposal-${data.jobId}`,
    priority: 3,
  });
}

export async function enqueueJobExecution(data: ExecutionJobData): Promise<void> {
  const queueName =
    data.taskType === 'video'
      ? QUEUE_NAMES.EXECUTION_VIDEO
      : data.taskType === 'design'
        ? QUEUE_NAMES.EXECUTION_DESIGN
        : QUEUE_NAMES.EXECUTION_CONTENT;

  const queue = getQueue(queueName);
  await queue.add('execute-job', data, {
    jobId: `exec-${data.activeJobId}`,
    priority: 2,
  });
}
