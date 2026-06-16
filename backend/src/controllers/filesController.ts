import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { FileManager } from '../services/storage/FileManager';
import { successResponse, errorResponse, paginationMeta } from '../types/api';

const fileManager = new FileManager();

export async function uploadFile(req: AuthRequest, res: Response): Promise<void> {
  if (!req.file) { res.status(400).json(errorResponse('NO_FILE', 'No file provided')); return; }
  const { folder = 'general', tags } = req.body as { folder?: string; tags?: string };
  const tagList = tags ? tags.split(',').map((t: string) => t.trim()) : [];
  const file = await fileManager.upload(req.file.buffer, req.file.originalname, req.file.mimetype, folder, tagList);
  res.status(201).json(successResponse(file));
}

export async function listFiles(req: AuthRequest, res: Response): Promise<void> {
  const { folder, search, page = '1', limit = '20' } = req.query as Record<string, string>;
  const { rows, total } = await fileManager.list({ folder, search, page: parseInt(page), limit: parseInt(limit) });
  res.json(successResponse(rows, paginationMeta(parseInt(page), parseInt(limit), total)));
}

export async function getFile(req: AuthRequest, res: Response): Promise<void> {
  const file = await fileManager.getById(req.params.id);
  res.json(successResponse(file));
}

export async function deleteFile(req: AuthRequest, res: Response): Promise<void> {
  await fileManager.delete(req.params.id);
  res.json(successResponse({ deleted: true }));
}

export async function shareFile(req: AuthRequest, res: Response): Promise<void> {
  const { expiresInHours = 24 } = req.body as { expiresInHours?: number };
  const result = await fileManager.createShareLink(req.params.id, expiresInHours);
  res.json(successResponse(result));
}

export async function downloadSharedFile(req: AuthRequest, res: Response): Promise<void> {
  const { file, downloadUrl } = await fileManager.getByShareToken(req.params.shareToken);
  res.redirect(downloadUrl);
}
