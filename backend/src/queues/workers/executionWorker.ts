import { Worker, Job } from 'bullmq';
import { createRedisConnection } from '../../config/redis';
import { QUEUE_NAMES, QUEUE_CONCURRENCY } from '../../config/constants';
import { ExecutionService } from '../../services/freelance/ExecutionService';
import { ExecutionJobData } from '../../types/queue';
import { logger } from '../../utils/logger';

const executionService = new ExecutionService();

function createExecutionWorkerFor(queueName: string, concurrency: number): Worker {
  const worker = new Worker(
    queueName,
    async (job: Job<ExecutionJobData>) => {
      logger.info({ activeJobId: job.data.activeJobId, taskType: job.data.taskType }, 'Executing job');
      return await executionService.execute(job.data.activeJobId, job.data.taskType, job.data.input);
    },
    {
      connection: createRedisConnection(),
      concurrency,
    },
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, queueName, err }, 'Execution job failed');
  });

  return worker;
}

export function createContentWorker(): Worker {
  return createExecutionWorkerFor(QUEUE_NAMES.EXECUTION_CONTENT, QUEUE_CONCURRENCY[QUEUE_NAMES.EXECUTION_CONTENT]);
}

export function createDesignWorker(): Worker {
  return createExecutionWorkerFor(QUEUE_NAMES.EXECUTION_DESIGN, QUEUE_CONCURRENCY[QUEUE_NAMES.EXECUTION_DESIGN]);
}

export function createVideoWorker(): Worker {
  return createExecutionWorkerFor(QUEUE_NAMES.EXECUTION_VIDEO, QUEUE_CONCURRENCY[QUEUE_NAMES.EXECUTION_VIDEO]);
}
