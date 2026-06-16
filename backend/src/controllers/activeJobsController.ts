import { Response } from 'express';
import { eq } from 'drizzle-orm';
import { AuthRequest } from '../middleware/auth';
import { getDatabase } from '../config/database';
import { activeFreelanceJobs, freelanceJobs } from '../db/schema/freelance';
import { ExecutionService } from '../services/freelance/ExecutionService';
import { QCService } from '../services/freelance/QCService';
import { DeliveryService } from '../services/freelance/DeliveryService';
import { successResponse, errorResponse } from '../types/api';
import { getCurrentUserId } from '../utils/context';

const db = getDatabase();
const executionService = new ExecutionService();
const qcService = new QCService();
const deliveryService = new DeliveryService();

export async function listActiveJobs(_req: AuthRequest, res: Response): Promise<void> {
  const jobs = await db.select().from(activeFreelanceJobs).where(eq(activeFreelanceJobs.userId, getCurrentUserId()));
  res.json(successResponse(jobs));
}

export async function createActiveJob(req: AuthRequest, res: Response): Promise<void> {
  const { jobId, proposalId } = req.body as { jobId: string; proposalId?: string };
  const [created] = await db.insert(activeFreelanceJobs).values({
    userId: getCurrentUserId(), jobId, proposalId: proposalId || null,
    column: 'planning', subtasks: [], deliveryFiles: [],
  }).returning();

  await db.update(freelanceJobs).set({ status: 'active' }).where(eq(freelanceJobs.id, jobId));
  res.status(201).json(successResponse(created));
}

export async function moveJob(req: AuthRequest, res: Response): Promise<void> {
  const { column } = req.body as { column: string };
  const validColumns = ['planning', 'in_execution', 'qc_review', 'ready_to_deliver'];
  if (!validColumns.includes(column)) { res.status(400).json(errorResponse('INVALID_COLUMN', `Column must be one of: ${validColumns.join(', ')}`)); return; }
  const [updated] = await db.update(activeFreelanceJobs).set({ column, updatedAt: new Date() }).where(eq(activeFreelanceJobs.id, req.params.id)).returning();
  res.json(successResponse(updated));
}

export async function executeJob(req: AuthRequest, res: Response): Promise<void> {
  const { taskType = 'content', input = {} } = req.body as { taskType?: string; input?: Record<string, unknown> };
  const result = await executionService.execute(req.params.id, taskType, input);
  res.json(successResponse(result));
}

export async function runQC(req: AuthRequest, res: Response): Promise<void> {
  const result = await qcService.runQC(req.params.id, req.body ?? {});
  res.json(successResponse(result));
}

export async function deliverJob(req: AuthRequest, res: Response): Promise<void> {
  const { files = [], deliveryMessage } = req.body as { files?: Array<{ fileId: string; filename: string; url: string }>; deliveryMessage?: string };
  const delivery = await deliveryService.deliver(req.params.id, files, deliveryMessage);
  res.json(successResponse(delivery));
}
