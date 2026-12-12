import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/admin-auth';
import { getBlockedIps, blockIp, unblockIp } from '@/lib/security-monitor';
import { recordAuditLog } from '@/lib/audit';

// GET /api/admin/security/block-ip - List all blocked IPs
export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Admin security access required.' }, { status: 403 });
  }

  const blocked = getBlockedIps();
  return NextResponse.json({
    success: true,
    blockedIps: blocked,
    count: blocked.length,
  });
}

// POST /api/admin/security/block-ip - Add an IP to the blocklist
export async function POST(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Admin security access required.' }, { status: 403 });
  }

  try {
    const { ip, reason, durationHours } = await request.json();
    if (!ip || typeof ip !== 'string' || ip.trim().length === 0) {
      return NextResponse.json({ error: 'A valid IP address string is required.' }, { status: 400 });
    }

    const normalizedIp = ip.trim();
    const duration = durationHours && !isNaN(Number(durationHours)) ? Number(durationHours) : 24;

    const blockedEntry = blockIp(
      normalizedIp,
      reason || 'Manual administrative quarantine',
      admin.email || 'Admin',
      duration
    );

    void recordAuditLog({
      action: 'BLOCK_IP',
      module: 'security',
      adminId: admin.id,
      actorEmail: admin.email,
      targetType: 'BlockedIp',
      targetId: normalizedIp,
      after: { reason: reason || 'Manual administrative quarantine', durationHours: duration },
      request,
    });

    return NextResponse.json({
      success: true,
      message: `IP ${normalizedIp} has been blocked for ${duration === 0 ? 'indefinite duration' : `${duration} hours`}.`,
      blocked: blockedEntry,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to block IP.' }, { status: 500 });
  }
}

// DELETE /api/admin/security/block-ip - Remove an IP from the blocklist
export async function DELETE(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Admin security access required.' }, { status: 403 });
  }

  try {
    const { ip } = await request.json();
    if (!ip || typeof ip !== 'string' || ip.trim().length === 0) {
      return NextResponse.json({ error: 'A valid IP address string is required.' }, { status: 400 });
    }

    const unblocked = unblockIp(ip.trim());
    void recordAuditLog({
      action: 'UNBLOCK_IP',
      module: 'security',
      adminId: admin.id,
      actorEmail: admin.email,
      targetType: 'BlockedIp',
      targetId: ip.trim(),
      after: { unblocked },
      request,
    });
    return NextResponse.json({
      success: true,
      message: unblocked ? `IP ${ip.trim()} has been unblocked.` : `IP ${ip.trim()} was not found in the active blocklist.`,
      unblocked,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to unblock IP.' }, { status: 500 });
  }
}
