import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/admin-auth';
import { getSecurityMetrics } from '@/lib/security-monitor';

export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Admin security access required.' }, { status: 403 });
  }

  const metrics = getSecurityMetrics();
  return NextResponse.json({
    success: true,
    metrics,
  });
}
