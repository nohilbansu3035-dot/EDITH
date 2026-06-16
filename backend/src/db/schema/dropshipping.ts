import { pgTable, uuid, text, decimal, real, timestamp, jsonb, integer } from 'drizzle-orm/pg-core';
import { users } from './users';

export const dropshippingProducts = pgTable('dropshipping_products', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  source: text('source').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  costPrice: decimal('cost_price', { precision: 12, scale: 2 }).notNull().default('0'),
  targetSellPrice: decimal('target_sell_price', { precision: 12, scale: 2 }).notNull().default('0'),
  category: text('category').notNull().default('general'),
  trendingScore: real('trending_score').notNull().default(0),
  trendData: jsonb('trend_data'),
  validationStatus: text('validation_status').notNull().default('pending'),
  aiScore: real('ai_score'),
  images: text('images').array().notNull().default([]),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const validationResults = pgTable('validation_results', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: uuid('product_id').notNull().references(() => dropshippingProducts.id, { onDelete: 'cascade' }),
  stepName: text('step_name').notNull(),
  status: text('status').notNull().default('pending'),
  resultData: jsonb('result_data'),
  completedAt: timestamp('completed_at'),
});

export const dropshippingStores = pgTable('dropshipping_stores', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => dropshippingProducts.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  domain: text('domain'),
  platform: text('platform').notNull().default('shopify'),
  settings: jsonb('settings').notNull().default({}),
  status: text('status').notNull().default('new'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const storeOrders = pgTable('store_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => dropshippingStores.id, { onDelete: 'cascade' }),
  orderData: jsonb('order_data').notNull().default({}),
  revenue: decimal('revenue', { precision: 12, scale: 2 }).notNull().default('0'),
  cost: decimal('cost', { precision: 12, scale: 2 }).notNull().default('0'),
  placedAt: timestamp('placed_at').notNull().defaultNow(),
});

export const ads = pgTable('ads', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => dropshippingStores.id, { onDelete: 'cascade' }),
  platform: text('platform').notNull(),
  creativeType: text('creative_type').notNull().default('image'),
  adName: text('ad_name').notNull(),
  spend: decimal('spend', { precision: 12, scale: 2 }).notNull().default('0'),
  revenue: decimal('revenue', { precision: 12, scale: 2 }).notNull().default('0'),
  roas: real('roas').notNull().default(0),
  status: text('status').notNull().default('draft'),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export type DropshippingProductInsert = typeof dropshippingProducts.$inferInsert;
export type DropshippingProductSelect = typeof dropshippingProducts.$inferSelect;
export type ValidationResultInsert = typeof validationResults.$inferInsert;
export type ValidationResultSelect = typeof validationResults.$inferSelect;
export type DropshippingStoreInsert = typeof dropshippingStores.$inferInsert;
export type DropshippingStoreSelect = typeof dropshippingStores.$inferSelect;
export type StoreOrderInsert = typeof storeOrders.$inferInsert;
export type StoreOrderSelect = typeof storeOrders.$inferSelect;
export type AdInsert = typeof ads.$inferInsert;
export type AdSelect = typeof ads.$inferSelect;
