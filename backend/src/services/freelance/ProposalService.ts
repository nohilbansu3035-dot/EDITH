import { eq, and } from 'drizzle-orm';
import { getDatabase } from '../../config/database';
import { proposals, freelanceJobs } from '../../db/schema/freelance';
import { getLLMClient } from '../../utils/llmClient';
import { logger } from '../../utils/logger';
import { AppError } from '../../middleware/errorHandler';
import { getCurrentUserId } from '../../utils/context';

export class ProposalService {
  private readonly db = getDatabase();
  private readonly llm = getLLMClient();

  async generate(jobId: string, userId: string): Promise<typeof proposals.$inferSelect> {
    const [job] = await this.db
      .select()
      .from(freelanceJobs)
      .where(eq(freelanceJobs.id, jobId))
      .limit(1);

    if (!job) throw new AppError(404, 'JOB_NOT_FOUND', 'Job not found');

    const prompt = `Write a winning freelance proposal for this job:

JOB TITLE: ${job.title}
DESCRIPTION: ${job.description}
BUDGET: $${job.budgetMin || 0} - $${job.budgetMax || 0}
TAGS: ${job.tags?.join(', ')}
CLIENT RATING: ${job.clientRating || 'Unknown'}

Write a personalised, compelling proposal that:
1. Opens with a specific reference to the client's problem (not "Dear client")
2. Shows relevant expertise and past results
3. Presents a clear delivery plan
4. Includes a competitive bid
5. Closes with a clear CTA

Return JSON:
{
  "draftText": "full proposal text (400-600 words)",
  "bidAmount": 500,
  "deliveryDays": 7,
  "subjectLine": "email subject if sending via email",
  "keyPoints": ["key differentiator 1"]
}`;

    const response = await this.llm.complete(prompt, { maxTokens: 1200 });
    const clean = response.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

    let parsed: { draftText: string; bidAmount: number; deliveryDays: number };
    try {
      parsed = JSON.parse(clean);
    } catch {
      parsed = { draftText: response, bidAmount: Number(job.budgetMin) || 100, deliveryDays: 7 };
    }

    // Upsert proposal
    const existing = await this.db
      .select()
      .from(proposals)
      .where(and(eq(proposals.jobId, jobId), eq(proposals.userId, userId)))
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await this.db
        .update(proposals)
        .set({ draftText: parsed.draftText, bidAmount: String(parsed.bidAmount), deliveryDays: parsed.deliveryDays, updatedAt: new Date() })
        .where(eq(proposals.id, existing[0].id))
        .returning();
      return updated;
    }

    const [created] = await this.db
      .insert(proposals)
      .values({
        jobId,
        userId,
        draftText: parsed.draftText,
        bidAmount: String(parsed.bidAmount),
        deliveryDays: parsed.deliveryDays,
        portfolioItems: [],
        status: 'draft',
      })
      .returning();

    return created;
  }

  async markSent(proposalId: string): Promise<void> {
    await this.db
      .update(proposals)
      .set({ status: 'sent', sentAt: new Date(), updatedAt: new Date() })
      .where(and(eq(proposals.id, proposalId), eq(proposals.userId, getCurrentUserId())));
  }

  async update(proposalId: string, data: Partial<typeof proposals.$inferInsert>): Promise<typeof proposals.$inferSelect> {
    const [updated] = await this.db
      .update(proposals)
      .set({ ...data, humanModifiedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(proposals.id, proposalId), eq(proposals.userId, getCurrentUserId())))
      .returning();
    if (!updated) throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found');
    return updated;
  }
}
