import { Response } from 'express';
import { eq, sql, and, gte } from 'drizzle-orm';
import { AuthRequest } from '../middleware/auth';
import { getDatabase } from '../config/database';
import { payments } from '../db/schema/payments';
import { agentLogs } from '../db/schema/logs';
import { DropshippingAnalyticsService } from '../services/dropshipping/AnalyticsService';
import { PaymentService } from '../services/payment/PaymentService';
import { successResponse } from '../types/api';
import { getCurrentUserId } from '../utils/context';

const db = getDatabase();
const dsAnalytics = new DropshippingAnalyticsService();
const paymentService = new PaymentService();

export async function getProfitLoss(req: AuthRequest, res: Response): Promise<void> {
  const { period = '30d' } = req.query as { period?: string };
  const earnings = await paymentService.getEarnings(period);
  res.json(successResponse(earnings));
}

export async function getAgentPerformance(_req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const stats = await db.select({
    agentName: agentLogs.agentName,
    totalRuns: sql<number>`COUNT(*)`,
    successRate: sql<number>`ROUND(100.0 * SUM(CASE WHEN error IS NULL THEN 1 ELSE 0 END) / NULLIF(COUNT(*),0),1)`,
    avgDurationMs: sql<number>`ROUND(AVG(duration_ms)::NUMERIC,0)`,
    errors: sql<number>`SUM(CASE WHEN error IS NOT NULL THEN 1 ELSE 0 END)`,
  }).from(agentLogs)
    .where(eq(agentLogs.userId, userId))
    .groupBy(agentLogs.agentName)
    .orderBy(sql`COUNT(*) DESC`);

  res.json(successResponse(stats));
}

export async function getTimeSaved(_req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const [agg] = await db.select({ totalRuns: sql<number>`COUNT(*)` }).from(agentLogs).where(eq(agentLogs.userId, userId));
  const runs = Number(agg?.totalRuns ?? 0);
  // Estimate: avg 45 min saved per agent run
  const hoursSaved = Math.round((runs * 45) / 60);
  res.json(successResponse({ totalAgentRuns: runs, estimatedHoursSaved: hoursSaved, estimatedValueUSD: hoursSaved * 50 }));
}

export async function getProjections(_req: AuthRequest, res: Response): Promise<void> {
  const earnings = await paymentService.getEarnings('30d');
  const monthlyRevenue = earnings.netEarnings;
  res.json(successResponse({
    currentMonthRevenue: monthlyRevenue,
    projectedQuarter: monthlyRevenue * 3 * 1.15,
    projectedAnnual: monthlyRevenue * 12 * 1.2,
    growthAssumption: '15% MoM',
    confidence: 'medium',
  }));
}

export async function exportReport(req: AuthRequest, res: Response): Promise<void> {
  const { period = '30d', format = 'json' } = req.body as { period?: string; format?: string };
  const earnings = await paymentService.getEarnings(period);
  const dsOverview = await dsAnalytics.getOverview();

  const report = { generatedAt: new Date(), period, earnings, dropshipping: dsOverview };

  if (format === 'csv') {
    const csv = `Period,Net Earnings,Freelance,Dropshipping,Total Revenue\n${period},${earnings.netEarnings},${earnings.freelanceEarnings},${earnings.dropshippingEarnings},${earnings.totalRevenue}`;
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="edith-report.csv"');
    res.send(csv);
    return;
  }

  res.json(successResponse(report));
}
