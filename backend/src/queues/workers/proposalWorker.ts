import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '../../config/redis';
import { QUEUE_NAMES, QUEUE_CONCURRENCY } from '../../config/constants';
import { ProposalService } from '../../services/freelance/ProposalService';
import { NotificationService } from '../../services/notification/NotificationService';
import { ProposalJobData } from '../../types/queue';
import { logger } from '../../utils/logger';

const proposalService = new ProposalService();
const notificationService = new NotificationService();

export function createProposalWorker(): Worker {
  const worker = new Worker(
    QUEUE_NAMES.PROPOSALS,
    async (job: Job<ProposalJobData>) => {
      logger.info({ jobId: job.data.jobId }, 'Generating proposal');
      const proposal = await proposalService.generate(job.data.jobId, job.data.userId);
      await notificationService.proposalGenerated('Job', job.data.jobId);
      return { proposalId: proposal.id };
    },
    {
      connection: createRedisConnection(),
      concurrency: QUEUE_CONCURRENCY[QUEUE_NAMES.PROPOSALS],
    },
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'Proposal generation failed');
  });

  return worker;
}
