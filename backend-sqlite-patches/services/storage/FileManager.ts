/**
 * EDITH Desktop — File Manager (SQLite + local storage)
 */

import { eq, and, like, desc } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { getDatabase } from '../../config/database';
import { files } from '../../db/schema';
import { StorageService } from './StorageService';
import { AppError } from '../../middleware/errorHandler';
import { generateShareToken } from '../../utils/fingerprint';
import { DEFAULT_USER_ID } from '../../config/constants';

export class FileManager {
  private readonly db      = getDatabase();
  private readonly storage = new StorageService();

  async upload(
    buffer: Buffer,
    originalName: string,
    mimeType: string,
    folder: string = 'general',
    tags: string[] = [],
  ) {
    const result = await this.storage.upload(buffer, originalName, mimeType, folder);

    const [file] = await this.db
      .insert(files)
      .values({
        id:              uuidv4(),
        userId:          DEFAULT_USER_ID,
        filename:        result.storagePath.split('/').pop() ?? originalName,
        originalName,
        mimeType,
        sizeBytes:       buffer.length,
        storageProvider: result.storageProvider,
        storagePath:     result.storagePath,
        publicUrl:       result.publicUrl,
        folder,
        tags,
      } as any)
      .returning();

    return file;
  }

  async list(opts: { folder?: string; search?: string; page?: number; limit?: number }) {
    const { folder, search, page = 1, limit = 20 } = opts;
    const offset = (page - 1) * limit;

    const conditions: any[] = [eq(files.userId, DEFAULT_USER_ID)];
    if (folder) conditions.push(eq(files.folder, folder));
    if (search) conditions.push(like(files.originalName, `%${search}%`));

    const rows = await this.db
      .select()
      .from(files)
      .where(and(...conditions))
      .orderBy(desc(files.createdAt))
      .limit(limit)
      .offset(offset);

    const all = await this.db
      .select({ id: files.id })
      .from(files)
      .where(eq(files.userId, DEFAULT_USER_ID));

    return { rows, total: all.length };
  }

  async getById(id: string) {
    const [file] = await this.db.select().from(files).where(eq(files.id, id)).limit(1);
    if (!file) throw new AppError(404, 'FILE_NOT_FOUND', 'File not found');
    return file;
  }

  async delete(id: string) {
    const file = await this.getById(id);
    await this.storage.delete(file.storagePath);
    await this.db.delete(files).where(eq(files.id, id));
  }

  async createShareLink(id: string, expiresInHours: number = 24) {
    const file      = await this.getById(id);
    const token     = generateShareToken();
    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);

    await this.db
      .update(files)
      .set({ shareToken: token, shareExpiresAt: expiresAt.toISOString() } as any)
      .where(eq(files.id, id));

    return { token, expiresAt, shareUrl: `/api/v1/files/download/${token}` };
  }

  async getByShareToken(token: string) {
    const [file] = await this.db
      .select()
      .from(files)
      .where(eq(files.shareToken, token))
      .limit(1);

    if (!file) throw new AppError(404, 'FILE_NOT_FOUND', 'Share link not found or expired');

    if (file.shareExpiresAt && new Date() > new Date(file.shareExpiresAt as string)) {
      throw new AppError(410, 'LINK_EXPIRED', 'Share link has expired');
    }

    await this.db
      .update(files)
      .set({ downloadCount: (file.downloadCount ?? 0) + 1 } as any)
      .where(eq(files.id, file.id));

    const url = this.storage.getFullPath(file.storagePath);
    return { file, downloadUrl: `file://${url.replace(/\\/g, '/')}` };
  }
}
