import { eq, sql, and, like } from 'drizzle-orm';
import { getDatabase } from '../../config/database';
import { files } from '../../db/schema/files';
import { StorageService } from './StorageService';
import { AppError } from '../../middleware/errorHandler';
import { generateShareToken } from '../../utils/fingerprint';
import { getCurrentUserId } from '../../utils/context';

export class FileManager {
  private readonly db = getDatabase();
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
        userId: getCurrentUserId(),
        filename: result.storagePath.split('/').pop() ?? originalName,
        originalName,
        mimeType,
        sizeBytes: buffer.length,
        storageProvider: result.storageProvider,
        storagePath: result.storagePath,
        publicUrl: result.publicUrl,
        folder,
        tags,
      })
      .returning();

    return file;
  }

  async list(opts: { folder?: string; search?: string; page?: number; limit?: number }) {
    const { folder, search, page = 1, limit = 20 } = opts;
    const offset = (page - 1) * limit;

    const conditions = [eq(files.userId, getCurrentUserId())];
    if (folder) conditions.push(eq(files.folder, folder) as any);
    if (search) conditions.push(like(files.originalName, `%${search}%`) as any);

    const rows = await this.db
      .select()
      .from(files)
      .where(and(...conditions))
      .orderBy(sql`created_at DESC`)
      .limit(limit)
      .offset(offset);

    const [{ count }] = await this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(files)
      .where(eq(files.userId, getCurrentUserId()));

    return { rows, total: Number(count) };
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
    const file = await this.getById(id);
    const token = generateShareToken();
    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);

    await this.db
      .update(files)
      .set({ shareToken: token, shareExpiresAt: expiresAt })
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
    if (file.shareExpiresAt && new Date() > file.shareExpiresAt) {
      throw new AppError(410, 'LINK_EXPIRED', 'Share link has expired');
    }

    // Increment download count
    await this.db
      .update(files)
      .set({ downloadCount: file.downloadCount + 1 })
      .where(eq(files.id, file.id));

    const url = await this.storage.getSignedDownloadUrl(file.storagePath);
    return { file, downloadUrl: url };
  }
}
