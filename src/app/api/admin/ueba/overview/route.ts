import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/admin-auth';
import { getUebaSecurityOverview } from '@/lib/ueba/ueba-service';

export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Security administrator privilege required.' }, { status: 403 });
  }

  try {
    const overview = await getUebaSecurityOverview();
    return NextResponse.json({
      success: true,
      overview,
    });
  } catch (err: any) {
    console.error('[API/UEBA/OVERVIEW] Error fetching overview:', err);
    return NextResponse.json({ error: 'Internal error generating security overview' }, { status: 500 });
  }
}
