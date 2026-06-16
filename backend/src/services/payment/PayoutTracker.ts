import { eq, sql } from 'drizzle-orm';
import { getDatabase } from '../../config/database';
import { payouts } from '../../db/schema/payments';
import { getCurrentUserId } from '../../utils/context';
import { AppError } from '../../middleware/errorHandler';
import { logger } from '../../utils/logger';

export class PayoutTracker {
  private readonly db = getDatabase();

  async inititatePayout(data: {
    amount: number;
    sourceGateway: string;
    destinationBank?: string;
    destinationAccountLast4?: string;
  }) {
    const [payout] = await this.db
      .insert(payouts)
      .values({
        userId: getCurrentUserId(),
        amount: String(data.amount),
        sourceGateway: data.sourceGateway,
        destinationBank: data.destinationBank || null,
        destinationAccountLast4: data.destinationAccountLast4 || null,
        status: 'pending',
        referenceId: `EDITH-PAYOUT-${Date.now()}`,
      })
      .returning();

    logger.info({ payoutId: payout.id, amount: data.amount }, 'Payout initiated');
    return payout;
  }

  async list() {
    return this.db
      .select()
      .from(payouts)
      .where(eq(payouts.userId, getCurrentUserId()))
      .orderBy(sql`initiated_at DESC`);
  }

  async getStats() {
    const rows = await this.db
      .select({
        status: payouts.status,
        total: sql<number>`COALESCE(SUM(CAST(amount AS NUMERIC)), 0)`,
        count: sql<number>`COUNT(*)`,
      })
      .from(payouts)
      .where(eq(payouts.userId, getCurrentUserId()))
      .groupBy(payouts.status);

    return rows.reduce(
      (acc, row) => {
        acc[row.status] = { total: Number(row.total), count: Number(row.count) };
        return acc;
      },
      {} as Record<string, { total: number; count: number }>,
    );
  }
}
