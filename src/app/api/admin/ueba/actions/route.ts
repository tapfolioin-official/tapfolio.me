import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/admin-auth';
import { revokeAllUserSessions } from '@/lib/session-revocation';
import { blockIp, unblockIp } from '@/lib/security-monitor';
import { updateAlertStatus } from '@/lib/ueba/ueba-service';
import prisma from '@/lib/db';

export async function POST(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Security administrator privilege required.' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { action, userId, ipAddress, alertId, reason, durationHours } = body;

    // 1. Revoke User Sessions (Containment for compromised accounts)
    if (action === 'REVOKE_USER_SESSIONS' && userId) {
      await revokeAllUserSessions(Number(userId));

      if (alertId) {
        await prisma.investigationNote.create({
          data: {
            alertId,
            author: admin.email,
            note: `Manual containment executed by ${admin.email}: Revoked all active session JWTs for user ID ${userId}.`,
            actionTaken: 'CONTAINMENT_APPLIED',
          },
        });
        await updateAlertStatus(alertId, {
          status: 'CONTAINED',
          adminEmail: admin.email,
        });
      }

      return NextResponse.json({
        success: true,
        message: `Successfully revoked all active sessions for user ID ${userId}.`,
      });
    }

    // 2. Quarantine IP Address
    if (action === 'BLOCK_IP' && ipAddress) {
      const entry = blockIp(
        ipAddress,
        reason || `Manual quarantine applied via UEBA Console by ${admin.email}`,
        admin.email,
        durationHours ? Number(durationHours) : 24
      );

      if (alertId) {
        await prisma.investigationNote.create({
          data: {
            alertId,
            author: admin.email,
            note: `Manual quarantine applied by ${admin.email}: Quarantined IP ${ipAddress} for ${durationHours || 24} hours.`,
            actionTaken: 'CONTAINMENT_APPLIED',
          },
        });
        await updateAlertStatus(alertId, {
          status: 'CONTAINED',
          adminEmail: admin.email,
        });
      }

      return NextResponse.json({
        success: true,
        message: `IP ${ipAddress} has been quarantined successfully.`,
        entry,
      });
    }

    // 3. Lift IP Quarantine
    if (action === 'UNBLOCK_IP' && ipAddress) {
      const unblocked = unblockIp(ipAddress);
      return NextResponse.json({
        success: true,
        message: unblocked ? `Quarantine lifted for IP ${ipAddress}.` : `IP ${ipAddress} was not in the active quarantine list.`,
      });
    }

    // 4. Mark Alert as False Positive
    if (action === 'MARK_FALSE_POSITIVE' && alertId) {
      const updated = await updateAlertStatus(alertId, {
        status: 'FALSE_POSITIVE',
        note: reason || `Analyst ${admin.email} marked this alert as a false positive after investigation.`,
        adminEmail: admin.email,
      });

      return NextResponse.json({
        success: true,
        message: 'Alert marked as false positive and closed.',
        alert: updated,
      });
    }

    return NextResponse.json({ error: 'Unrecognized action or missing required target parameters.' }, { status: 400 });
  } catch (err: any) {
    console.error('[API/UEBA/ACTIONS] Error executing security action:', err);
    return NextResponse.json({ error: 'Internal error executing containment action.' }, { status: 500 });
  }
}
