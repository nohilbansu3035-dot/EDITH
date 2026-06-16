import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

// ─── Helper: optional URL ─────────────────────────────────────
// Accepts a real URL, an empty string, or undefined/missing.
// Returns undefined for empty / missing values so downstream
// code can simply check `if (env.SUPABASE_URL)`.
const optionalUrl = z
  .string()
  .optional()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : undefined))
  .pipe(
    z
      .string()
      .url()
      .optional()
  );

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT:     z.coerce.number().default(4000),
  API_KEY:  z.string().min(1).default('edith-dev-key'),

  // Database
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://postgres:edith_secret_2024@localhost:5432/edith'),

  // ── Supabase — fully optional ────────────────────────────────
  // Leave blank or omit entirely; Supabase features are skipped.
  SUPABASE_URL:         optionalUrl,
  SUPABASE_SERVICE_KEY: z.string().optional().transform((v) => v || undefined),

  // Redis
  REDIS_URL:      z.string().default('redis://localhost:6379'),
  REDIS_PASSWORD: z.string().optional().transform((v) => v || undefined),

  // OpenRouter
  OPENROUTER_API_KEY: z.string().default(''),
  OPENROUTER_BASE_URL: z.string().url().default('https://openrouter.ai/api/v1'),
  DEFAULT_MODEL:       z.string().default('deepseek/deepseek-chat'),
  FALLBACK_MODEL:      z.string().default('openai/gpt-4o-mini'),

  // Stripe
  STRIPE_SECRET_KEY:     z.string().optional().transform((v) => v || undefined),
  STRIPE_WEBHOOK_SECRET: z.string().optional().transform((v) => v || undefined),
  STRIPE_PUBLISHABLE_KEY:z.string().optional().transform((v) => v || undefined),

  // Razorpay
  RAZORPAY_KEY_ID:        z.string().optional().transform((v) => v || undefined),
  RAZORPAY_KEY_SECRET:    z.string().optional().transform((v) => v || undefined),
  RAZORPAY_WEBHOOK_SECRET:z.string().optional().transform((v) => v || undefined),

  // Email
  RESEND_API_KEY: z.string().optional().transform((v) => v || undefined),
  EMAIL_FROM:     z.string().default('EDITH <noreply@edith.local>'),
  EMAIL_REPLY_TO: z.string().optional().transform((v) => v || undefined),

  // Storage
  STORAGE_PROVIDER: z
    .enum(['supabase', 's3', 'r2', 'local'])
    .default('local'),
  STORAGE_BUCKET: z.string().default('edith-files'),

  // AWS S3
  AWS_ACCESS_KEY_ID:    z.string().optional().transform((v) => v || undefined),
  AWS_SECRET_ACCESS_KEY:z.string().optional().transform((v) => v || undefined),
  AWS_REGION:           z.string().default('us-east-1'),
  AWS_S3_BUCKET:        z.string().optional().transform((v) => v || undefined),

  // Cloudflare R2
  R2_ACCOUNT_ID:       z.string().optional().transform((v) => v || undefined),
  R2_ACCESS_KEY_ID:    z.string().optional().transform((v) => v || undefined),
  R2_SECRET_ACCESS_KEY:z.string().optional().transform((v) => v || undefined),
  R2_BUCKET:           z.string().optional().transform((v) => v || undefined),
  R2_PUBLIC_URL:       z.string().optional().transform((v) => v || undefined),

  // App
  FRONTEND_URL:     z.string().default('http://localhost:5173'),
  MAX_FILE_SIZE_MB: z.coerce.number().default(50),
  DEFAULT_CURRENCY: z.string().default('USD'),
  DEFAULT_LANGUAGE: z.string().default('en'),

  // Cron intervals
  JOB_SCAN_INTERVAL_HOURS:        z.coerce.number().default(4),
  AD_OPTIMIZATION_INTERVAL_HOURS: z.coerce.number().default(6),

  // 3-Gate Auth & OAuth Settings
  GOOGLE_CLIENT_ID:     z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
  JWT_SECRET:           z.string().default('edith-secret-jwt-key-2026'),
  GATE1_PASSWORD:       z.string().default('NSB@3035'),
  GATE2_CODENAME:       z.string().default('STARRY NIGHT'),
  ADMIN_EMAIL:          z.string().optional().transform((v) => v || undefined),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const errors = parsed.error.flatten().fieldErrors;

  // Filter out Supabase URL errors — it is intentionally optional
  const criticalErrors = Object.fromEntries(
    Object.entries(errors).filter(([key]) => key !== 'SUPABASE_URL'),
  );

  if (Object.keys(criticalErrors).length > 0) {
    console.warn('⚠️  Some environment variables are missing or invalid:');
    console.warn(JSON.stringify(criticalErrors, null, 2));

    if (process.env.NODE_ENV === 'production') {
      console.error('❌ Refusing to start in production with invalid env');
      process.exit(1);
    }
  }
}

export const env = parsed.success
  ? parsed.data
  : envSchema.parse({});