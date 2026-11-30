import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/admin-auth';
import { getSecurityEvents, recordSecurityEvent, SecurityEventType, SecuritySeverity } from '@/lib/security-monitor';

export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Admin security access required.' }, { status: 403 });
  }

  const url = new URL(request.url);
  const severity = url.searchParams.get('severity') || undefined;
  const eventType = url.searchParams.get('eventType') || undefined;
  const search = url.searchParams.get('search') || undefined;
  const limit = Math.min(200, Math.max(10, parseInt(url.searchParams.get('limit') || '100', 10)));

  const { events, total } = getSecurityEvents({
    severity: severity === 'ALL' ? undefined : (severity as SecuritySeverity),
    eventType: eventType === 'ALL' ? undefined : (eventType as SecurityEventType),
    search: search && search.trim().length > 0 ? search.trim() : undefined,
    limit,
  });

  return NextResponse.json({
    success: true,
    events,
    total,
  });
}

export async function POST(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Admin security access required.' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { eventType, severity, clientType, ipAddress, path, method, detail, metadata } = body;

    if (!eventType || !detail) {
      return NextResponse.json({ error: 'Missing required event fields.' }, { status: 400 });
    }

    const event = recordSecurityEvent({
      eventType: eventType as SecurityEventType,
      severity: (severity as SecuritySeverity) || 'HIGH',
      clientType: clientType || 'system',
      ipAddress: ipAddress || '127.0.0.1',
      path: path || '/api/admin/security/test',
      method: method || 'POST',
      detail,
      metadata,
    });

    return NextResponse.json({
      success: true,
      event,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to record event.' }, { status: 500 });
  }
}
