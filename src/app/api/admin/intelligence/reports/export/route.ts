import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { verifyAdmin } from '@/lib/admin-auth';
import { withTransactionSecurity } from '@/lib/security';

export const GET = withTransactionSecurity(async (request: NextRequest) => {
  const admin = await verifyAdmin(request, 'analytics');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const period = request.nextUrl.searchParams.get('period') || 'monthly';
  const days = period === 'daily' ? 1 : period === 'weekly' ? 7 : 30;
  const now = new Date();
  const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  const [users, cards, events, tickets] = await Promise.all([
    prisma.user.count({ where: { createdAt: { gte: start } } }),
    prisma.card.count({ where: { createdAt: { gte: start } } }),
    prisma.securityEvent.count({ where: { createdAt: { gte: start } } }),
    prisma.supportTicket.count({ where: { createdAt: { gte: start } } }),
  ]);

  const rows = [
    ['Metric', 'Value', 'Period', 'WindowStart', 'WindowEnd'],
    ['New Users', String(users), period, start.toISOString(), now.toISOString()],
    ['New NFC Cards', String(cards), period, start.toISOString(), now.toISOString()],
    ['Security Events', String(events), period, start.toISOString(), now.toISOString()],
    ['Support Tickets', String(tickets), period, start.toISOString(), now.toISOString()],
  ];

  const sanitizeCsvCell = (cell: string) => {
    const safe = /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = rows.map((r) => r.map(sanitizeCsvCell).join(',')).join('\n');

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="tapfolio-intelligence-${period}-report.csv"`,
    },
  });
});
