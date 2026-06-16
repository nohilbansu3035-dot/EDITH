import { getDatabase } from '../../config/database';
import { freelanceJobs } from '../../db/schema/freelance';
import { getLLMClient } from '../../utils/llmClient';
import { scrapeFreelanceJobs } from '../../utils/scraper';
import { fingerprintJob } from '../../utils/fingerprint';
import { logger } from '../../utils/logger';
import { getCurrentUserId } from '../../utils/context';
import { JobScanOptions, JobScanResult } from '../../types/freelance';
import { sql, and, eq } from 'drizzle-orm';

export class JobDiscoveryService {
  private readonly db = getDatabase();
  private readonly llm = getLLMClient();

  async scan(options: JobScanOptions = {}): Promise<JobScanResult> {
    const platforms = options.platforms || ['upwork', 'fiverr', 'toptal', 'contra', 'peopleperhour', 'freelancer'];
    const rawJobs = await scrapeFreelanceJobs(platforms);

    let newCount = 0;
    let duplicateCount = 0;
    let errorCount = 0;
    const savedJobs = [];

    for (const rawJob of rawJobs) {
      try {
        // Deduplicate
        const existing = await this.db
          .select({ id: freelanceJobs.id })
          .from(freelanceJobs)
          .where(
            and(
              eq(freelanceJobs.sourcePlatform, rawJob.sourcePlatform || ''),
              eq(freelanceJobs.externalId, rawJob.externalId || ''),
            ),
          )
          .limit(1);

        if (existing.length > 0) {
          duplicateCount++;
          continue;
        }

        // AI scoring
        const aiInsights = await this.scoreJob(rawJob);

        const [saved] = await this.db
          .insert(freelanceJobs)
          .values({
            userId: getCurrentUserId(),
            sourcePlatform: rawJob.sourcePlatform || 'unknown',
            externalId: rawJob.externalId || fingerprintJob(rawJob.sourcePlatform || '', rawJob.title || ''),
            title: rawJob.title || 'Untitled',
            description: rawJob.description || '',
            budgetMin: rawJob.budgetMin ? String(rawJob.budgetMin) : null,
            budgetMax: rawJob.budgetMax ? String(rawJob.budgetMax) : null,
            clientRating: rawJob.clientRating || null,
            tags: rawJob.tags || [],
            aiScore: aiInsights.matchScore,
            aiInsights,
            status: 'new',
            rawData: rawJob as Record<string, unknown>,
          })
          .returning();

        savedJobs.push(saved);
        newCount++;
      } catch (err) {
        logger.error({ err, job: rawJob.title }, 'Failed to save job');
        errorCount++;
      }
    }

    logger.info({ scanned: rawJobs.length, newCount, duplicateCount, errorCount }, 'Job scan complete');

    return {
      scanned: rawJobs.length,
      newJobs: newCount,
      duplicates: duplicateCount,
      errors: errorCount,
      jobs: savedJobs as unknown as import('../../types/freelance').FreelanceJob[],
    };
  }

  private async scoreJob(job: Partial<import('../../types/freelance').FreelanceJob>): Promise<import('../../types/freelance').AiInsights> {
    try {
      const prompt = `Score this freelance job for an AI-powered agency:

Title: ${job.title}
Description: ${job.description?.slice(0, 500)}
Budget: $${job.budgetMin || 0} - $${job.budgetMax || 0}
Tags: ${job.tags?.join(', ')}

Return JSON only:
{
  "matchScore": 85,
  "strengths": ["strength 1"],
  "concerns": ["concern 1"],
  "suggestedBid": 500,
  "estimatedDays": 7,
  "summary": "brief assessment"
}`;

      const response = await this.llm.complete(prompt, { maxTokens: 500 });
      const clean = response.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      return JSON.parse(clean);
    } catch {
      return {
        matchScore: 70,
        strengths: ['Automated scoring unavailable'],
        concerns: [],
        suggestedBid: Number(job.budgetMin) || 100,
        estimatedDays: 7,
        summary: 'Manual review recommended',
      };
    }
  }
}
