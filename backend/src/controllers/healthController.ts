import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { getDatabase } from '../config/database';
import { getRedis } from '../config/redis';
import { successResponse, errorResponse } from '../types/api';
import { sql } from 'drizzle-orm';
import { env } from '../config/env';

type CheckResult = { status: 'ok' | 'error'; latencyMs?: number; detail?: string };

export async function healthCheck(_req: AuthRequest, res: Response): Promise<void> {
  const startTime = Date.now();
  const checks: Record<string, CheckResult> = {};

  // ── Database ─────────────────────────────────────────────
  try {
    const db = getDatabase();
    const t0 = Date.now();
    await db.execute(sql`SELECT 1`);
    checks.database = { status: 'ok', latencyMs: Date.now() - t0 };
  } catch (err) {
    checks.database = { status: 'error', detail: err instanceof Error ? err.message : 'Unknown' };
  }

  // ── Redis ─────────────────────────────────────────────────
  try {
    const redis = getRedis();
    const t0 = Date.now();
    await redis.ping();
    checks.redis = { status: 'ok', latencyMs: Date.now() - t0 };
  } catch (err) {
    checks.redis = { status: 'error', detail: err instanceof Error ? err.message : 'Unavailable' };
  }

  // ── OpenRouter ────────────────────────────────────────────
  checks.openrouter = {
    status: env.OPENROUTER_API_KEY && env.OPENROUTER_API_KEY !== 'placeholder' ? 'ok' : 'error',
    detail: env.OPENROUTER_API_KEY === 'placeholder' ? 'API key not set — get one free at openrouter.ai' : undefined,
  };

  // ── Queue status ──────────────────────────────────────────
  try {
    const { getQueues } = await import('../queues/scheduler');
    const queues = getQueues();
    const queueStats: Record<string, object> = {};

    await Promise.all(
      Object.entries(queues).map(async ([name, queue]) => {
        const [waiting, active, completed, failed] = await Promise.all([
          queue.getWaitingCount(),
          queue.getActiveCount(),
          queue.getCompletedCount(),
          queue.getFailedCount(),
        ]);
        queueStats[name] = { waiting, active, completed, failed };
      }),
    );
    checks.queues = { status: 'ok', detail: JSON.stringify(queueStats) };
  } catch (err) {
    checks.queues = { status: 'error', detail: 'Queue system unavailable' };
  }

  // ── Storage ───────────────────────────────────────────────
  checks.storage = {
    status: 'ok',
    detail: `provider: ${env.STORAGE_PROVIDER}`,
  };

  const allOk = Object.values(checks).every((c) => c.status === 'ok');

  res.status(allOk ? 200 : 207).json(
    successResponse({
      status: allOk ? 'healthy' : 'degraded',
      uptime: Math.floor(process.uptime()),
      totalLatencyMs: Date.now() - startTime,
      checks,
      version: '1.0.0',
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      aiModel: env.DEFAULT_MODEL,
    }),
  );
}

export async function queuesHealth(_req: AuthRequest, res: Response): Promise<void> {
  try {
    const { getQueues } = await import('../queues/scheduler');
    const queues = getQueues();
    const queueStats: Record<string, object> = {};

    await Promise.all(
      Object.entries(queues).map(async ([name, queue]) => {
        const [waiting, active, completed, failed] = await Promise.all([
          queue.getWaitingCount(),
          queue.getActiveCount(),
          queue.getCompletedCount(),
          queue.getFailedCount(),
        ]);
        queueStats[name] = { waiting, active, completed, failed };
      }),
    );
    res.json(successResponse(queueStats));
  } catch (err) {
    res.status(500).json(errorResponse('HEALTH_CHECK_FAILED', 'Queue health check failed', err instanceof Error ? err.message : 'Unknown'));
  }
}

export async function servicesHealth(_req: AuthRequest, res: Response): Promise<void> {
  const services = {
    database: 'ok',
    redis: 'ok',
    openrouter: env.OPENROUTER_API_KEY && env.OPENROUTER_API_KEY !== 'placeholder' ? 'ok' : 'degraded',
    storage: `provider: ${env.STORAGE_PROVIDER}`,
  };
  res.json(successResponse(services));
}
