import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/admin-auth';
import prisma from '@/lib/db';

export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Security administrator privilege required.' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const range = searchParams.get('range') || '24h';

  try {
    const hours = range === '7d' ? 168 : range === '48h' ? 48 : 24;
    const sinceDate = new Date(Date.now() - hours * 60 * 60 * 1000);

    const [events, alerts, riskProfiles] = await Promise.all([
      prisma.securityEvent.findMany({
        where: { createdAt: { gte: sinceDate } },
        select: { eventType: true, severity: true, createdAt: true },
      }),
      prisma.securityAlert.findMany({
        where: { createdAt: { gte: sinceDate } },
        select: { category: true, severity: true, riskScore: true, createdAt: true },
      }),
      prisma.userRiskProfile.findMany({
        select: { riskScore: true, riskLevel: true },
      }),
    ]);

    // 1. Hourly timeline buckets
    const hourlyMap: Record<string, { hour: string; totalEvents: number; threats: number; authFails: number }> = {};
    for (let i = hours - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 60 * 60 * 1000);
      const key = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:00`;
      hourlyMap[key] = { hour: key, totalEvents: 0, threats: 0, authFails: 0 };
    }

    for (const e of events) {
      const d = new Date(e.createdAt);
      const key = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:00`;
      if (hourlyMap[key]) {
        hourlyMap[key].totalEvents++;
        if (e.eventType === 'FAILED_LOGIN') hourlyMap[key].authFails++;
      }
    }

    for (const a of alerts) {
      const d = new Date(a.createdAt);
      const key = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:00`;
      if (hourlyMap[key]) {
        hourlyMap[key].threats++;
      }
    }

    // 2. Risk distribution histogram
    const riskHistogram = {
      informational: 0, // 0 - 25
      low: 0,           // 26 - 50
      medium: 0,        // 51 - 75
      high: 0,          // 76 - 89
      critical: 0,      // 90 - 100
    };

    for (const p of riskProfiles) {
      const s = p.riskScore;
      if (s >= 90) riskHistogram.critical++;
      else if (s >= 75) riskHistogram.high++;
      else if (s >= 50) riskHistogram.medium++;
      else if (s >= 25) riskHistogram.low++;
      else riskHistogram.informational++;
    }

    // 3. Category distribution
    const categoryCounts: Record<string, number> = {};
    for (const a of alerts) {
      categoryCounts[a.category] = (categoryCounts[a.category] || 0) + 1;
    }

    return NextResponse.json({
      success: true,
      timeline: Object.values(hourlyMap),
      riskHistogram,
      categoryDistribution: Object.entries(categoryCounts).map(([category, count]) => ({ category, count })),
      totalMonitoredUsers: riskProfiles.length,
    });
  } catch (err: any) {
    console.error('[API/UEBA/ANALYTICS] Error calculating analytics:', err);
    return NextResponse.json({ error: 'Internal error generating security analytics' }, { status: 500 });
  }
}
