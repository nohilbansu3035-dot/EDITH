import { pgTable, uuid, text, boolean, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { DEFAULT_USER_ID } from '../../config/constants';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  googleId: text('google_id').unique(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  role: text('role').notNull().default('user'), // 'admin' | 'user'
  status: text('status').notNull().default('pending'), // 'active' | 'blocked' | 'pending'
  lastLogin: timestamp('last_login'),
  supabaseId: text('supabase_id'),
  profile: jsonb('profile').notNull().default({}),
  preferences: jsonb('preferences').notNull().default({}),
  paymentSettings: jsonb('payment_settings').notNull().default({}),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const activityLog = pgTable('activity_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  description: text('description').notNull(),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const userWhitelist = pgTable('user_whitelist', {
  email: text('email').primaryKey(),
  role: text('role').notNull().default('user'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const systemSettings = pgTable('system_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull().default({}),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  metadata: jsonb('metadata').notNull().default({}),
  read: boolean('read').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export type UserInsert = typeof users.$inferInsert;
export type UserSelect = typeof users.$inferSelect;
export type ActivityLogInsert = typeof activityLog.$inferInsert;
export type ActivityLogSelect = typeof activityLog.$inferSelect;
export type UserWhitelistInsert = typeof userWhitelist.$inferInsert;
export type UserWhitelistSelect = typeof userWhitelist.$inferSelect;
export type SystemSettingsInsert = typeof systemSettings.$inferInsert;
export type SystemSettingsSelect = typeof systemSettings.$inferSelect;
export type NotificationInsert = typeof notifications.$inferInsert;
export type NotificationSelect = typeof notifications.$inferSelect;

