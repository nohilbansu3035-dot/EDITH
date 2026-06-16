import { eq, sql, and, gte, inArray } from 'drizzle-orm';
import { getDatabase } from '../../config/database';
import { dropshippingStores, storeOrders, ads } from '../../db/schema/dropshipping';
import { getCurrentUserId } from '../../utils/context';
import { DropshippingAnalytics } from '../../types/dropshipping';

export class DropshippingAnalyticsService {
  private readonly db = getDatabase();

  async getOverview(): Promise<DropshippingAnalytics> {
    const allStores = await this.db
      .select()
      .from(dropshippingStores)
      .where(eq(dropshippingStores.userId, getCurrentUserId()));

    const storeIds = allStores.map((s) => s.id);

    if (storeIds.length === 0) {
      return {
        totalRevenue: 0, totalCost: 0, totalProfit: 0, totalOrders: 0,
        averageRoas: 0, activeStores: 0, topProduct: null, revenueByDay: [],
      };
    }

    // Use sql`= ANY(ARRAY[...])` for UUID[] — avoids the inArray overload mismatch
    const storeIdList = storeIds.map((id) => `'${id}'`).join(',');

    const orderAgg = await this.db
      .select({
        totalRevenue: sql<number>`COALESCE(SUM(CAST(revenue AS NUMERIC)), 0)`,
        totalCost:    sql<number>`COALESCE(SUM(CAST(cost AS NUMERIC)), 0)`,
        totalOrders:  sql<number>`COUNT(*)`,
      })
      .from(storeOrders)
      .where(sql`store_id IN (${sql.raw(storeIdList)})`);

    const adAgg = await this.db
      .select({
        avgRoas: sql<number>`COALESCE(AVG(roas), 0)`,
      })
      .from(ads)
      .where(sql`store_id IN (${sql.raw(storeIdList)})`);

    const totalRevenue = Number(orderAgg[0]?.totalRevenue ?? 0);
    const totalCost    = Number(orderAgg[0]?.totalCost    ?? 0);

    // Revenue by day (last 30 days)
    const revenueByDay = await this.db
      .select({
        date:    sql<string>`DATE(placed_at)::TEXT`,
        revenue: sql<number>`COALESCE(SUM(CAST(revenue AS NUMERIC)), 0)`,
      })
      .from(storeOrders)
      .where(
        and(
          sql`store_id IN (${sql.raw(storeIdList)})`,
          gte(storeOrders.placedAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)),
        ),
      )
      .groupBy(sql`DATE(placed_at)`)
      .orderBy(sql`DATE(placed_at)`);

    return {
      totalRevenue,
      totalCost,
      totalProfit:  totalRevenue - totalCost,
      totalOrders:  Number(orderAgg[0]?.totalOrders ?? 0),
      averageRoas:  Number(adAgg[0]?.avgRoas ?? 0),
      activeStores: allStores.filter((s) => s.status === 'active' || s.status === 'scaling').length,
      topProduct:   null,
      revenueByDay: revenueByDay.map((r) => ({ date: r.date, revenue: Number(r.revenue) })),
    };
  }

  async getStoreAnalytics(storeId: string, period = '30d') {
    const days  = period === '7d' ? 7 : period === '90d' ? 90 : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const orders = await this.db
      .select()
      .from(storeOrders)
      .where(and(eq(storeOrders.storeId, storeId), gte(storeOrders.placedAt, since)));

    const storeAds = await this.db
      .select()
      .from(ads)
      .where(eq(ads.storeId, storeId));

    const revenue  = orders.reduce((sum, o) => sum + Number(o.revenue), 0);
    const cost     = orders.reduce((sum, o) => sum + Number(o.cost),    0);
    const adSpend  = storeAds.reduce((sum, a) => sum + Number(a.spend), 0);

    return {
      period,
      orders:  orders.length,
      revenue,
      cost,
      profit:  revenue - cost - adSpend,
      adSpend,
      roas:    adSpend > 0 ? revenue / adSpend : 0,
      ads:     storeAds,
    };
  }
}