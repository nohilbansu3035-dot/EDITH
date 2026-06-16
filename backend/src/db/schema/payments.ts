import { pgTable, uuid, text, decimal, timestamp, jsonb, boolean, integer } from 'drizzle-orm/pg-core';
import { users } from './users';

export const payments = pgTable('payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sourceType: text('source_type').notNull(), // 'freelance' | 'dropshipping'
  sourceId: text('source_id').notNull(),
  amount: decimal('amount', { precision: 12, scale: 2 }).notNull(),
  gatewayFee: decimal('gateway_fee', { precision: 12, scale: 2 }).notNull().default('0'),
  platformFee: decimal('platform_fee', { precision: 12, scale: 2 }).notNull().default('0'),
  netAmount: decimal('net_amount', { precision: 12, scale: 2 }).notNull(),
  status: text('status').notNull().default('pending'),
  gateway: text('gateway').notNull(),
  gatewayPaymentId: text('gateway_payment_id'),
  currency: text('currency').notNull().default('USD'),
  customerEmail: text('customer_email'),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  completedAt: timestamp('completed_at'),
});

export const invoices = pgTable('invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  paymentId: uuid('payment_id').references(() => payments.id),
  invoiceNumber: text('invoice_number').notNull().unique(),
  clientName: text('client_name').notNull(),
  clientEmail: text('client_email').notNull(),
  clientAddress: text('client_address'),
  items: jsonb('items').notNull().default([]),
  subtotal: decimal('subtotal', { precision: 12, scale: 2 }).notNull().default('0'),
  tax: decimal('tax', { precision: 12, scale: 2 }).notNull().default('0'),
  total: decimal('total', { precision: 12, scale: 2 }).notNull().default('0'),
  status: text('status').notNull().default('draft'),
  paymentLink: text('payment_link'),
  paymentDetails: jsonb('payment_details'),
  notes: text('notes'),
  pdfUrl: text('pdf_url'),
  dueDate: timestamp('due_date'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  sentAt: timestamp('sent_at'),
  paidAt: timestamp('paid_at'),
});

export const payouts = pgTable('payouts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  amount: decimal('amount', { precision: 12, scale: 2 }).notNull(),
  sourceGateway: text('source_gateway').notNull(),
  destinationBank: text('destination_bank'),
  destinationAccountLast4: text('destination_account_last4'),
  status: text('status').notNull().default('pending'),
  referenceId: text('reference_id'),
  initiatedAt: timestamp('initiated_at').notNull().defaultNow(),
  completedAt: timestamp('completed_at'),
});

export const referrals = pgTable('referrals', {
  id: uuid('id').primaryKey().defaultRandom(),
  referrerId: uuid('referrer_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  referredEmail: text('referred_email').notNull(),
  referralCode: text('referral_code').notNull().unique(),
  status: text('status').notNull().default('pending'),
  commissionEarned: decimal('commission_earned', { precision: 12, scale: 2 }).notNull().default('0'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const paymentMethods = pgTable('payment_methods', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: text('type').notNull(), // 'wire_transfer' | 'wise_transfer' | 'upi' | 'paypal' | 'stripe_link' | 'razorpay_link' | 'custom_url' | 'other'
  details: jsonb('details').notNull().default({}),
  isActive: boolean('is_active').notNull().default(true),
  isDefault: boolean('is_default').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export type PaymentInsert = typeof payments.$inferInsert;
export type PaymentSelect = typeof payments.$inferSelect;
export type InvoiceInsert = typeof invoices.$inferInsert;
export type InvoiceSelect = typeof invoices.$inferSelect;
export type PayoutInsert = typeof payouts.$inferInsert;
export type PayoutSelect = typeof payouts.$inferSelect;
export type ReferralInsert = typeof referrals.$inferInsert;
export type ReferralSelect = typeof referrals.$inferSelect;
export type PaymentMethodInsert = typeof paymentMethods.$inferInsert;
export type PaymentMethodSelect = typeof paymentMethods.$inferSelect;
