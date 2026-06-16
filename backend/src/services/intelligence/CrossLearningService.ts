import { eq, sql, desc, inArray } from 'drizzle-orm';
import { getDatabase } from '../../config/database';
import { agentLogs } from '../../db/schema/logs';
import { freelanceJobs, proposals } from '../../db/schema/freelance';
import { ads } from '../../db/schema/dropshipping';
import { getLLMClient } from '../../utils/llmClient';
import { getCurrentUserId } from '../../utils/context';

export class CrossLearningService {
  private readonly db = getDatabase();
  private readonly llm = getLLMClient();

  async getInsights() {
    // Aggregate performance data
    const [agentStats] = await this.db
      .select({
        totalRuns: sql<number>`COUNT(*)`,
        successRate: sql<number>`ROUND(100.0 * SUM(CASE WHEN error IS NULL THEN 1 ELSE 0 END) / NULLIF(COUNT(*),0), 1)`,
        avgDuration: sql<number>`ROUND(AVG(duration_ms)::NUMERIC, 0)`,
      })
      .from(agentLogs)
      .where(eq(agentLogs.userId, getCurrentUserId()));

    const topAgents = await this.db
      .select({
        agentName: agentLogs.agentName,
        runs: sql<number>`COUNT(*)`,
        successRate: sql<number>`ROUND(100.0 * SUM(CASE WHEN error IS NULL THEN 1 ELSE 0 END) / NULLIF(COUNT(*),0),1)`,
        avgDuration: sql<number>`ROUND(AVG(duration_ms)::NUMERIC,0)`,
      })
      .from(agentLogs)
      .where(eq(agentLogs.userId, getCurrentUserId()))
      .groupBy(agentLogs.agentName)
      .orderBy(sql`COUNT(*) DESC`)
      .limit(5);

    const adPerf = await this.db
      .select({
        platform: ads.platform,
        avgRoas: sql<number>`ROUND(AVG(roas)::NUMERIC, 2)`,
        totalRevenue: sql<number>`COALESCE(SUM(CAST(revenue AS NUMERIC)), 0)`,
        totalSpend: sql<number>`COALESCE(SUM(CAST(spend AS NUMERIC)), 0)`,
      })
      .from(ads)
      .groupBy(ads.platform);

    const winningProposals = await this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(proposals)
      .where(eq(proposals.status, 'accepted'));

    const totalProposals = await this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(proposals);

    const proposalWinRate = totalProposals[0]?.count > 0
      ? Math.round((Number(winningProposals[0]?.count ?? 0) / Number(totalProposals[0]?.count)) * 100)
      : 0;

    // Generate AI insights
    let aiInsight = 'Insufficient data for pattern analysis. Keep running jobs to generate insights.';
    if (Number(agentStats?.totalRuns ?? 0) > 10) {
      try {
        aiInsight = await this.llm.complete(
          `Based on these performance metrics, provide 2-3 brief actionable insights for improving results:
          Agent success rate: ${agentStats?.successRate}%
          Proposal win rate: ${proposalWinRate}%
          Top agents: ${topAgents.map((a) => a.agentName).join(', ')}
          Ad platforms: ${adPerf.map((a) => `${a.platform}(ROAS ${a.avgRoas})`).join(', ')}
          Keep it under 100 words, be specific and actionable.`,
          { maxTokens: 200 },
        );
      } catch { /* keep default */ }
    }

    return {
      agentStats: {
        totalRuns: Number(agentStats?.totalRuns ?? 0),
        successRate: Number(agentStats?.successRate ?? 0),
        avgDurationMs: Number(agentStats?.avgDuration ?? 0),
      },
      topAgents,
      adPerformance: adPerf,
      proposalWinRate,
      aiInsight,
      generatedAt: new Date(),
    };
  }
}
