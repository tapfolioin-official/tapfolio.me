import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/admin-auth';
import { getThreatActivity } from '@/lib/ueba/ueba-service';

export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Security administrator privilege required.' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const category = searchParams.get('category') || 'ALL';
  const severity = searchParams.get('severity') || 'ALL';
  const search = searchParams.get('search') || '';
  const limit = parseInt(searchParams.get('limit') || '50', 10);
  const offset = parseInt(searchParams.get('offset') || '0', 10);

  try {
    const data = await getThreatActivity({
      category,
      severity,
      search,
      limit,
      offset,
    });

    return NextResponse.json({
      success: true,
      ...data,
    });
  } catch (err: any) {
    console.error('[API/UEBA/THREAT_ACTIVITY] Error fetching threat feed:', err);
    return NextResponse.json({ error: 'Internal error loading threat telemetry' }, { status: 500 });
  }
}
