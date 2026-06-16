import { eq, and, gte, lte, sql } from 'drizzle-orm';
import { getDatabase } from '../../config/database';
import { payments, invoices } from '../../db/schema/payments';
import { getCurrentUserId } from '../../utils/context';
import { AppError } from '../../middleware/errorHandler';
import { EarningsSummary } from '../../types/payment';
import { logger } from '../../utils/logger';

export class PaymentService {
  private readonly db = getDatabase();

  async getEarnings(period: string = '30d'): Promise<EarningsSummary> {
    const days = period === '7d' ? 7 : period === '90d' ? 90 : period === '1y' ? 365 : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const agg = await this.db
      .select({
        totalRevenue: sql<number>`COALESCE(SUM(CAST(amount AS NUMERIC)), 0)`,
        totalFees: sql<number>`COALESCE(SUM(CAST(gateway_fee AS NUMERIC) + CAST(platform_fee AS NUMERIC)), 0)`,
        netEarnings: sql<number>`COALESCE(SUM(CAST(net_amount AS NUMERIC)), 0)`,
        freelanceEarnings: sql<number>`COALESCE(SUM(CASE WHEN source_type = 'freelance' THEN CAST(net_amount AS NUMERIC) ELSE 0 END), 0)`,
        dropshippingEarnings: sql<number>`COALESCE(SUM(CASE WHEN source_type = 'dropshipping' THEN CAST(net_amount AS NUMERIC) ELSE 0 END), 0)`,
      })
      .from(payments)
      .where(
        and(
          eq(payments.userId, getCurrentUserId()),
          eq(payments.status, 'completed'),
          gte(payments.createdAt, since),
        ),
      );

    const revenueByDay = await this.db
      .select({
        date: sql<string>`DATE(created_at)::TEXT`,
        amount: sql<number>`COALESCE(SUM(CAST(net_amount AS NUMERIC)), 0)`,
      })
      .from(payments)
      .where(
        and(
          eq(payments.userId, getCurrentUserId()),
          eq(payments.status, 'completed'),
          gte(payments.createdAt, since),
        ),
      )
      .groupBy(sql`DATE(created_at)`)
      .orderBy(sql`DATE(created_at)`);

    return {
      totalRevenue: Number(agg[0]?.totalRevenue ?? 0),
      totalFees: Number(agg[0]?.totalFees ?? 0),
      netEarnings: Number(agg[0]?.netEarnings ?? 0),
      freelanceEarnings: Number(agg[0]?.freelanceEarnings ?? 0),
      dropshippingEarnings: Number(agg[0]?.dropshippingEarnings ?? 0),
      pendingPayouts: 0,
      currency: 'USD',
      period,
      revenueByDay: revenueByDay.map((r) => ({ date: r.date, amount: Number(r.amount) })),
    };
  }

  async getTransactions(page: number = 1, limit: number = 20) {
    const offset = (page - 1) * limit;
    const rows = await this.db
      .select()
      .from(payments)
      .where(eq(payments.userId, getCurrentUserId()))
      .orderBy(sql`created_at DESC`)
      .limit(limit)
      .offset(offset);

    const [{ count }] = await this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(payments)
      .where(eq(payments.userId, getCurrentUserId()));

    return { rows, total: Number(count) };
  }

  async recordPayment(data: {
    sourceType: 'freelance' | 'dropshipping';
    sourceId: string;
    amount: number;
    gateway: string;
    gatewayPaymentId: string;
    currency?: string;
    customerEmail?: string;
    metadata?: Record<string, unknown>;
  }) {
    const gatewayFee = data.gateway === 'stripe'
      ? data.amount * 0.029 + 0.30
      : data.gateway === 'razorpay'
        ? data.amount * 0.02
        : 0;

    const [payment] = await this.db
      .insert(payments)
      .values({
        userId: getCurrentUserId(),
        sourceType: data.sourceType,
        sourceId: data.sourceId,
        amount: String(data.amount),
        gatewayFee: String(gatewayFee.toFixed(2)),
        platformFee: '0',
        netAmount: String((data.amount - gatewayFee).toFixed(2)),
        status: 'completed',
        gateway: data.gateway,
        gatewayPaymentId: data.gatewayPaymentId,
        currency: data.currency || 'USD',
        customerEmail: data.customerEmail || null,
        metadata: data.metadata || {},
        completedAt: new Date(),
      })
      .returning();

    logger.info({ paymentId: payment.id, amount: data.amount, gateway: data.gateway }, 'Payment recorded');
    return payment;
  }
}
