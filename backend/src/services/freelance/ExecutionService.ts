import { eq } from 'drizzle-orm';
import { getDatabase } from '../../config/database';
import { activeFreelanceJobs } from '../../db/schema/freelance';
import { agentLogs } from '../../db/schema/logs';
import { AppError } from '../../middleware/errorHandler';
import { logger } from '../../utils/logger';
import { ContentAgent } from '../agents/ContentAgent';
import { WebDevAgent } from '../agents/WebDevAgent';
import { GraphicDesignAgent } from '../agents/GraphicDesignAgent';
import { DataAgent } from '../agents/DataAgent';
import { SEOAgent } from '../agents/SEOAgent';

const AGENT_MAP: Record<string, { execute: (input: Record<string, unknown>) => Promise<Record<string, unknown>> }> = {
  content: new ContentAgent(),
  'web-dev': new WebDevAgent(),
  design: new GraphicDesignAgent(),
  data: new DataAgent(),
  seo: new SEOAgent(),
};

export class ExecutionService {
  private readonly db = getDatabase();

  async execute(activeJobId: string, taskType: string, input: Record<string, unknown>): Promise<Record<string, unknown>> {
    const [activeJob] = await this.db
      .select()
      .from(activeFreelanceJobs)
      .where(eq(activeFreelanceJobs.id, activeJobId))
      .limit(1);

    if (!activeJob) throw new AppError(404, 'ACTIVE_JOB_NOT_FOUND', 'Active job not found');

    const agent = AGENT_MAP[taskType];
    if (!agent) throw new AppError(400, 'UNKNOWN_TASK_TYPE', `Unknown task type: ${taskType}`);

    logger.info({ activeJobId, taskType }, 'Starting job execution');
    const startTime = Date.now();

    try {
      const result = await agent.execute(input);

      // Update job column to qc_review
      await this.db
        .update(activeFreelanceJobs)
        .set({ column: 'qc_review', updatedAt: new Date() })
        .where(eq(activeFreelanceJobs.id, activeJobId));

      // Log
      await this.db.insert(agentLogs).values({
        userId: activeJob.userId,
        agentName: taskType,
        action: 'execute',
        input,
        output: result,
        durationMs: Date.now() - startTime,
      });

      return result;
    } catch (err) {
      logger.error({ err, activeJobId, taskType }, 'Execution failed');
      throw err;
    }
  }
}
