/**
 * EDITH Desktop — Job Discovery Service (SQLite)
 */

import { eq, and, desc } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { getDatabase } from '../../config/database';
import { freelanceJobs } from '../../db/schema';
import { getLLMClient } from '../../utils/llmClient';
import { scrapeFreelanceJobs } from '../../utils/scraper';
import { logger } from '../../utils/logger';
import { DEFAULT_USER_ID } from '../../config/constants';
import { JobScanOptions, JobScanResult } from '../../types/freelance';

export class JobDiscoveryService {
  private readonly db  = getDatabase();
  private readonly llm = getLLMClient();

  async scan(options: JobScanOptions = {}): Promise<JobScanResult> {
    const platforms  = options.platforms ?? ['upwork', 'fiverr'];
    const rawJobs    = await scrapeFreelanceJobs(platforms);

    let newCount       = 0;
    let duplicateCount = 0;
    let errorCount     = 0;
    const savedJobs: any[] = [];

    for (const rawJob of rawJobs) {
      try {
        // Dedup check
        const existing = await this.db
          .select({ id: freelanceJobs.id })
          .from(freelanceJobs)
          .where(
            and(
              eq(freelanceJobs.sourcePlatform, rawJob.sourcePlatform ?? ''),
              eq(freelanceJobs.externalId,    rawJob.externalId ?? ''),
            ),
          )
          .limit(1);

        if (existing.length > 0) { duplicateCount++; continue; }

        const aiInsights = await this.scoreJob(rawJob);

        const [saved] = await this.db
          .insert(freelanceJobs)
          .values({
            id:             uuidv4(),
            userId:         DEFAULT_USER_ID,
            sourcePlatform: rawJob.sourcePlatform ?? 'unknown',
            externalId:     rawJob.externalId ?? uuidv4(),
            title:          rawJob.title ?? 'Untitled',
            description:    rawJob.description ?? '',
            budgetMin:      rawJob.budgetMin ?? null,
            budgetMax:      rawJob.budgetMax ?? null,
            clientRating:   rawJob.clientRating ?? null,
            tags:           rawJob.tags ?? [],
            aiScore:        aiInsights.matchScore,
            aiInsights:     aiInsights,
            status:         'new',
            rawData:        rawJob as any,
          } as any)
          .returning();

        savedJobs.push(saved);
        newCount++;
      } catch (err) {
        logger.error({ err, title: rawJob.title }, 'Failed to save job');
        errorCount++;
      }
    }

    return {
      scanned:    rawJobs.length,
      newJobs:    newCount,
      duplicates: duplicateCount,
      errors:     errorCount,
      jobs:       savedJobs as any,
    };
  }

  private async scoreJob(job: any) {
    try {
      const prompt = `Score this freelance job (respond with JSON only, no markdown):
Title: ${job.title}
Budget: $${job.budgetMin ?? 0}–$${job.budgetMax ?? 0}
Tags: ${job.tags?.join(', ') ?? ''}

{"matchScore":85,"strengths":["strength"],"concerns":["concern"],"suggestedBid":500,"estimatedDays":7,"summary":"brief"}`;

      const response = await this.llm.complete(prompt, { maxTokens: 300 });
      const clean    = response.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      return JSON.parse(clean);
    } catch {
      return {
        matchScore: 70, strengths: [], concerns: [],
        suggestedBid: job.budgetMin ?? 100,
        estimatedDays: 7, summary: 'Manual review recommended',
      };
    }
  }
}
