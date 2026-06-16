import { pgTable, uuid, text, integer, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { users } from './users';

export const agentLogs = pgTable('agent_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  agentName: text('agent_name').notNull(),
  action: text('action').notNull(),
  input: jsonb('input').notNull().default({}),
  output: jsonb('output'),
  error: text('error'),
  durationMs: integer('duration_ms').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const marketplacePlugins = pgTable('marketplace_plugins', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull().default(''),
  author: text('author').notNull(),
  version: text('version').notNull().default('1.0.0'),
  price: integer('price').notNull().default(0), // cents
  rating: integer('rating').notNull().default(0),
  installs: integer('installs').notNull().default(0),
  iconUrl: text('icon_url'),
  screenshots: text('screenshots').array().notNull().default([]),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const installedPlugins = pgTable('installed_plugins', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  pluginId: uuid('plugin_id').notNull().references(() => marketplacePlugins.id, { onDelete: 'cascade' }),
  enabled: text('enabled').notNull().default('true'),
  config: jsonb('config').notNull().default({}),
  installedAt: timestamp('installed_at').notNull().defaultNow(),
});

export type AgentLogInsert = typeof agentLogs.$inferInsert;
export type AgentLogSelect = typeof agentLogs.$inferSelect;
export type MarketplacePluginInsert = typeof marketplacePlugins.$inferInsert;
export type MarketplacePluginSelect = typeof marketplacePlugins.$inferSelect;
export type InstalledPluginInsert = typeof installedPlugins.$inferInsert;
export type InstalledPluginSelect = typeof installedPlugins.$inferSelect;
