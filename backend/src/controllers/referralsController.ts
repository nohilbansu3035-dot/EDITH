import { Response } from 'express';
import { eq, sql } from 'drizzle-orm';
import { AuthRequest } from '../middleware/auth';
import { getDatabase } from '../config/database';
import { referrals } from '../db/schema/payments';
import { PayoutTracker } from '../services/payment/PayoutTracker';
import { successResponse, errorResponse } from '../types/api';
import { getCurrentUserId } from '../utils/context';
import { generateReferralCode } from '../utils/fingerprint';

const db = getDatabase();
const payoutTracker = new PayoutTracker();

export async function getReferralStats(_req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  // Ensure the user has a referral code
  const existing = await db.select().from(referrals)
    .where(eq(referrals.referrerId, userId)).limit(1);

  const [agg] = await db.select({
    totalReferrals: sql<number>`COUNT(*)`,
    completed: sql<number>`SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END)`,
    pending: sql<number>`SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END)`,
    totalCommission: sql<number>`COALESCE(SUM(CAST(commission_earned AS NUMERIC)),0)`,
  }).from(referrals).where(eq(referrals.referrerId, userId));

  const referralCode = generateReferralCode(userId);
  const referralLink = `${process.env.FRONTEND_URL}/ref/${referralCode}`;

  res.json(successResponse({
    referralCode,
    referralLink,
    totalReferrals: Number(agg?.totalReferrals ?? 0),
    completedReferrals: Number(agg?.completed ?? 0),
    pendingReferrals: Number(agg?.pending ?? 0),
    totalCommissionEarned: Number(agg?.totalCommission ?? 0),
    commissionRate: '20%',
    currency: 'USD',
  }));
}

export async function listReferrals(_req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const rows = await db.select().from(referrals)
    .where(eq(referrals.referrerId, userId))
    .orderBy(sql`created_at DESC`);
  res.json(successResponse(rows));
}

export async function withdrawCommission(req: AuthRequest, res: Response): Promise<void> {
  const { amount } = req.body as { amount: number };
  const userId = getCurrentUserId();

  const [agg] = await db.select({
    available: sql<number>`COALESCE(SUM(CAST(commission_earned AS NUMERIC)),0)`,
  }).from(referrals).where(eq(referrals.referrerId, userId));

  const available = Number(agg?.available ?? 0);
  if (amount > available) {
    res.status(400).json(errorResponse('INSUFFICIENT_COMMISSION', `Available commission: $${available}`));
    return;
  }

  const payout = await payoutTracker.inititatePayout({
    amount,
    sourceGateway: 'referral',
    destinationBank: 'Default Bank',
  });

  res.json(successResponse({ payout, withdrawn: amount, remaining: available - amount }));
}
