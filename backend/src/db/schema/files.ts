import { pgTable, uuid, text, integer, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';

export const files = pgTable('files', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  filename: text('filename').notNull(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull().default(0),
  storageProvider: text('storage_provider').notNull(),
  storagePath: text('storage_path').notNull(),
  publicUrl: text('public_url'),
  folder: text('folder').notNull().default('general'),
  tags: text('tags').array().notNull().default([]),
  downloadCount: integer('download_count').notNull().default(0),
  shareToken: text('share_token').unique(),
  shareExpiresAt: timestamp('share_expires_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export type FileInsert = typeof files.$inferInsert;
export type FileSelect = typeof files.$inferSelect;
