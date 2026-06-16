import { eq } from 'drizzle-orm';
import { getDatabase } from '../../config/database';
import { activeFreelanceJobs, freelanceDeliveries } from '../../db/schema/freelance';
import { AppError } from '../../middleware/errorHandler';
import { getLLMClient } from '../../utils/llmClient';

export class DeliveryService {
  private readonly db = getDatabase();
  private readonly llm = getLLMClient();

  async deliver(
    activeJobId: string,
    files: Array<{ fileId: string; filename: string; url: string }>,
    deliveryMessage?: string,
  ): Promise<typeof freelanceDeliveries.$inferSelect> {
    const [activeJob] = await this.db
      .select()
      .from(activeFreelanceJobs)
      .where(eq(activeFreelanceJobs.id, activeJobId))
      .limit(1);

    if (!activeJob) throw new AppError(404, 'ACTIVE_JOB_NOT_FOUND', 'Active job not found');
    if (activeJob.column !== 'ready_to_deliver') {
      throw new AppError(400, 'NOT_READY', 'Job is not in ready_to_deliver state');
    }

    // Generate delivery message if not provided
    let message = deliveryMessage;
    if (!message) {
      message = await this.generateDeliveryMessage(activeJob);
    }

    const [delivery] = await this.db
      .insert(freelanceDeliveries)
      .values({
        activeJobId,
        files,
        deliveryMessage: message,
        revisionCount: 0,
      })
      .returning();

    // Update active job with delivery info
    await this.db
      .update(activeFreelanceJobs)
      .set({
        deliveryFiles: files as unknown as Record<string, unknown>[],
        deliveryMessage: message,
        updatedAt: new Date(),
      })
      .where(eq(activeFreelanceJobs.id, activeJobId));

    return delivery;
  }

  private async generateDeliveryMessage(activeJob: typeof activeFreelanceJobs.$inferSelect): Promise<string> {
    const prompt = `Write a professional delivery message for a completed freelance project.
The deliverables are ready. Keep it concise (150 words), professional, and friendly.
Include:
- Confirmation that work is complete
- Brief description of what's delivered
- Offer for revisions
- Positive closing

Return just the message text, no JSON.`;

    return await this.llm.complete(prompt, { maxTokens: 300 });
  }
}
