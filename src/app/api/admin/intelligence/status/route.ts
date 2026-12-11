import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { verifyAdmin } from '@/lib/admin-auth';
import { withTransactionSecurity } from '@/lib/security';
import { checkOllamaStatus } from '@/lib/intelligence/providers/ollama';
import { assertLoopbackUrl } from '@/lib/intelligence/security-guards';

export const GET = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'overview');
  if (!admin) {
    return NextResponse.json(
      {
        error: 'Unauthorized: Administrator authentication required.',
        code: 'ADMIN_AUTH_REQUIRED',
      },
      { status: 403 }
    );
  }

  let dbConnected = false;
  let dbLatencyMs = 0;
  try {
    const start = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    dbLatencyMs = Date.now() - start;
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  const isVercel = Boolean(process.env.VERCEL);
  let serverOllama = null;

  // On Vercel serverless, 127.0.0.1 refers to Vercel's container, not the user's Mac.
  // Only probe localhost from the server when running locally (non-Vercel).
  if (!isVercel) {
    let endpoint = 'http://127.0.0.1:11434';
    const requestedEndpoint = request.nextUrl.searchParams.get('endpoint');
    if (requestedEndpoint) {
      try {
        endpoint = assertLoopbackUrl(requestedEndpoint, 'Ollama endpoint');
      } catch (err: any) {
        return NextResponse.json(
          { error: err?.message || 'Invalid Ollama endpoint.', code: 'SSRF_BLOCKED' },
          { status: 400 }
        );
      }
    }
    serverOllama = await checkOllamaStatus(endpoint);
  }

  return NextResponse.json({
    connected: true,
    serverTime: new Date().toISOString(),
    backend: {
      online: true,
      runtime: isVercel ? 'vercel' : 'local',
    },
    database: {
      connected: dbConnected,
      latencyMs: dbLatencyMs,
    },
    admin: {
      authenticated: true,
      email: admin.email,
      role: admin.role,
      isSuperAdmin: admin.isSuperAdmin,
      permissions: admin.permissions,
    },
    localOllamaHint: isVercel ? 'browser_direct' : 'local_server',
    cloudInference: {
      available: true,
      localOnlyDefault: true,
      groqConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
    },
    ollama: serverOllama,
  });
});
