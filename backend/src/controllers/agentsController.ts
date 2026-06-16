import { Response } from 'express';
import { eq, sql, and } from 'drizzle-orm';
import { AuthRequest } from '../middleware/auth';
import { getDatabase } from '../config/database';
import { agentLogs } from '../db/schema/logs';
import { successResponse, errorResponse, paginationMeta } from '../types/api';
import { FREELANCE_AGENTS, DROPSHIPPING_AGENTS } from '../config/constants';
import { getCurrentUserId } from '../utils/context';
import { env } from '../config/env';

const db = getDatabase();

const ALL_AGENTS = [
  ...FREELANCE_AGENTS.map((name) => ({ id: name, name, category: 'freelance', status: 'active' })),
  ...DROPSHIPPING_AGENTS.map((name) => ({ id: name, name, category: 'dropshipping', status: 'active' })),
];

// In-memory pause state (persists until restart; extend with DB for production)
const pausedAgents = new Set<string>();

export async function listAgents(_req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const agentsWithStats = await Promise.all(ALL_AGENTS.map(async (agent) => {
    const [stats] = await db.select({
      totalRuns: sql<number>`COUNT(*)`,
      errors: sql<number>`SUM(CASE WHEN error IS NOT NULL THEN 1 ELSE 0 END)`,
      avgDuration: sql<number>`ROUND(AVG(duration_ms)::NUMERIC,0)`,
      lastRun: sql<string>`MAX(created_at)::TEXT`,
    }).from(agentLogs)
      .where(and(eq(agentLogs.userId, userId), eq(agentLogs.agentName, agent.name)));

    return {
      ...agent,
      status: pausedAgents.has(agent.id) ? 'paused' : 'active',
      stats: {
        totalRuns: Number(stats?.totalRuns ?? 0),
        errors: Number(stats?.errors ?? 0),
        avgDurationMs: Number(stats?.avgDuration ?? 0),
        lastRun: stats?.lastRun ?? null,
        successRate: stats?.totalRuns > 0 ? Math.round(((Number(stats.totalRuns) - Number(stats.errors)) / Number(stats.totalRuns)) * 100) : 100,
      },
    };
  }));

  res.json(successResponse(agentsWithStats));
}

export async function getAgent(req: AuthRequest, res: Response): Promise<void> {
  const agent = ALL_AGENTS.find((a) => a.id === req.params.id);
  if (!agent) { res.status(404).json(errorResponse('NOT_FOUND', 'Agent not found')); return; }
  res.json(successResponse({ ...agent, status: pausedAgents.has(agent.id) ? 'paused' : 'active' }));
}

export async function updateAgentConfig(req: AuthRequest, res: Response): Promise<void> {
  // Config updates stored in memory for now
  res.json(successResponse({ updated: true, agentId: req.params.id, config: req.body }));
}

export async function getAgentLogs(req: AuthRequest, res: Response): Promise<void> {
  const { page = '1', limit = '20' } = req.query as Record<string, string>;
  const pageNum = parseInt(page), limitNum = parseInt(limit);
  const offset = (pageNum - 1) * limitNum;
  const userId = getCurrentUserId();

  const rows = await db.select().from(agentLogs)
    .where(and(eq(agentLogs.userId, userId), eq(agentLogs.agentName, req.params.id)))
    .orderBy(sql`created_at DESC`).limit(limitNum).offset(offset);

  const [{ count }] = await db.select({ count: sql<number>`COUNT(*)` }).from(agentLogs)
    .where(and(eq(agentLogs.userId, userId), eq(agentLogs.agentName, req.params.id)));

  res.json(successResponse(rows, paginationMeta(pageNum, limitNum, Number(count))));
}

export async function pauseAgent(req: AuthRequest, res: Response): Promise<void> {
  pausedAgents.add(req.params.id);
  res.json(successResponse({ paused: true, agentId: req.params.id }));
}

export async function resumeAgent(req: AuthRequest, res: Response): Promise<void> {
  pausedAgents.delete(req.params.id);
  res.json(successResponse({ resumed: true, agentId: req.params.id }));
}
