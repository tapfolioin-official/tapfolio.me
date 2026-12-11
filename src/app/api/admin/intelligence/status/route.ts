import { NextRequest, NextResponse } from 'next/server';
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

  const ollama = await checkOllamaStatus(endpoint);

  return NextResponse.json({
    connected: true,
    serverTime: new Date().toISOString(),
    admin: {
      email: admin.email,
      role: admin.role,
      isSuperAdmin: admin.isSuperAdmin,
      permissions: admin.permissions,
    },
    ollama,
  });
});
