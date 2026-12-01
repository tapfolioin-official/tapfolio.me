/**
 * TAPFOLIO — UEBA Core Service & Analytics Orchestrator
 *
 * Connects behavioral baselines, threat correlation, risk scoring, alerting,
 * and conservative containment response into a unified operations engine.
 */

import prisma from '@/lib/db';
import {
  EntityEventPayload,
  SecurityAlertData,
  SecurityIncidentData,
  UebaRiskLevel,
  UserRiskSummary,
} from './types';
import { evaluateThreatEvent } from './threat-detector';
import { recordBaselineActivity, tuneBaselineFromFalsePositive } from './baseline-engine';
import { blockIp } from '@/lib/security-monitor';
import { revokeAllUserSessions } from '@/lib/session-revocation';

/**
 * Main ingestion entry point: records an entity event, updates behavioral baselines,
 * triggers real-time threat evaluation, and records alerts or incidents if thresholds are met.
 */
export async function recordUebaEvent(event: EntityEventPayload) {
  const cleanIp = (event.ipAddress || 'unknown').split(',')[0].trim();
  const userId = event.userId;
  const path = event.path || '';

  // 1. Persist raw security event to database
  let savedEventId: string | undefined;
  try {
    const dbEvent = await prisma.securityEvent.create({
      data: {
        eventType: event.eventType,
        severity: event.severity,
        clientType: event.clientType,
        userId: event.userId,
        ipAddress: cleanIp !== 'unknown' ? cleanIp : null,
        path: event.path,
        method: event.method,
        detail: event.detail,
        metadata: event.metadata as any,
        riskScore: 0,
      },
    });
    savedEventId = dbEvent.id;
  } catch (err) {
    console.warn('[UEBA] Error persisting security event to DB:', err);
  }

  // 2. Update behavioral baseline asynchronously (with baseline poisoning resistance)
  const SUSPICIOUS_EVENT_TYPES = new Set([
    'FAILED_LOGIN',
    'HMAC_MISMATCH',
    'REPLAY_ATTACK',
    'CSRF_VIOLATION',
    'RATE_LIMIT_EXCEEDED',
    'UNTRUSTED_ORIGIN',
    'PRIVILEGE_ESCALATION',
    'UNAUTHORIZED_ACCESS',
    'REQUEST_SPIKE',
    'BOT_DETECTED',
    'DATA_EXFILTRATION',
  ]);
  const isSuspiciousEvent = SUSPICIOUS_EVENT_TYPES.has(event.eventType) || event.severity === 'HIGH' || event.severity === 'CRITICAL';

  if (userId) {
    recordBaselineActivity('USER', `user:${userId}`, {
      ipAddress: cleanIp,
      device: event.metadata?.userAgent,
      isSuccessfulAuth: event.eventType === 'LOGIN_SUCCESS' ? true : event.eventType === 'FAILED_LOGIN' ? false : undefined,
      isSuspicious: isSuspiciousEvent,
      isVerifiedActivity: !isSuspiciousEvent,
    }).catch(() => {});
  }
  if (cleanIp !== 'unknown') {
    recordBaselineActivity('IP', `ip:${cleanIp}`, {
      ipAddress: cleanIp,
      isSuspicious: isSuspiciousEvent,
      isVerifiedActivity: !isSuspiciousEvent,
    }).catch(() => {});
  }

  // 3. Evaluate threat rules and correlated patterns
  const threatResult = await evaluateThreatEvent(event);

  if (threatResult.detected && threatResult.category) {
    const riskScore = threatResult.riskScore || 60;
    const severity = threatResult.severity || 'MEDIUM';

    // Update risk score on the raw event if created
    if (savedEventId) {
      prisma.securityEvent
        .update({
          where: { id: savedEventId },
          data: { riskScore },
        })
        .catch(() => {});
    }

    // Check for existing open alert for same entity and category within 30 minutes to deduplicate
    let alertRecord: any;
    try {
      const halfHourAgo = new Date(Date.now() - 30 * 60 * 1000);
      const existingAlert = await prisma.securityAlert.findFirst({
        where: {
          category: threatResult.category,
          entityId: userId ? `user:${userId}` : `ip:${cleanIp}`,
          status: { in: ['NEW', 'INVESTIGATING'] },
          createdAt: { gte: halfHourAgo },
        },
      });

      if (existingAlert) {
        // Increment risk score and append evidence to existing active alert
        const currentRelated = Array.isArray(existingAlert.relatedEventIds)
          ? (existingAlert.relatedEventIds as string[])
          : [];
        const nextRelated = savedEventId
          ? Array.from(new Set([...currentRelated, savedEventId]))
          : currentRelated;

        alertRecord = await prisma.securityAlert.update({
          where: { id: existingAlert.id },
          data: {
            riskScore: Math.min(100, existingAlert.riskScore + 5),
            severity: existingAlert.riskScore + 5 >= 90 ? 'CRITICAL' : existingAlert.severity,
            relatedEventIds: nextRelated as any,
            updatedAt: new Date(),
          },
        });
      } else {
        // Create new SecurityAlert
        alertRecord = await prisma.securityAlert.create({
          data: {
            title: threatResult.title || `${threatResult.category} Threat Detected`,
            category: threatResult.category,
            severity,
            riskScore,
            entityType: userId ? 'USER' : 'IP',
            entityId: userId ? `user:${userId}` : `ip:${cleanIp}`,
            userId: userId || null,
            ipAddress: cleanIp !== 'unknown' ? cleanIp : null,
            description: threatResult.description || event.detail,
            explanation: threatResult.explanation,
            evidence: threatResult.evidence as any,
            relatedEventIds: savedEventId ? [savedEventId] : [],
            recommendedResponse: threatResult.recommendedResponse,
            status: 'NEW',
          },
        });
      }
    } catch (err) {
      console.error('[UEBA] Error creating/updating security alert in DB:', err);
    }

    // 4. Update user risk profile if associated with a user
    if (userId) {
      updateUserRiskScore(userId, riskScore, threatResult.category).catch(() => {});
    }

    // 5. Escalate to Security Incident if Critical or high-impact account takeover
    if (severity === 'CRITICAL' || threatResult.category === 'ACCOUNT_TAKEOVER' || threatResult.category === 'PRIVILEGE_ESCALATION') {
      escalateToIncident(alertRecord, threatResult).catch(() => {});
    }

    // 6. Execute conservative automated response safeguards if instructed
    if (threatResult.autoAction) {
      executeConservativeSafeguard(threatResult.autoAction, {
        userId,
        ipAddress: cleanIp,
        category: threatResult.category,
        alertId: alertRecord?.id,
      }).catch(() => {});
    }
  }
}

/**
 * Escalates a high-severity alert to a tracked Security Incident.
 */
async function escalateToIncident(alert: any, threat: any) {
  if (!alert) return;
  try {
    const existingOpenIncident = await prisma.securityIncident.findFirst({
      where: {
        status: { in: ['OPEN', 'INVESTIGATING'] },
        affectedEntities: {
          array_contains: [{ type: alert.entityType, id: alert.entityId }],
        },
      },
    });

    if (existingOpenIncident) {
      await prisma.securityAlert.update({
        where: { id: alert.id },
        data: { incidentId: existingOpenIncident.id },
      });
      return;
    }

    const count = await prisma.securityIncident.count();
    const incidentNumber = `INC-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const incident = await prisma.securityIncident.create({
      data: {
        incidentNumber,
        title: threat.title || alert.title,
        summary: threat.description || alert.description,
        severity: alert.severity || 'HIGH',
        status: 'OPEN',
        affectedEntities: [{ type: alert.entityType, id: alert.entityId }],
        containmentApplied: false,
      },
    });

    await prisma.securityAlert.update({
      where: { id: alert.id },
      data: { incidentId: incident.id },
    });

    // Create initial investigation note
    await prisma.investigationNote.create({
      data: {
        incidentId: incident.id,
        author: 'SYSTEM_UEBA',
        note: `Incident automatically opened by UEBA Threat Detection Engine. Severity: ${alert.severity}. Category: ${alert.category}.`,
        actionTaken: 'INCIDENT_OPENED',
      },
    });
  } catch (err) {
    console.warn('[UEBA] Error escalating to incident:', err);
  }
}

/**
 * Updates a user's calculated risk profile in PostgreSQL.
 */
async function updateUserRiskScore(userId: number, eventRiskScore: number, category: string) {
  try {
    const existing = await prisma.userRiskProfile.findUnique({
      where: { userId },
    });

    const newAnomalyCount = (existing?.anomalyCount || 0) + 1;
    // Moving average risk score weighting recent detections
    const calculatedScore = existing
      ? Math.min(100, Math.round(existing.riskScore * 0.7 + eventRiskScore * 0.3))
      : eventRiskScore;

    const riskLevel: UebaRiskLevel =
      calculatedScore >= 90
        ? 'CRITICAL'
        : calculatedScore >= 75
        ? 'HIGH'
        : calculatedScore >= 50
        ? 'MEDIUM'
        : calculatedScore >= 25
        ? 'LOW'
        : 'INFORMATIONAL';

    await prisma.userRiskProfile.upsert({
      where: { userId },
      update: {
        riskScore: calculatedScore,
        riskLevel,
        anomalyCount: newAnomalyCount,
        lastEvaluatedAt: new Date(),
      },
      create: {
        userId,
        riskScore: calculatedScore,
        riskLevel,
        anomalyCount: 1,
        lastEvaluatedAt: new Date(),
      },
    });
  } catch (err) {
    // Ignore db blip
  }
}

/**
 * Executes conservative, non-destructive automated response actions.
 * Never bans a user outright; requires human SOC analyst approval for destructive containment.
 */
async function executeConservativeSafeguard(
  action: string,
  target: { userId?: number; ipAddress?: string; category?: string; alertId?: string }
) {
  try {
    if (action === 'REVOKE_SESSION' && target.userId) {
      await revokeAllUserSessions(target.userId);
      console.warn(`[UEBA/RESPONSE] Active sessions revoked for user ${target.userId} due to ${target.category}`);
      if (target.alertId) {
        await prisma.investigationNote.create({
          data: {
            alertId: target.alertId,
            author: 'SYSTEM_RESPONSE',
            note: `Automated containment executed: Revoked active session JWTs for user ${target.userId} to halt potential takeover.`,
            actionTaken: 'CONTAINMENT_APPLIED',
          },
        });
      }
    } else if (action === 'BLOCK_IP' && target.ipAddress && target.ipAddress !== '127.0.0.1' && target.ipAddress !== 'unknown') {
      blockIp(target.ipAddress, `Auto-containment: UEBA flagged high-confidence ${target.category}`, 'SYSTEM_UEBA', 12);
      console.warn(`[UEBA/RESPONSE] IP ${target.ipAddress} temporarily quarantined for 12 hours.`);
      if (target.alertId) {
        await prisma.investigationNote.create({
          data: {
            alertId: target.alertId,
            author: 'SYSTEM_RESPONSE',
            note: `Automated containment executed: Quarantined IP ${target.ipAddress} for 12 hours.`,
            actionTaken: 'CONTAINMENT_APPLIED',
          },
        });
      }
    }
  } catch (err) {
    console.error('[UEBA/RESPONSE] Error executing safeguard:', err);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// DASHBOARD & TELEMETRY QUERY SERVICES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Retrieves aggregate overview metrics for the Security & UEBA Overview dashboard.
 */
export async function getUebaSecurityOverview() {
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [
    totalEvents24h,
    criticalAlertsCount,
    activeAlertsCount,
    suspiciousAccountsCount,
    failedLogins24h,
    apiAnomalies24h,
    recentIncidents,
    alertsByCategory,
  ] = await Promise.all([
    prisma.securityEvent.count({ where: { createdAt: { gte: oneDayAgo } } }).catch(() => 0),
    prisma.securityAlert.count({ where: { severity: 'CRITICAL', status: { in: ['NEW', 'INVESTIGATING'] } } }).catch(() => 0),
    prisma.securityAlert.count({ where: { status: { in: ['NEW', 'INVESTIGATING'] } } }).catch(() => 0),
    prisma.userRiskProfile.count({ where: { riskLevel: { in: ['HIGH', 'CRITICAL'] } } }).catch(() => 0),
    prisma.securityEvent.count({ where: { eventType: 'FAILED_LOGIN', createdAt: { gte: oneDayAgo } } }).catch(() => 0),
    prisma.securityEvent.count({
      where: {
        eventType: { in: ['HMAC_MISMATCH', 'REPLAY_ATTACK', 'RATE_LIMIT_EXCEEDED', 'CSRF_VIOLATION'] },
        createdAt: { gte: oneDayAgo },
      },
    }).catch(() => 0),
    prisma.securityIncident.findMany({
      take: 6,
      orderBy: { createdAt: 'desc' },
      include: { alerts: { select: { id: true, title: true, category: true, severity: true } } },
    }).catch(() => []),
    prisma.securityAlert.groupBy({
      by: ['category'],
      _count: { category: true },
      where: { createdAt: { gte: sevenDaysAgo } },
    }).catch(() => []),
  ]);

  // Overall security posture calculation
  let overallStatus: 'NORMAL' | 'ELEVATED' | 'HIGH_ALERT' = 'NORMAL';
  if (criticalAlertsCount > 0 || suspiciousAccountsCount >= 3) {
    overallStatus = 'HIGH_ALERT';
  } else if (activeAlertsCount >= 3 || apiAnomalies24h > 10) {
    overallStatus = 'ELEVATED';
  }

  return {
    overallStatus,
    totalEvents24h,
    activeAlertsCount,
    criticalAlertsCount,
    suspiciousAccountsCount,
    failedLogins24h,
    apiAnomalies24h,
    recentIncidents,
    categoryDistribution: alertsByCategory.map((g) => ({ category: g.category, count: g._count.category })),
  };
}

/**
 * Retrieves the threat activity feed with optional category, severity, and text search filters.
 */
export async function getThreatActivity(options?: {
  category?: string;
  severity?: string;
  search?: string;
  limit?: number;
  offset?: number;
}) {
  const where: any = {};
  if (options?.category && options.category !== 'ALL') {
    where.category = options.category;
  }
  if (options?.severity && options.severity !== 'ALL') {
    where.severity = options.severity;
  }
  if (options?.search) {
    const q = options.search.trim();
    where.OR = [
      { title: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { ipAddress: { contains: q, mode: 'insensitive' } },
      { entityId: { contains: q, mode: 'insensitive' } },
    ];
  }

  const limit = options?.limit || 50;
  const offset = options?.offset || 0;

  const [alerts, total] = await Promise.all([
    prisma.securityAlert.findMany({
      where,
      take: limit,
      skip: offset,
      orderBy: { createdAt: 'desc' },
      include: { notes: { orderBy: { createdAt: 'desc' }, take: 5 } },
    }),
    prisma.securityAlert.count({ where }),
  ]);

  return { alerts, total };
}

/**
 * Retrieves user behavioral risk profiles and session timelines.
 */
export async function getUserBehaviorAnalytics(options?: {
  search?: string;
  riskLevel?: string;
  limit?: number;
  offset?: number;
}) {
  const where: any = {};
  if (options?.riskLevel && options.riskLevel !== 'ALL') {
    where.riskLevel = options.riskLevel;
  }
  if (options?.search) {
    const q = options.search.trim();
    where.user = {
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ],
    };
  }

  const limit = options?.limit || 25;
  const offset = options?.offset || 0;

  const [profiles, total] = await Promise.all([
    prisma.userRiskProfile.findMany({
      where,
      take: limit,
      skip: offset,
      orderBy: { riskScore: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            createdAt: true,
          },
        },
      },
    }),
    prisma.userRiskProfile.count({ where }),
  ]);

  // Transform to clean DTO
  const userSummaries: UserRiskSummary[] = profiles.map((p) => ({
    userId: p.userId,
    name: p.user?.name || 'Unknown',
    email: p.user?.email || 'Unknown',
    riskScore: p.riskScore,
    riskLevel: p.riskLevel as UebaRiskLevel,
    anomalyCount: p.anomalyCount,
    failedLogins24h: p.failedLogins24h,
    lastActive: p.lastEvaluatedAt.toISOString(),
    recentAlertsCount: p.anomalyCount,
    activeRestrictions: p.activeRestrictions as Record<string, any>,
    knownDevices: (p.unusualDevices as string[]) || [],
    knownIps: (p.unusualIps as string[]) || [],
  }));

  return { users: userSummaries, total };
}

/**
 * Retrieves Investigation Centre data: Incidents, open alerts, and audit trails.
 */
export async function getInvestigationCenter(options?: { status?: string; limit?: number }) {
  const where: any = {};
  if (options?.status && options.status !== 'ALL') {
    where.status = options.status;
  }

  const [incidents, unassignedAlerts] = await Promise.all([
    prisma.securityIncident.findMany({
      where,
      take: options?.limit || 30,
      orderBy: { createdAt: 'desc' },
      include: {
        alerts: { orderBy: { createdAt: 'desc' } },
        notes: { orderBy: { createdAt: 'desc' } },
      },
    }),
    prisma.securityAlert.findMany({
      where: { incidentId: null, status: 'NEW' },
      take: 20,
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  return { incidents, unassignedAlerts };
}

/**
 * Updates an alert status, assigns to an admin, or marks as a false positive.
 */
export async function updateAlertStatus(
  alertId: string,
  data: {
    status: 'NEW' | 'INVESTIGATING' | 'CONTAINED' | 'RESOLVED' | 'FALSE_POSITIVE';
    assignedTo?: string;
    note?: string;
    adminEmail: string;
  }
) {
  const updated = await prisma.securityAlert.update({
    where: { id: alertId },
    data: {
      status: data.status,
      assignedTo: data.assignedTo !== undefined ? data.assignedTo : undefined,
      updatedAt: new Date(),
    },
  });

  if (data.note || data.status) {
    await prisma.investigationNote.create({
      data: {
        alertId,
        author: data.adminEmail,
        note: data.note || `Alert status transitioned to ${data.status} by ${data.adminEmail}.`,
        actionTaken: data.status === 'FALSE_POSITIVE' ? 'FALSE_POSITIVE_FLAGGED' : 'STATUS_CHANGED',
      },
    });
  }

  if (data.status === 'FALSE_POSITIVE') {
    await tuneBaselineFromFalsePositive(alertId);
  }

  return updated;
}

/**
 * Adds an investigation note to an incident.
 */
export async function addIncidentNote(incidentId: string, author: string, note: string, actionTaken = 'NOTE_ADDED') {
  return prisma.investigationNote.create({
    data: {
      incidentId,
      author,
      note,
      actionTaken,
    },
  });
}

/**
 * Resolves or updates a security incident.
 */
export async function updateIncident(
  incidentId: string,
  data: {
    status?: 'OPEN' | 'INVESTIGATING' | 'CONTAINED' | 'RESOLVED' | 'CLOSED';
    resolutionSummary?: string;
    assignedAdminEmail?: string;
    adminEmail: string;
  }
) {
  const isResolving = data.status === 'RESOLVED' || data.status === 'CLOSED';

  const updated = await prisma.securityIncident.update({
    where: { id: incidentId },
    data: {
      status: data.status,
      resolutionSummary: data.resolutionSummary,
      assignedAdminEmail: data.assignedAdminEmail,
      resolvedAt: isResolving ? new Date() : undefined,
      updatedAt: new Date(),
    },
  });

  await prisma.investigationNote.create({
    data: {
      incidentId,
      author: data.adminEmail,
      note: data.resolutionSummary
        ? `Incident resolved with summary: ${data.resolutionSummary}`
        : `Incident status updated to ${data.status} by ${data.adminEmail}`,
      actionTaken: isResolving ? 'INCIDENT_RESOLVED' : 'STATUS_CHANGED',
    },
  });

  return updated;
}
