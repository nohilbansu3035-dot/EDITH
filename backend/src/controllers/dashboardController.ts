import { Response } from 'express';
import { eq, sql, desc, and, gte } from 'drizzle-orm';
import { AuthRequest } from '../middleware/auth';
import { getDatabase } from '../config/database';
import { freelanceJobs } from '../db/schema/freelance';
import { dropshippingStores } from '../db/schema/dropshipping';
import { payments, invoices } from '../db/schema/payments';
import { activityLog } from '../db/schema/users';
import { agentLogs } from '../db/schema/logs';
import { successResponse } from '../types/api';
import { getCurrentUserId } from '../utils/context';

const db = getDatabase();

export async function getSummary(_req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();

  const [earningsAgg] = await db.select({
    total: sql<number>`COALESCE(SUM(CAST(net_amount AS NUMERIC)),0)`,
    thisMonth: sql<number>`COALESCE(SUM(CASE WHEN created_at >= DATE_TRUNC('month',NOW()) THEN CAST(net_amount AS NUMERIC) ELSE 0 END),0)`,
  }).from(payments).where(eq(payments.userId, userId));

  const [jobStats] = await db.select({
    total: sql<number>`COUNT(*)`,
    active: sql<number>`SUM(CASE WHEN status='active' THEN 1 ELSE 0 END)`,
    new: sql<number>`SUM(CASE WHEN status='new' THEN 1 ELSE 0 END)`,
  }).from(freelanceJobs).where(eq(freelanceJobs.userId, userId));

  const [storeStats] = await db.select({
    total: sql<number>`COUNT(*)`,
    active: sql<number>`SUM(CASE WHEN status IN ('scaling','testing') THEN 1 ELSE 0 END)`,
  }).from(dropshippingStores).where(eq(dropshippingStores.userId, userId));

  const [pendingInvoices] = await db
    .select({
      count: sql<number>`COUNT(*)`,
      total: sql<number>`COALESCE(SUM(CAST(total AS NUMERIC)),0)`,
    })
    .from(invoices)
    .where(and(eq(invoices.userId, userId), eq(invoices.status, 'sent')));

  const [agentActivity] = await db.select({
    totalRuns: sql<number>`COUNT(*)`,
    errors: sql<number>`SUM(CASE WHEN error IS NOT NULL THEN 1 ELSE 0 END)`,
    avgDuration: sql<number>`ROUND(AVG(duration_ms)::NUMERIC,0)`,
  }).from(agentLogs).where(eq(agentLogs.userId, userId));

  res.json(successResponse({
    earnings:     { total: Number(earningsAgg?.total ?? 0), thisMonth: Number(earningsAgg?.thisMonth ?? 0) },
    freelance:    { totalJobs: Number(jobStats?.total ?? 0), activeJobs: Number(jobStats?.active ?? 0), newJobs: Number(jobStats?.new ?? 0) },
    dropshipping: { totalStores: Number(storeStats?.total ?? 0), activeStores: Number(storeStats?.active ?? 0) },
    invoices:     { pending: Number(pendingInvoices?.count ?? 0), pendingAmount: Number(pendingInvoices?.total ?? 0) },
    agents:       { totalRuns: Number(agentActivity?.totalRuns ?? 0), errors: Number(agentActivity?.errors ?? 0), avgDurationMs: Number(agentActivity?.avgDuration ?? 0) },
  }));
}

export async function getRevenueChart(req: AuthRequest, res: Response): Promise<void> {
  const { period = '30d' } = req.query as { period?: string };
  const days  = period === '7d' ? 7 : period === '90d' ? 90 : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const userId = getCurrentUserId();

  const data = await db
    .select({
      date:   sql<string>`DATE(created_at)::TEXT`,
      amount: sql<number>`COALESCE(SUM(CAST(net_amount AS NUMERIC)),0)`,
      source: payments.sourceType,
    })
    .from(payments)
    .where(
      and(
        eq(payments.userId, userId),
        eq(payments.status, 'completed'),
        gte(payments.createdAt, since),
      ),
    )
    .groupBy(sql`DATE(created_at)`, payments.sourceType)
    .orderBy(sql`DATE(created_at)`);

  res.json(successResponse({ period, data }));
}

export async function getActivities(req: AuthRequest, res: Response): Promise<void> {
  const limit = Math.min(Number(req.query.limit ?? 50), 100);
  const userId = getCurrentUserId();
  const rows  = await db
    .select()
    .from(activityLog)
    .where(eq(activityLog.userId, userId))
    .orderBy(desc(activityLog.createdAt))
    .limit(limit);
  res.json(successResponse(rows));
}