import crypto from 'node:crypto';
import Fastify, { FastifyReply, FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import prisma from '@/lib/db';
import { AdminModuleId, AdminUserContext, verifyAdminFromToken } from '@/lib/admin-auth';
import { isTokenRevoked, verifyJWTWithDatabase } from '@/lib/session-revocation';
import { registerIntelligenceRoutes } from './routes/intelligence';

declare module 'fastify' {
  interface FastifyRequest {
    adminContext?: AdminUserContext;
  }
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.tapfolio.me',
  'https://tapfolio.me',
];

function getAllowedOrigins(): Set<string> {
  const envOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  if (process.env.NODE_ENV !== 'production') {
    envOrigins.push('http://localhost:3000', 'http://127.0.0.1:3000');
  }
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...envOrigins]);
}

export function extractAuthToken(request: FastifyRequest): string | undefined {
  const cookieToken = request.cookies?.pertap_jwt;
  if (cookieToken && cookieToken.trim()) return cookieToken.trim();

  const authHeader = request.headers.authorization;
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim();
  }

  const headerToken = request.headers['x-pertap-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  return undefined;
}

export async function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
  requiredModule: AdminModuleId = 'overview'
): Promise<AdminUserContext | null> {
  const token = extractAuthToken(request);
  if (!token) {
    reply.code(401).send({ error: 'Authentication required.', code: 'UNAUTHORIZED' });
    return null;
  }

  if (await isTokenRevoked(token)) {
    reply.code(401).send({ error: 'Session has been revoked. Please sign in again.', code: 'SESSION_REVOKED' });
    return null;
  }

  const dbVerified = await verifyJWTWithDatabase(token);
  if (!dbVerified) {
    reply.code(401).send({ error: 'Session is no longer valid. Please sign in again.', code: 'SESSION_REVOKED' });
    return null;
  }

  const admin = await verifyAdminFromToken(token, requiredModule);
  if (!admin) {
    reply.code(403).send({
      error: `Forbidden: Administrator permission required (${requiredModule}).`,
      code: 'ADMIN_FORBIDDEN',
    });
    return null;
  }

  request.adminContext = admin;
  return admin;
}

export async function buildServer() {
  const allowedOrigins = getAllowedOrigins();

  const app = Fastify({
    bodyLimit: 1048576, // 1 MiB
    requestTimeout: 30000,
    genReqId: () => crypto.randomUUID(),
    logger: {
      level: process.env.LOG_LEVEL || 'info',
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers["x-pertap-token"]',
          'req.headers["x-pertap-signature"]',
          'req.body.hfToken',
          'req.body.openaiApiKey',
          'req.body.token',
        ],
        censor: '[REDACTED]',
      },
    },
  });

  await app.register(helmet, {
    contentSecurityPolicy: false, // API-only JSON service
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allow cross-origin browser requests from www.tapfolio.me (protected by strict CORS allowlist)
    hsts: { maxAge: 63072000, includeSubDomains: true, preload: true },
  });

  await app.register(cookie);

  await app.register(cors, {
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-CSRF-Token',
      'X-Requested-With',
      'X-Pertap-Token',
      'X-Pertap-Client',
    ],
    origin: (origin, cb) => {
      // Allow non-browser / health checks without Origin header
      if (!origin) return cb(null, true);
      if (allowedOrigins.has(origin)) {
        return cb(null, true);
      }
      return cb(null, false);
    },
  });

  await app.register(rateLimit, {
    max: Number(process.env.RATE_LIMIT_MAX || 120),
    timeWindow: '1 minute',
  });

  // Strict Origin validation for browser state-changing mutations (CSRF defense-in-depth)
  app.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('/api/')) {
      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    }

    const method = request.method.toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const origin = request.headers.origin;
      if (origin && !allowedOrigins.has(origin)) {
        return reply.code(403).send({
          error: `Untrusted Origin: ${origin}`,
          code: 'UNTRUSTED_ORIGIN',
        });
      }
    }
  });

  // Readiness & Neon PostgreSQL health endpoint
  app.get('/health', async (_request, reply) => {
    const start = Date.now();
    try {
      await prisma.$queryRaw`SELECT 1`;
      return reply.send({
        status: 'ok',
        service: 'tapfolio-intelligence-api',
        database: 'connected',
        dbLatencyMs: Date.now() - start,
        timestamp: new Date().toISOString(),
      });
    } catch (err: any) {
      return reply.code(503).send({
        status: 'degraded',
        service: 'tapfolio-intelligence-api',
        database: 'disconnected',
        error: 'Database connectivity check failed',
        timestamp: new Date().toISOString(),
      });
    }
  });

  await registerIntelligenceRoutes(app);

  return app;
}

async function start() {
  const app = await buildServer();
  const port = Number(process.env.PORT || 4000);
  const host = '0.0.0.0';

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Graceful shutdown initiated');
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  await app.listen({ port, host });
  app.log.info(`Tapfolio Intelligence API listening on http://${host}:${port}`);
}

if (require.main === module) {
  start().catch(async (err) => {
    console.error('Failed to start Tapfolio Intelligence API:', err);
    await prisma.$disconnect().catch(() => {});
    process.exit(1);
  });
}
