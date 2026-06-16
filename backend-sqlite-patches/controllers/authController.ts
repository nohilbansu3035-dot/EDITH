/**
 * EDITH Desktop — Auth Controller (SQLite)
 */

import { Response } from 'express';
import { eq } from 'drizzle-orm';
import { AuthRequest } from '../middleware/auth';
import { getDatabase } from '../config/database';
import { users } from '../db/schema';
import { successResponse, errorResponse } from '../types/api';
import { DEFAULT_USER_ID } from '../config/constants';

const db = getDatabase();

export async function getProfile(_req: AuthRequest, res: Response): Promise<void> {
  const [user] = await db.select().from(users).where(eq(users.id, DEFAULT_USER_ID)).limit(1);
  if (!user) { res.status(404).json(errorResponse('USER_NOT_FOUND', 'Default user not found')); return; }
  res.json(successResponse(user));
}

export async function updateProfile(req: AuthRequest, res: Response): Promise<void> {
  const { profile, preferences } = req.body as {
    profile?: Record<string, unknown>;
    preferences?: Record<string, unknown>;
  };

  const updateData: Record<string, unknown> = {
    updatedAt: new Date().toISOString(),
  };
  if (profile)     updateData.profile     = profile;
  if (preferences) updateData.preferences = preferences;

  const [updated] = await db
    .update(users)
    .set(updateData as any)
    .where(eq(users.id, DEFAULT_USER_ID))
    .returning();

  res.json(successResponse(updated));
}

export async function updatePaymentSettings(req: AuthRequest, res: Response): Promise<void> {
  const { paymentSettings } = req.body as { paymentSettings: Record<string, unknown> };

  const [updated] = await db
    .update(users)
    .set({ paymentSettings, updatedAt: new Date().toISOString() } as any)
    .where(eq(users.id, DEFAULT_USER_ID))
    .returning();

  res.json(successResponse(updated));
}

export async function completeOnboarding(_req: AuthRequest, res: Response): Promise<void> {
  await db
    .update(users)
    .set({ onboardingCompleted: true, updatedAt: new Date().toISOString() } as any)
    .where(eq(users.id, DEFAULT_USER_ID));

  res.json(successResponse({ onboardingCompleted: true }));
}

export async function exportData(_req: AuthRequest, res: Response): Promise<void> {
  const [user] = await db.select().from(users).where(eq(users.id, DEFAULT_USER_ID)).limit(1);

  res.setHeader('Content-Disposition', 'attachment; filename="edith-data-export.json"');
  res.setHeader('Content-Type', 'application/json');
  res.send(JSON.stringify({ user, exportedAt: new Date().toISOString() }, null, 2));
}
