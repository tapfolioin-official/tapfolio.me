import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/admin-auth';
import {
  getInvestigationCenter,
  updateAlertStatus,
  addIncidentNote,
  updateIncident,
} from '@/lib/ueba/ueba-service';

export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Security administrator privilege required.' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status') || 'ALL';

  try {
    const data = await getInvestigationCenter({ status });
    return NextResponse.json({
      success: true,
      ...data,
    });
  } catch (err: any) {
    console.error('[API/UEBA/INVESTIGATION] Error fetching investigation center:', err);
    return NextResponse.json({ error: 'Internal error loading investigation center' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Security administrator privilege required.' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { action, incidentId, alertId, note, actionTaken } = body;

    if (action === 'ADD_NOTE' && (incidentId || alertId) && note) {
      if (incidentId) {
        const noteRecord = await addIncidentNote(incidentId, admin.email, note, actionTaken || 'NOTE_ADDED');
        return NextResponse.json({ success: true, note: noteRecord });
      } else {
        const noteRecord = await updateAlertStatus(alertId, {
          status: 'INVESTIGATING',
          note,
          adminEmail: admin.email,
        });
        return NextResponse.json({ success: true, note: noteRecord });
      }
    }

    return NextResponse.json({ error: 'Invalid action payload' }, { status: 400 });
  } catch (err: any) {
    console.error('[API/UEBA/INVESTIGATION] Error processing investigation POST:', err);
    return NextResponse.json({ error: 'Internal error processing investigation action' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const admin = await verifyAdmin(request, 'security');
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: Security administrator privilege required.' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { type, id, status, assignedTo, note, resolutionSummary } = body;

    if (type === 'ALERT' && id) {
      const updated = await updateAlertStatus(id, {
        status,
        assignedTo,
        note,
        adminEmail: admin.email,
      });
      return NextResponse.json({ success: true, alert: updated });
    }

    if (type === 'INCIDENT' && id) {
      const updated = await updateIncident(id, {
        status,
        resolutionSummary,
        assignedAdminEmail: assignedTo,
        adminEmail: admin.email,
      });
      return NextResponse.json({ success: true, incident: updated });
    }

    return NextResponse.json({ error: 'Target type must be ALERT or INCIDENT' }, { status: 400 });
  } catch (err: any) {
    console.error('[API/UEBA/INVESTIGATION] Error updating investigation entity:', err);
    return NextResponse.json({ error: 'Internal error updating investigation record' }, { status: 500 });
  }
}
