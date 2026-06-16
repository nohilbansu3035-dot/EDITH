import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { env } from './config/env';
import { logger } from './utils/logger';
import { getDatabase, closeDatabase } from './config/database';
import { getRedis, closeRedis } from './config/redis';
import { defaultRateLimiter } from './middleware/rateLimiter';
import { globalErrorHandler, notFoundHandler } from './middleware/errorHandler';
import apiRoutes from './routes/index';
import stripeWebhook from './webhooks/stripe';
import razorpayWebhook from './webhooks/razorpay';
import { requestContext } from './utils/context';

const app = express();

// ─── Request context store ────────────────────────────────────
app.use((req, res, next) => {
  requestContext.run({ req }, () => {
    next();
  });
});

// ─── Trust proxy (for Railway/Render/Fly deployments) ────────
app.set('trust proxy', 1);

// ─── Security headers ─────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));

// ─── CORS ─────────────────────────────────────────────────────
const allowedOrigins = [
  env.FRONTEND_URL,
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3000',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
];

app.use(cors({
  origin: (origin, cb) => {
    // Allow no-origin (mobile apps, Postman, curl)
    if (!origin) return cb(null, true);
    if (allowedOrigins.includes(origin) || env.NODE_ENV === 'development') {
      return cb(null, true);
    }
    cb(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
  optionsSuccessStatus: 200,
}));

// ─── Request logging ─────────────────────────────────────────
if (env.NODE_ENV !== 'test') {
  app.use(pinoHttp({
    logger,
    autoLogging: { ignore: (req) => req.url === '/api/v1/health' },
  }));
}

// ─── Webhook routes BEFORE body parsers ──────────────────────
// Stripe needs raw body for signature verification
app.use(
  '/api/v1/payment/webhook/stripe',
  express.raw({ type: 'application/json' }),
  stripeWebhook,
);
app.use(
  '/api/v1/payment/webhook/razorpay',
  express.json(),
  razorpayWebhook,
);

// ─── Body parsers ─────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ─── Rate limiting ────────────────────────────────────────────
app.use('/api/', defaultRateLimiter);

// ─── Health check (no auth) ───────────────────────────────────
app.get('/', (_req, res) => {
  res.json({ name: 'EDITH Backend', version: '1.0.0', status: 'running' });
});

// ─── API routes ───────────────────────────────────────────────
app.use('/api/v1', apiRoutes);

// ─── PWA manifest ─────────────────────────────────────────────
app.get('/manifest.json', (_req, res) => {
  res.json({
    name: 'EDITH',
    short_name: 'EDITH',
    description: 'Enhanced Digital Intelligence & Trading Hub',
    start_url: '/',
    display: 'standalone',
    background_color: '#0f0f1a',
    theme_color: '#6366f1',
    icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
  });
});

// ─── Error handlers (must be last) ───────────────────────────
app.use(notFoundHandler);
app.use(globalErrorHandler);

// ─── Bootstrap ───────────────────────────────────────────────
async function bootstrap(): Promise<void> {
  // Verify DB
  try {
    const db = getDatabase();
    logger.info('✅ Database connected');
  } catch (err) {
    logger.error({ err }, '❌ Database connection failed');
    if (env.NODE_ENV === 'production') process.exit(1);
    logger.warn('Running without database in dev mode');
  }

  // Verify Redis + start workers
  if (env.NODE_ENV !== 'test') {
    try {
      const redis = getRedis();
      await redis.ping();
      logger.info('✅ Redis connected');

      const { startAllWorkers } = await import('./queues/workers/index');
      const { setupRepeatingJobs } = await import('./queues/scheduler');
      await startAllWorkers();
      await setupRepeatingJobs();
    } catch (err) {
      logger.warn({ err }, '⚠️  Redis/Queue workers unavailable — running without background jobs');
    }
  }

  // Start server
  const server = app.listen(env.PORT, () => {
    logger.info({
      port: env.PORT,
      env: env.NODE_ENV,
      url: `http://localhost:${env.PORT}`,
    }, '🚀 EDITH Backend started');

    if (env.OPENROUTER_API_KEY === 'placeholder') {
      logger.warn('⚠️  OPENROUTER_API_KEY not set — AI features will fail. Get a free key at openrouter.ai');
    }
  });

  // ─── Graceful shutdown ────────────────────────────────────
  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated...');
    server.close(async () => {
      try {
        const { stopAllWorkers } = await import('./queues/workers/index');
        const { closeQueues } = await import('./queues/scheduler');
        await stopAllWorkers();
        await closeQueues();
      } catch { /* ignore */ }
      await closeDatabase();
      await closeRedis();
      logger.info('✅ Shutdown complete');
      process.exit(0);
    });

    setTimeout(() => {
      logger.error('Forced shutdown after 30s timeout');
      process.exit(1);
    }, 30_000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason, promise) => {
    logger.error({ reason }, 'Unhandled promise rejection');
  });

  process.on('uncaughtException', (err) => {
    logger.error({ err }, 'Uncaught exception — shutting down');
    process.exit(1);
  });
}

bootstrap().catch((err) => {
  console.error('Bootstrap failed:', err);
  process.exit(1);
});

export default app;
