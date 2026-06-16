import { env } from '../../config/env';
import { logger } from '../../utils/logger';
import { createClient } from '@supabase/supabase-js';
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { writeFileSync, readFileSync, existsSync, mkdirSync, unlinkSync } from 'fs';
import { join } from 'path';

export interface UploadResult {
  storageProvider: string;
  storagePath: string;
  publicUrl: string | null;
}

export class StorageService {
  private readonly provider = env.STORAGE_PROVIDER;

  async upload(buffer: Buffer, filename: string, mimeType: string, folder: string = 'general'): Promise<UploadResult> {
    const path = `${folder}/${Date.now()}-${filename}`;

    switch (this.provider) {
      case 'supabase': return this.uploadSupabase(buffer, path, mimeType);
      case 's3': return this.uploadS3(buffer, path, mimeType);
      case 'r2': return this.upload(buffer, path, mimeType);
      default: return this.uploadLocal(buffer, filename, folder);
    }
  }

  async delete(storagePath: string): Promise<void> {
    switch (this.provider) {
      case 'supabase': await this.deleteSupabase(storagePath); break;
      case 's3': case 'r2': await this.deleteS3(storagePath); break;
      default: this.deleteLocal(storagePath); break;
    }
  }

  async getSignedDownloadUrl(storagePath: string, expiresIn: number = 3600): Promise<string> {
    switch (this.provider) {
      case 'supabase': return this.getSupabaseSignedUrl(storagePath, expiresIn);
      case 's3': case 'r2': return this.getS3SignedUrl(storagePath, expiresIn);
      default: return `/api/v1/files/local/${storagePath}`;
    }
  }

  // ─── Supabase ───────────────────────────────────────────────
  private getSupabaseClient() {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) {
      throw new Error('Supabase not configured');
    }
    return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY);
  }

  private async uploadSupabase(buffer: Buffer, path: string, mimeType: string): Promise<UploadResult> {
    const supabase = this.getSupabaseClient();
    const { data, error } = await supabase.storage
      .from(env.STORAGE_BUCKET)
      .upload(path, buffer, { contentType: mimeType, upsert: false });

    if (error) throw new Error(`Supabase upload error: ${error.message}`);

    const { data: urlData } = supabase.storage.from(env.STORAGE_BUCKET).getPublicUrl(path);

    return { storageProvider: 'supabase', storagePath: path, publicUrl: urlData.publicUrl };
  }

  private async deleteSupabase(storagePath: string): Promise<void> {
    const supabase = this.getSupabaseClient();
    await supabase.storage.from(env.STORAGE_BUCKET).remove([storagePath]);
  }

  private async getSupabaseSignedUrl(storagePath: string, expiresIn: number): Promise<string> {
    const supabase = this.getSupabaseClient();
    const { data, error } = await supabase.storage
      .from(env.STORAGE_BUCKET)
      .createSignedUrl(storagePath, expiresIn);
    if (error) throw new Error(error.message);
    return data.signedUrl;
  }

  // ─── S3 / R2 ────────────────────────────────────────────────
  private getS3Client(): S3Client {
    const isR2 = this.provider === 'r2';
    return new S3Client({
      region: isR2 ? 'auto' : env.AWS_REGION,
      endpoint: isR2 ? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : undefined,
      credentials: {
        accessKeyId: isR2 ? (env.R2_ACCESS_KEY_ID ?? '') : (env.AWS_ACCESS_KEY_ID ?? ''),
        secretAccessKey: isR2 ? (env.R2_SECRET_ACCESS_KEY ?? '') : (env.AWS_SECRET_ACCESS_KEY ?? ''),
      },
    });
  }

  private getBucket(): string {
    return this.provider === 'r2' ? (env.R2_BUCKET ?? '') : (env.AWS_S3_BUCKET ?? env.STORAGE_BUCKET);
  }

  private async uploadS3(buffer: Buffer, path: string, mimeType: string): Promise<UploadResult> {
    const client = this.getS3Client();
    const bucket = this.getBucket();
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: path, Body: buffer, ContentType: mimeType }));
    const publicUrl = this.provider === 'r2' && env.R2_PUBLIC_URL ? `${env.R2_PUBLIC_URL}/${path}` : null;
    return { storageProvider: this.provider, storagePath: path, publicUrl };
  }

  private async deleteS3(storagePath: string): Promise<void> {
    const client = this.getS3Client();
    await client.send(new DeleteObjectCommand({ Bucket: this.getBucket(), Key: storagePath }));
  }

  private async getS3SignedUrl(storagePath: string, expiresIn: number): Promise<string> {
    const client = this.getS3Client();
    const command = new GetObjectCommand({ Bucket: this.getBucket(), Key: storagePath });
    return getSignedUrl(client, command, { expiresIn });
  }

  // ─── Local (dev) ─────────────────────────────────────────────
  private uploadLocal(buffer: Buffer, filename: string, folder: string): UploadResult {
    const dir = join(process.cwd(), 'uploads', folder);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const fullPath = join(dir, `${Date.now()}-${filename}`);
    writeFileSync(fullPath, buffer);
    const storagePath = `${folder}/${Date.now()}-${filename}`;
    return { storageProvider: 'local', storagePath, publicUrl: null };
  }

  private deleteLocal(storagePath: string): void {
    const fullPath = join(process.cwd(), 'uploads', storagePath);
    if (existsSync(fullPath)) unlinkSync(fullPath);
  }
}
