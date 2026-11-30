import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/admin-auth';
import { getUserBehaviorAnalytics } from '@/lib/ueba/ueba-service';

export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Security administrator privilege required.' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const riskLevel = searchParams.get('riskLevel') || 'ALL';
  const search = searchParams.get('search') || '';
  const limit = parseInt(searchParams.get('limit') || '30', 10);
  const offset = parseInt(searchParams.get('offset') || '0', 10);

  try {
    const data = await getUserBehaviorAnalytics({
      riskLevel,
      search,
      limit,
      offset,
    });

    return NextResponse.json({
      success: true,
      ...data,
    });
  } catch (err: any) {
    console.error('[API/UEBA/USER_BEHAVIOR] Error fetching behavioral profiles:', err);
    return NextResponse.json({ error: 'Internal error loading user behavior analytics' }, { status: 500 });
  }
}
