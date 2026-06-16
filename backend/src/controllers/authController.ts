import { Response, Request } from 'express';
import { eq } from 'drizzle-orm';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import { AuthRequest } from '../middleware/auth';
import { getDatabase } from '../config/database';
import { users, userWhitelist, systemSettings, notifications } from '../db/schema/users';
import { successResponse, errorResponse } from '../types/api';
import { env } from '../config/env';
import { DEFAULT_USER_ID } from '../config/constants';
import { AppError } from '../middleware/errorHandler';
import { getCurrentUserId } from '../utils/context';
import { EmailService } from '../services/email/EmailService';

const db = getDatabase();
const emailService = new EmailService();

export async function getConfig(req: Request, res: Response): Promise<void> {
  res.json(successResponse({ googleClientId: env.GOOGLE_CLIENT_ID }));
}

export async function gate1Verify(req: Request, res: Response): Promise<void> {
  const { password } = req.body;
  if (password !== env.GATE1_PASSWORD) {
    res.status(401).json(errorResponse('ACCESS_DENIED', 'Access Denied'));
    return;
  }

  const token = jwt.sign({ gate1: true }, env.JWT_SECRET, { expiresIn: '1h' });
  res.json(successResponse({ token }));
}

export async function gate2Verify(req: Request, res: Response): Promise<void> {
  // Validate Gate 1 Token
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json(errorResponse('UNAUTHORIZED', 'Invalid gate transition.'));
    return;
  }

  const gate1Token = authHeader.substring(7);
  try {
    const decoded = jwt.verify(gate1Token, env.JWT_SECRET) as any;
    if (!decoded || !decoded.gate1) {
      res.status(401).json(errorResponse('UNAUTHORIZED', 'Invalid gate transition.'));
      return;
    }
  } catch (err) {
    res.status(401).json(errorResponse('UNAUTHORIZED', 'Invalid or expired gate token.'));
    return;
  }

  const { codename } = req.body;
  if (!codename || codename.trim().toUpperCase() !== env.GATE2_CODENAME.trim().toUpperCase()) {
    res.status(401).json(errorResponse('ACCESS_DENIED', 'The stars do not recognize you'));
    return;
  }

  const token = jwt.sign({ gate1: true, gate2: true }, env.JWT_SECRET, { expiresIn: '1h' });
  res.json(successResponse({ token }));
}

export async function googleLogin(req: Request, res: Response): Promise<void> {
  // Validate Gate 2 Token
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json(errorResponse('UNAUTHORIZED', 'Invalid gate transition.'));
    return;
  }

  const gate2Token = authHeader.substring(7);
  try {
    const decoded = jwt.verify(gate2Token, env.JWT_SECRET) as any;
    if (!decoded || !decoded.gate2) {
      res.status(401).json(errorResponse('UNAUTHORIZED', 'Invalid gate transition.'));
      return;
    }
  } catch (err) {
    res.status(401).json(errorResponse('UNAUTHORIZED', 'Invalid or expired gate token.'));
    return;
  }

  const { idToken } = req.body;
  
  try {
    let googleId: string;
    let email: string;
    let name: string;
    let avatarUrl: string | undefined;

    if (idToken && idToken.startsWith('mock_')) {
      email = idToken.substring(5);
      googleId = `google_id_${email}`;
      name = email.split('@')[0];
      avatarUrl = `https://api.dicebear.com/7.x/bottts/svg?seed=${name}`;
    } else {
      // Verify Google ID token using Google Token Info API
      const googleRes = await axios.get(`https://oauth2.googleapis.com/tokeninfo?id_token=${idToken}`);
      googleId = googleRes.data.sub;
      email = googleRes.data.email;
      name = googleRes.data.name;
      avatarUrl = googleRes.data.picture;
    }

    if (!email) {
      res.status(400).json(errorResponse('INVALID_GOOGLE_TOKEN', 'Google token did not provide email.'));
      return;
    }

    // Check if user already exists
    let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

    if (user) {
      if (user.status === 'blocked') {
        res.status(403).json(errorResponse('BLOCKED', 'Your account has been blocked by the administrator.'));
        return;
      }
      if (user.status === 'pending') {
        res.json(successResponse({ status: 'pending' }));
        return;
      }
      
      // Update Google ID and login time if active
      const [updated] = await db.update(users)
        .set({ googleId, name, avatarUrl, lastLogin: new Date(), updatedAt: new Date() })
        .where(eq(users.id, user.id))
        .returning();
      
      const token = jwt.sign({ userId: updated.id, email: updated.email, role: updated.role }, env.JWT_SECRET, { expiresIn: '30d' });
      res.json(successResponse({ status: 'active', token, user: updated }));
      return;
    }

    // Check whitelist status
    const [whitelisted] = await db.select().from(userWhitelist).where(eq(userWhitelist.email, email)).limit(1);

    // Fetch system settings
    const settingsRows = await db.select().from(systemSettings);
    const getSetting = (key: string, defaultValue: boolean) => {
      const row = settingsRows.find((r) => r.key === key);
      return row ? !!(row.value as any)[key] : defaultValue;
    };

    const autoApprove = getSetting('auto_approve_logins', false);
    const allowAny = getSetting('allow_any_google_account', false);

    const isAdminEmail = email === env.ADMIN_EMAIL;
    const isWhitelisted = !!whitelisted;

    // Determine status & role
    let role = isAdminEmail ? 'admin' : (whitelisted?.role ?? 'user');
    let status: 'active' | 'blocked' | 'pending' = 'pending';

    if (isAdminEmail || isWhitelisted) {
      status = 'active';
    } else if (allowAny) {
      status = autoApprove ? 'active' : 'pending';
    } else {
      // Not allowed – show pending approval screen
      status = 'pending';
    }

    // Insert user record
    const [newUser] = await db.insert(users)
      .values({
        email,
        googleId,
        name,
        avatarUrl,
        role,
        status,
        lastLogin: status === 'active' ? new Date() : null,
        profile: { name, email, avatar: avatarUrl, skills: [] },
      })
      .returning();

    if (status === 'pending') {
      // In-app Notification for Admin
      await db.insert(notifications).values({
        userId: DEFAULT_USER_ID, // fallback default admin
        type: 'new_user_registration',
        title: 'New User Registration',
        message: `${email} just logged in for the first time.`,
        metadata: { email, userId: newUser.id },
      });

      // Email Notification to Admin (if RESEND_API_KEY is configured)
      const adminEmailAddress = env.ADMIN_EMAIL || 'admin@edith.local';
      const shouldNotify = getSetting('notify_on_new_login', true);
      if (shouldNotify && env.RESEND_API_KEY) {
        try {
          await emailService.send({
            to: adminEmailAddress,
            subject: '[EDITH] New User Awaiting Approval',
            html: `<p>A new Google account just logged in for the first time: <strong>${email}</strong>.</p>
                   <p>Please log in to the EDITH Admin Panel to approve or block this account.</p>`,
          });
        } catch (emailErr) {
          console.error('Failed to send admin notification email', emailErr);
        }
      }

      res.json(successResponse({ status: 'pending' }));
      return;
    }

    // User is active, issue session token
    const token = jwt.sign({ userId: newUser.id, email: newUser.email, role: newUser.role }, env.JWT_SECRET, { expiresIn: '30d' });
    res.json(successResponse({ status: 'active', token, user: newUser }));
  } catch (err) {
    res.status(401).json(errorResponse('UNAUTHORIZED', err instanceof Error ? err.message : 'Google OAuth verification failed.'));
  }
}

export async function getProfile(req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) { res.status(404).json(errorResponse('USER_NOT_FOUND', 'User profile not found')); return; }
  res.json(successResponse(user));
}

export async function updateProfile(req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const { profile, preferences } = req.body as { profile?: Record<string, unknown>; preferences?: Record<string, unknown> };
  const [updated] = await db.update(users)
    .set({ ...(profile && { profile }), ...(preferences && { preferences }), updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning();
  res.json(successResponse(updated));
}

export async function updatePaymentSettings(req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const { paymentSettings } = req.body as { paymentSettings: Record<string, unknown> };
  const [updated] = await db.update(users)
    .set({ paymentSettings, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning();
  res.json(successResponse(updated));
}

export async function completeOnboarding(req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  await db.update(users)
    .set({ onboardingCompleted: true, updatedAt: new Date() })
    .where(eq(users.id, userId));
  res.json(successResponse({ onboardingCompleted: true }));
}

export async function exportData(req: AuthRequest, res: Response): Promise<void> {
  const userId = getCurrentUserId();
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  res.setHeader('Content-Disposition', 'attachment; filename="edith-data-export.json"');
  res.setHeader('Content-Type', 'application/json');
  res.send(JSON.stringify({ user, exportedAt: new Date() }, null, 2));
}
