import { pgTable, uuid, text, integer, decimal, real, timestamp, jsonb } from 'drizzle-orm/pg-core';
import { users } from './users';

export const freelanceJobs = pgTable('freelance_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sourcePlatform: text('source_platform').notNull(),
  externalId: text('external_id').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  budgetMin: decimal('budget_min', { precision: 12, scale: 2 }),
  budgetMax: decimal('budget_max', { precision: 12, scale: 2 }),
  clientRating: real('client_rating'),
  deadline: timestamp('deadline'),
  tags: text('tags').array().notNull().default([]),
  aiScore: real('ai_score'),
  aiInsights: jsonb('ai_insights'),
  status: text('status').notNull().default('new'),
  rawData: jsonb('raw_data'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const proposals = pgTable('proposals', {
  id: uuid('id').primaryKey().defaultRandom(),
  jobId: uuid('job_id').notNull().references(() => freelanceJobs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  draftText: text('draft_text').notNull().default(''),
  finalText: text('final_text'),
  bidAmount: decimal('bid_amount', { precision: 12, scale: 2 }),
  deliveryDays: integer('delivery_days'),
  portfolioItems: jsonb('portfolio_items').notNull().default([]),
  status: text('status').notNull().default('draft'),
  humanModifiedAt: timestamp('human_modified_at'),
  sentAt: timestamp('sent_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const activeFreelanceJobs = pgTable('active_freelance_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  jobId: uuid('job_id').notNull().references(() => freelanceJobs.id, { onDelete: 'cascade' }),
  proposalId: uuid('proposal_id').references(() => proposals.id),
  column: text('column').notNull().default('planning'),
  subtasks: jsonb('subtasks').notNull().default([]),
  qcResults: jsonb('qc_results'),
  deliveryFiles: jsonb('delivery_files').notNull().default([]),
  deliveryMessage: text('delivery_message'),
  clientRating: real('client_rating'),
  feedback: text('feedback'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const freelanceDeliveries = pgTable('freelance_deliveries', {
  id: uuid('id').primaryKey().defaultRandom(),
  activeJobId: uuid('active_job_id').notNull().references(() => activeFreelanceJobs.id, { onDelete: 'cascade' }),
  files: jsonb('files').notNull().default([]),
  deliveryMessage: text('delivery_message').notNull().default(''),
  clientResponse: text('client_response'),
  revisionCount: integer('revision_count').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export type FreelanceJobInsert = typeof freelanceJobs.$inferInsert;
export type FreelanceJobSelect = typeof freelanceJobs.$inferSelect;
export type ProposalInsert = typeof proposals.$inferInsert;
export type ProposalSelect = typeof proposals.$inferSelect;
export type ActiveFreelanceJobInsert = typeof activeFreelanceJobs.$inferInsert;
export type ActiveFreelanceJobSelect = typeof activeFreelanceJobs.$inferSelect;
export type FreelanceDeliveryInsert = typeof freelanceDeliveries.$inferInsert;
export type FreelanceDeliverySelect = typeof freelanceDeliveries.$inferSelect;
