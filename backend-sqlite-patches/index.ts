/**
 * EDITH Desktop — Backend Entry Point
 *
 * Key behaviours for Electron integration:
 *  1. Runs SQLite auto-migration before anything else.
 *  2. Starts Express on localhost:3001.
 *  3. Prints "BACKEND_READY" to stdout — Electron listens for this
 *     before opening the browser window.
 *  4. All errors are logged; the process never crashes silently.
 */

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { logger } from './utils/logger';
import { runMigrations } from './db/migrate';
import { closeDatabase } from './config/database';
import { closeRedis } from './config/redis';
import { defaultRateLimiter } from './middleware/rateLimiter';
import { globalErrorHandler, notFoundHandler } from './middleware/errorHandler';
import apiRoutes from './routes/index';
import stripeWebhook from './webhooks/stripe';
import razorpayWebhook from './webhooks/razorpay';
import { startAllWorkers, stopAllWorkers } from './queues/workers';
import { setupRepeatingJobs, closeQueues } from './queues/scheduler';

const app = express();

// ─── Security ─────────────────────────────────────────────────
app.set('trust proxy', false); // Desktop — no reverse proxy
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));

// ─── CORS — only allow our Electron renderer (localhost:3001) ──
app.use(cors({
  origin: ['http://localhost:3001', 'http://localhost:5173', 'http://127.0.0.1:3001'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
  optionsSuccessStatus: 200,
}));

// ─── Stripe webhook needs raw body ────────────────────────────
app.use('/api/v1/payment/webhook/stripe',
  express.raw({ type: 'application/json' }),
  stripeWebhook,
);
app.use('/api/v1/payment/webhook/razorpay',
  express.json(),
  razorpayWebhook,
);

// ─── Body parsers ─────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use('/api/', defaultRateLimiter);

// ─── Root info ────────────────────────────────────────────────
app.get('/', (_req, res) => {
  res.json({ name: 'EDITH Desktop Backend', version: '1.0.0', status: 'running', mode: 'desktop' });
});

// ─── All API routes ───────────────────────────────────────────
app.use('/api/v1', apiRoutes);

// ─── Error handlers ───────────────────────────────────────────
app.use(notFoundHandler);
app.use(globalErrorHandler);

// ─── Bootstrap ───────────────────────────────────────────────
async function bootstrap(): Promise<void> {
  // Step 1 — Run SQLite migration (creates DB + tables if first launch)
  try {
    runMigrations();
  } catch (err) {
    logger.error({ err }, '❌ Database migration failed');
    process.exit(1);
  }

  // Step 2 — Start background workers
  try {
    startAllWorkers();
    await setupRepeatingJobs();
  } catch (err) {
    logger.warn({ err }, '⚠️  Background workers failed to start (non-fatal)');
  }

  // Step 3 — Start HTTP server
  const PORT = env.PORT; // 3001 in desktop mode
  const server = app.listen(PORT, '127.0.0.1', () => {
    logger.info({ port: PORT }, '🚀 EDITH Desktop Backend started');

    if (env.OPENROUTER_API_KEY === 'placeholder') {
      logger.warn('⚠️  OPENROUTER_API_KEY not set — AI features disabled. Add it to .env');
    }

    // ── Signal to Electron that the backend is ready ──────
    // Electron's main.js watches stdout for this exact string
    console.log('BACKEND_READY');
  });

  // ─── Graceful shutdown ────────────────────────────────────
  async function shutdown(signal: string): Promise<void> {
    logger.info({ signal }, 'Shutting down...');
    server.close(async () => {
      await stopAllWorkers();
      await closeQueues();
      closeDatabase();
      await closeRedis();
      logger.info('Shutdown complete');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000);
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));

  // Electron sends this when the window is closed
  process.on('message', (msg) => {
    if (msg === 'shutdown') shutdown('IPC');
  });

  process.on('unhandledRejection', (reason) => {
    logger.error({ reason }, 'Unhandled rejection');
  });
  process.on('uncaughtException', (err) => {
    logger.error({ err }, 'Uncaught exception');
    process.exit(1);
  });
}

bootstrap();
