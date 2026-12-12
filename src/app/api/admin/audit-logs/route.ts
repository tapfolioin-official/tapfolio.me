import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { verifyAdmin } from '@/lib/admin-auth';

// GET /api/admin/audit-logs — List audit logs with search, module filtering, timeframes, and CSV export
export async function GET(request: NextRequest) {
  try {
    const admin = await verifyAdmin(request);
    if (!admin) {
      return NextResponse.json(
        { error: 'Unauthorized: Administrative credentials required.' },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const moduleParam = url.searchParams.get('module')?.trim();
    const searchQuery = url.searchParams.get('search')?.trim() || url.searchParams.get('q')?.trim() || '';
    const timeRange = url.searchParams.get('timeRange') || 'all';
    const format = url.searchParams.get('format');
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(5, parseInt(url.searchParams.get('limit') || '25', 10)));
    const skip = (page - 1) * limit;

    // Build Prisma where filter
    const where: any = {};

    // 1. Module filter
    if (moduleParam && moduleParam !== 'ALL' && moduleParam !== '') {
      where.module = {
        equals: moduleParam,
        mode: 'insensitive',
      };
    }

    // 2. Search query across action, targetId, targetType, ipAddress
    if (searchQuery) {
      where.OR = [
        { action: { contains: searchQuery, mode: 'insensitive' } },
        { targetId: { contains: searchQuery, mode: 'insensitive' } },
        { targetType: { contains: searchQuery, mode: 'insensitive' } },
        { ipAddress: { contains: searchQuery, mode: 'insensitive' } },
      ];
    }

    // 3. Time range filter
    const now = new Date();
    if (timeRange === '24h') {
      const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      where.createdAt = { gte: yesterday };
    } else if (timeRange === '7d') {
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      where.createdAt = { gte: sevenDaysAgo };
    } else if (timeRange === '30d') {
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      where.createdAt = { gte: thirtyDaysAgo };
    }

    // CSV Export Mode
    if (format === 'csv') {
      const exportLogs = await prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 1000,
        include: {
          admin: {
            select: {
              email: true,
              role: true,
            },
          },
        },
      });

      const csvHeader = 'ID,Timestamp,Module,Action,Target Type,Target ID,Actor,IP Address,Device\n';
      const csvRows = exportLogs.map((log) => {
        const afterObj = (log.after && typeof log.after === 'object' ? log.after : null) as Record<string, any> | null;
        const actor = log.admin?.email || afterObj?.actor || afterObj?.actorEmail || 'System';
        const clean = (val: string | null | undefined) => `"${(val || '').replace(/"/g, '""')}"`;
        return [
          log.id,
          clean(log.createdAt.toISOString()),
          clean(log.module),
          clean(log.action),
          clean(log.targetType),
          clean(log.targetId),
          clean(actor),
          clean(log.ipAddress),
          clean(log.device),
        ].join(',');
      });

      const csvContent = csvHeader + csvRows.join('\n');
      return new NextResponse(csvContent, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="tapfolio-audit-logs-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      });
    }

    // Standard JSON Response with Metrics
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [logs, total, todayCount, securityCount] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          admin: {
            select: {
              email: true,
              role: true,
            },
          },
        },
      }),
      prisma.auditLog.count({ where }),
      prisma.auditLog.count({
        where: { createdAt: { gte: twentyFourHoursAgo } },
      }),
      prisma.auditLog.count({
        where: {
          OR: [
            { module: { in: ['system', 'security', 'SYSTEM', 'SECURITY'] } },
            { action: { contains: 'ADMIN', mode: 'insensitive' } },
            { action: { contains: 'BLOCK', mode: 'insensitive' } },
          ],
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      logs,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      metrics: {
        total,
        todayCount,
        securityCount,
      },
    });
  } catch (error: any) {
    console.error('[API/ADMIN/AUDIT-LOGS] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to retrieve activity logs.' },
      { status: 500 }
    );
  }
}
