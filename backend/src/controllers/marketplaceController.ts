import { Response } from 'express';
import { eq, sql, and, like } from 'drizzle-orm';
import { AuthRequest } from '../middleware/auth';
import { getDatabase } from '../config/database';
import { marketplacePlugins, installedPlugins } from '../db/schema/logs';
import { successResponse, errorResponse, paginationMeta } from '../types/api';
import { getCurrentUserId } from '../utils/context';

const db = getDatabase();

export async function listPlugins(req: AuthRequest, res: Response): Promise<void> {
  const { category, search, page = '1', limit = '20' } = req.query as Record<string, string>;
  const pageNum = parseInt(page), limitNum = parseInt(limit);
  const offset = (pageNum - 1) * limitNum;

  const conditions: any[] = [];
  if (category) conditions.push(eq(marketplacePlugins.category, category));
  if (search) conditions.push(like(marketplacePlugins.name, `%${search}%`));

  const rows = await db.select().from(marketplacePlugins)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(sql`installs DESC`).limit(limitNum).offset(offset);
  const [{ count }] = await db.select({ count: sql<number>`COUNT(*)` }).from(marketplacePlugins);

  res.json(successResponse(rows, paginationMeta(pageNum, limitNum, Number(count))));
}

export async function getPlugin(req: AuthRequest, res: Response): Promise<void> {
  const [plugin] = await db.select().from(marketplacePlugins)
    .where(eq(marketplacePlugins.id, req.params.id)).limit(1);
  if (!plugin) { res.status(404).json(errorResponse('NOT_FOUND', 'Plugin not found')); return; }
  res.json(successResponse(plugin));
}

export async function installPlugin(req: AuthRequest, res: Response): Promise<void> {
  const [plugin] = await db.select().from(marketplacePlugins)
    .where(eq(marketplacePlugins.id, req.params.id)).limit(1);
  if (!plugin) { res.status(404).json(errorResponse('NOT_FOUND', 'Plugin not found')); return; }

  const userId = getCurrentUserId();

  // Check already installed
  const [existing] = await db.select().from(installedPlugins)
    .where(and(eq(installedPlugins.userId, userId), eq(installedPlugins.pluginId, req.params.id)))
    .limit(1);
  if (existing) { res.status(409).json(errorResponse('ALREADY_INSTALLED', 'Plugin is already installed')); return; }

  const [installed] = await db.insert(installedPlugins).values({
    userId,
    pluginId: req.params.id,
    enabled: 'true',
    config: req.body?.config ?? {},
  }).returning();

  // Increment install counter
  await db.update(marketplacePlugins)
    .set({ installs: sql`installs + 1` })
    .where(eq(marketplacePlugins.id, req.params.id));

  res.status(201).json(successResponse(installed));
}

export async function uninstallPlugin(req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const deleted = await db.delete(installedPlugins)
    .where(and(eq(installedPlugins.userId, userId), eq(installedPlugins.pluginId, req.params.id)))
    .returning();
  if (!deleted.length) { res.status(404).json(errorResponse('NOT_INSTALLED', 'Plugin not installed')); return; }
  res.json(successResponse({ uninstalled: true }));
}

export async function listInstalled(_req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const rows = await db
    .select({
      id: installedPlugins.id,
      pluginId: installedPlugins.pluginId,
      enabled: installedPlugins.enabled,
      config: installedPlugins.config,
      installedAt: installedPlugins.installedAt,
      name: marketplacePlugins.name,
      category: marketplacePlugins.category,
      version: marketplacePlugins.version,
      iconUrl: marketplacePlugins.iconUrl,
    })
    .from(installedPlugins)
    .innerJoin(marketplacePlugins, eq(installedPlugins.pluginId, marketplacePlugins.id))
    .where(eq(installedPlugins.userId, userId));
  res.json(successResponse(rows));
}

export async function togglePlugin(req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const [existing] = await db.select().from(installedPlugins)
    .where(and(eq(installedPlugins.userId, userId), eq(installedPlugins.id, req.params.id)))
    .limit(1);
  if (!existing) { res.status(404).json(errorResponse('NOT_FOUND', 'Installed plugin not found')); return; }

  const newState = existing.enabled === 'true' ? 'false' : 'true';
  const [updated] = await db.update(installedPlugins)
    .set({ enabled: newState })
    .where(and(eq(installedPlugins.id, req.params.id), eq(installedPlugins.userId, userId)))
    .returning();
  res.json(successResponse(updated));
}
