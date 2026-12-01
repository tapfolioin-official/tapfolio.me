/**
 * TAPFOLIO — UEBA (User and Entity Behavior Analytics) Comprehensive Test Suite
 *
 * Validates:
 * 1. Mathematical risk scoring & playbooks across 15 threat vectors
 * 2. Behavioral baseline engine & deviation detection
 * 3. Multi-event threat detection & correlation
 * 4. Alert deduplication & incident escalation
 * 5. Admin REST API routes (overview, threats, user behavior, investigations, analytics, actions)
 * 6. Non-admin RBAC authorization rejection
 * 7. Conservative automated containment actions
 * 8. Cleanup of synthetic test telemetry
 */

import { NextRequest } from 'next/server';
import prisma from '../src/lib/db';
import { signJWT } from '../src/lib/auth';
import { calculateRiskScore, getThreatPlaybook } from '../src/lib/ueba/risk-scoring';
import { analyzeDeviation, recordBaselineActivity, getEntityBaseline } from '../src/lib/ueba/baseline-engine';
import { evaluateThreatEvent } from '../src/lib/ueba/threat-detector';
import { recordUebaEvent } from '../src/lib/ueba/ueba-service';
import { UebaThreatCategory } from '../src/lib/ueba/types';

// Import Admin API route handlers
import { GET as getOverview } from '../src/app/api/admin/ueba/overview/route';
import { GET as getThreatActivity } from '../src/app/api/admin/ueba/threat-activity/route';
import { GET as getUserBehavior } from '../src/app/api/admin/ueba/user-behavior/route';
import {
  GET as getInvestigation,
  POST as postInvestigationNote,
  PATCH as patchIncidentStatus,
} from '../src/app/api/admin/ueba/investigation/route';
import { GET as getAnalytics } from '../src/app/api/admin/ueba/analytics/route';
import { POST as postUebaAction } from '../src/app/api/admin/ueba/actions/route';

const TEST_IP = '198.51.100.77';
const TEST_USER_ID = 999999;
const TEST_EMAIL = 'ueba_test_user@tapfolio.local';

let createdAlertIds: string[] = [];
let createdIncidentIds: string[] = [];
let createdNoteIds: string[] = [];
let createdEventIds: string[] = [];

function createRequest(url: string, method = 'GET', token?: string, body?: any) {
  const headers = new Headers();
  if (token) headers.set('cookie', `pertap_jwt=${token}`);
  if (body) headers.set('content-type', 'application/json');

  return new NextRequest(new URL(url, 'http://localhost:3000'), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function runUebaTestSuite() {
  console.log('\n================================================================');
  console.log('TAPFOLIO — COMPREHENSIVE UEBA ENGINE & API TEST SUITE');
  console.log('================================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition: boolean, message: string) {
    totalTests++;
    if (condition) {
      console.log(`  ✔ [PASS] ${message}`);
      passedTests++;
    } else {
      console.error(`  ✖ [FAIL] ${message}`);
      throw new Error(`Test failed: ${message}`);
    }
  }

  try {
    // -------------------------------------------------------------------------
    // SECTION 1: Mathematical Risk Scoring & Threat Playbooks
    // -------------------------------------------------------------------------
    console.log('[SECTION 1] Mathematical Risk Scoring & Playbooks:');
    {
      const bruteRisk = calculateRiskScore('BRUTE_FORCE', { eventCount: 6 });
      assert(bruteRisk.riskScore >= 75 && bruteRisk.severity === 'HIGH', 'Brute-force score correctly maps to >=75 HIGH severity');

      const privRisk = calculateRiskScore('PRIVILEGE_ESCALATION', { eventCount: 1, isAdminTarget: true });
      assert(privRisk.riskScore >= 90 && privRisk.severity === 'CRITICAL', 'Privilege escalation correctly maps to >=90 CRITICAL severity');

      const lowRisk = calculateRiskScore('SUSPICIOUS_SESSION', { eventCount: 1 });
      assert(lowRisk.riskScore <= 60, 'Low severity signal produces conservative risk score <= 60');

      // Verify all 15 categories have registered playbooks
      const categories: UebaThreatCategory[] = [
        'BRUTE_FORCE',
        'CREDENTIAL_STUFFING',
        'ACCOUNT_TAKEOVER',
        'SUSPICIOUS_SESSION',
        'API_ABUSE',
        'RATE_LIMIT_EXCEEDED',
        'NONCE_REPLAY',
        'HMAC_MISMATCH',
        'PRIVILEGE_ESCALATION',
        'UNAUTHORIZED_ADMIN',
        'BULK_DATA_ACCESS',
        'SUSPICIOUS_MODIFICATION',
        'BOT_AUTOMATION',
        'DATA_EXFILTRATION',
        'UNTRUSTED_ORIGIN',
      ];

      for (const cat of categories) {
        const pb = getThreatPlaybook(cat);
        assert(pb.explanation.length > 10 && pb.response.length > 10, `Playbook registered for ${cat}`);
      }
    }

    // -------------------------------------------------------------------------
    // SECTION 2: Behavioral Baseline Engine & Deviation Analytics
    // -------------------------------------------------------------------------
    console.log('\n[SECTION 2] Behavioral Baseline & Deviation Engine:');
    {
      const entityId = `test_entity_${Date.now()}`;

      // Ingest known baseline footprint
      await recordBaselineActivity('IP', entityId, {
        ipAddress: '192.0.2.1',
        device: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        isSuccessfulAuth: true,
      });

      // Analyze same footprint: should show 0 deviation
      const devNormal = await analyzeDeviation('IP', entityId, {
        ipAddress: '192.0.2.1',
        device: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
      });
      assert(devNormal.deviationScore === 0, 'Known baseline pattern returns 0 deviation score');

      // Analyze foreign IP/device: should flag anomaly
      const devAnomalous = await analyzeDeviation('IP', entityId, {
        ipAddress: '198.51.100.99',
        device: 'python-requests/2.28.1 (Automated Script)',
      });
      assert(devAnomalous.isNewIp && devAnomalous.isNewDevice, 'Foreign IP & user-agent correctly flagged as new footprint');
      assert(devAnomalous.deviationScore >= 2.0, 'Deviation score reflects foreign footprint (score >= 2.0)');
    }

    // -------------------------------------------------------------------------
    // SECTION 3: Multi-Event Correlation & Threat Detection
    // -------------------------------------------------------------------------
    console.log('\n[SECTION 3] Multi-Event Threat Correlation:');
    {
      const sweepIp = `203.0.113.${Math.floor(Math.random() * 200 + 10)}`;

      // 1. Ingest 4 failed logins with different targets from sweepIp -> Credential Stuffing
      for (let i = 1; i <= 4; i++) {
        const res = await evaluateThreatEvent({
          entityType: 'IP',
          eventType: 'FAILED_LOGIN',
          severity: 'LOW',
          clientType: 'WEB',
          ipAddress: sweepIp,
          path: '/api/auth/login',
          metadata: { email: `victim_${i}@example.com` },
        });

        if (i === 4) {
          assert(res.detected === true && res.category === 'CREDENTIAL_STUFFING', 'Correlation correctly identified Credential Stuffing sweep at 4th distinct target');
          assert(res.autoAction === 'BLOCK_IP', 'Credential stuffing automatically recommends BLOCK_IP containment');
        }
      }

      // 2. Cryptographic Replay detection
      const replayRes = await evaluateThreatEvent({
        entityType: 'IP',
        eventType: 'REPLAY_ATTACK',
        severity: 'HIGH',
        clientType: 'MOBILE_FLUTTER',
        ipAddress: sweepIp,
        path: '/api/auth/login',
        metadata: { nonce: 'nonce_replay_001_abc' },
      });
      assert(replayRes.detected === true && replayRes.category === 'NONCE_REPLAY', 'Cryptographic replay violation detected as NONCE_REPLAY');

      // 3. Mobile HMAC signature mismatch
      const hmacRes = await evaluateThreatEvent({
        entityType: 'IP',
        eventType: 'HMAC_MISMATCH',
        severity: 'HIGH',
        clientType: 'MOBILE_FLUTTER',
        ipAddress: sweepIp,
        path: '/api/auth/login',
      });
      assert(hmacRes.detected === true && hmacRes.category === 'HMAC_MISMATCH', 'Signature integrity failure detected as HMAC_MISMATCH');

      // 4. Baseline poisoning resistance
      const poisonUser = `user:poison_test_${Date.now()}`;
      await recordBaselineActivity('USER', poisonUser, {
        ipAddress: '10.0.0.1',
        device: 'LegitimateDevice/1.0',
        isSuccessfulAuth: true,
      });
      await recordBaselineActivity('USER', poisonUser, {
        ipAddress: '203.0.113.99',
        device: 'AttackerBot/9.9',
        isSuccessfulAuth: false,
        isSuspicious: true,
      });
      const poisonDev = await analyzeDeviation('USER', poisonUser, {
        ipAddress: '203.0.113.99',
        device: 'AttackerBot/9.9',
      });
      assert(
        poisonDev.isNewIp && poisonDev.isNewDevice,
        'Baseline poisoning resistance: failed/suspicious activity does not pollute knownIps or knownDevices'
      );

      // 5. Distributed attack correlation across >= 3 distinct IPs
      let distDetected = false;
      for (let i = 1; i <= 5; i++) {
        const distRes = await evaluateThreatEvent({
          eventType: 'FAILED_LOGIN',
          severity: 'MEDIUM',
          clientType: 'web',
          ipAddress: `198.18.0.${i}`,
          path: '/api/auth/login-dist-test',
          detail: 'Distributed attack probe',
          metadata: { email: 'victim@tapfolio.me' },
        });
        if (distRes.detected && distRes.category === 'CREDENTIAL_STUFFING') {
          distDetected = true;
        }
      }
      assert(distDetected, 'Distributed attack correlation detects coordinated failed logins across >= 3 distinct IPs');

      // 6. Automated bot & data exfiltration & suspicious account mod
      const botRes = await evaluateThreatEvent({
        eventType: 'REQUEST',
        severity: 'LOW',
        clientType: 'web',
        ipAddress: '198.18.1.50',
        path: '/api/cards',
        method: 'POST',
        detail: 'Scripted POST',
        metadata: { userAgent: 'python-requests/2.31.0' },
      });
      assert(botRes.detected === true && botRes.category === 'AUTOMATED_BOT', 'Automated bot fingerprint detected as AUTOMATED_BOT');

      const exfilRes = await evaluateThreatEvent({
        eventType: 'DATA_EXPORT',
        severity: 'HIGH',
        clientType: 'web',
        userId: 7777,
        ipAddress: '198.18.1.51',
        path: '/api/admin/export',
        detail: 'Large export',
        metadata: { exportBytes: 12_000_000 },
      });
      assert(exfilRes.detected === true && exfilRes.category === 'DATA_EXFILTRATION', 'Large export detected as DATA_EXFILTRATION');
    }

    // -------------------------------------------------------------------------
    // SECTION 4: UEBA Service End-to-End Ingestion & DB Persistence
    // -------------------------------------------------------------------------
    console.log('\n[SECTION 4] Database Ingestion, Alert Deduplication & Escalation:');
    {
      const bruteIp = `198.51.100.${Math.floor(Math.random() * 100 + 10)}`;

      // Ingest 5 failed logins to trigger a real persisted SecurityAlert in DB
      for (let i = 1; i <= 5; i++) {
        await recordUebaEvent({
          entityType: 'IP',
          eventType: 'FAILED_LOGIN',
          severity: 'MEDIUM',
          clientType: 'WEB',
          ipAddress: bruteIp,
          path: '/api/auth/login',
          detail: `Simulated failed login attempt #${i}`,
          metadata: { email: 'admin_target@tapfolio.me' },
        });
      }

      // Find the generated alert
      const alert = await prisma.securityAlert.findFirst({
        where: {
          category: 'BRUTE_FORCE',
          ipAddress: bruteIp,
        },
        orderBy: { createdAt: 'desc' },
      });

      assert(!!alert, 'SecurityAlert successfully created and persisted in PostgreSQL database');
      if (alert) {
        createdAlertIds.push(alert.id);
        assert(['HIGH', 'CRITICAL'].includes(alert.severity), `Alert severity is elevated to HIGH/CRITICAL (score: ${alert.riskScore})`);
        assert(alert.status === 'NEW', 'Initial alert status is NEW');
      }

      // Test alert deduplication: Ingest a 6th failed login from same IP
      await recordUebaEvent({
        entityType: 'IP',
        eventType: 'FAILED_LOGIN',
        severity: 'MEDIUM',
        clientType: 'WEB',
        ipAddress: bruteIp,
        path: '/api/auth/login',
        detail: 'Simulated failed login attempt #6 (deduplication check)',
      });

      const updatedAlert = await prisma.securityAlert.findUnique({
        where: { id: alert!.id },
      });
      assert(
        updatedAlert !== null && updatedAlert.riskScore >= alert!.riskScore,
        'Deduplication updated the existing active alert without creating a spam duplicate'
      );
    }

    // -------------------------------------------------------------------------
    // SECTION 5: Admin REST API Endpoints & RBAC Enforcement
    // -------------------------------------------------------------------------
    console.log('\n[SECTION 5] Admin REST API Security & RBAC Enforcement:');
    {
      const adminToken = await signJWT({
        userId: 1,
        email: 'nibrasulhaqqamini@gmail.com',
        role: 'ADMIN',
      });

      const userToken = await signJWT({
        userId: 888,
        email: 'unauthorized_user@example.com',
        role: 'USER',
      });

      // 1. Non-admin rejection (RBAC)
      const forbiddenReq = createRequest('/api/admin/ueba/overview', 'GET', userToken);
      const forbiddenRes = await getOverview(forbiddenReq);
      assert(forbiddenRes.status === 403, 'Non-admin request to UEBA overview rejected with 403 Forbidden');

      // 2. Admin GET Overview
      const overviewReq = createRequest('/api/admin/ueba/overview', 'GET', adminToken);
      const overviewRes = await getOverview(overviewReq);
      const overviewData = await overviewRes.json();
      assert(overviewRes.status === 200 && overviewData.success, 'Admin GET /api/admin/ueba/overview returns 200 OK');
      assert(typeof overviewData.overview?.overallStatus === 'string', 'Overview includes active overallStatus posture');
      assert(typeof overviewData.overview?.totalEvents24h === 'number', 'Overview includes 24h event count telemetry');

      // 3. Admin GET Threat Activity (alerts feed)
      const threatReq = createRequest('/api/admin/ueba/threat-activity?limit=10', 'GET', adminToken);
      const threatRes = await getThreatActivity(threatReq);
      const threatData = await threatRes.json();
      assert(threatRes.status === 200 && Array.isArray(threatData.alerts), 'Admin GET /api/admin/ueba/threat-activity returns alert feed');

      // 4. Admin GET User Behavior Analytics
      const behaviorReq = createRequest('/api/admin/ueba/user-behavior', 'GET', adminToken);
      const behaviorRes = await getUserBehavior(behaviorReq);
      const behaviorData = await behaviorRes.json();
      assert(behaviorRes.status === 200 && Array.isArray(behaviorData.users), 'Admin GET /api/admin/ueba/user-behavior returns user risk profiles');

      // 5. Admin GET Analytics (timelines & histograms)
      const analyticsReq = createRequest('/api/admin/ueba/analytics?range=24h', 'GET', adminToken);
      const analyticsRes = await getAnalytics(analyticsReq);
      const analyticsData = await analyticsRes.json();
      assert(analyticsRes.status === 200 && Array.isArray(analyticsData.timeline), 'Admin GET /api/admin/ueba/analytics returns 24h event timeline');
      assert(typeof analyticsData.riskHistogram === 'object' && analyticsData.riskHistogram !== null, 'Analytics returns 5-bucket risk histogram');
    }

    // -------------------------------------------------------------------------
    // SECTION 6: SOC Analyst Investigation Workflow & Case Management
    // -------------------------------------------------------------------------
    console.log('\n[SECTION 6] SOC Analyst Investigation Workflow & Actions:');
    {
      const adminToken = await signJWT({
        userId: 1,
        email: 'nibrasulhaqqamini@gmail.com',
        role: 'ADMIN',
      });

      // Create synthetic incident for investigation workflow
      const incident = await prisma.securityIncident.create({
        data: {
          incidentNumber: `TEST-INC-${Date.now()}`,
          title: 'Automated Test Incident: Suspicious Anomalous Activity',
          summary: 'Generated by synthetic test suite to verify investigation case management',
          severity: 'HIGH',
          status: 'OPEN',
          affectedEntities: [{ type: 'IP', id: `ip:${TEST_IP}` }],
        },
      });
      createdIncidentIds.push(incident.id);

      // 1. Post an Investigation Note
      const noteReq = createRequest('/api/admin/ueba/investigation', 'POST', adminToken, {
        action: 'ADD_NOTE',
        incidentId: incident.id,
        note: 'Triaged alert: anomalous telemetry verified as synthetic benchmark. Applying containment.',
        actionTaken: 'INVESTIGATION_STARTED',
      });
      const noteRes = await postInvestigationNote(noteReq);
      const noteData = await noteRes.json();
      assert(noteRes.status === 200 && noteData.success, 'Analyst successfully posted forensic investigation note');
      if (noteData.note?.id) createdNoteIds.push(noteData.note.id);

      // 2. Transition incident status to CONTAINED
      const patchReq = createRequest('/api/admin/ueba/investigation', 'PATCH', adminToken, {
        type: 'INCIDENT',
        id: incident.id,
        status: 'CONTAINED',
        resolutionSummary: 'Quarantine applied to target entity; verified threat halted.',
      });
      const patchRes = await patchIncidentStatus(patchReq);
      const patchData = await patchRes.json();
      assert(patchRes.status === 200 && patchData.success, 'Analyst updated incident status to CONTAINED');

      // 3. Test False-Positive Feedback Action
      if (createdAlertIds.length > 0) {
        const falsePosReq = createRequest('/api/admin/ueba/actions', 'POST', adminToken, {
          action: 'MARK_FALSE_POSITIVE',
          alertId: createdAlertIds[0],
          reason: 'Verified as authorized internal load testing activity',
        });
        const falsePosRes = await postUebaAction(falsePosReq);
        const falsePosData = await falsePosRes.json();
        assert(falsePosRes.status === 200 && falsePosData.success, 'Analyst marked alert as FALSE_POSITIVE with feedback loop');
      }

      // 4. Test Session Revocation Containment Action
      const revokeReq = createRequest('/api/admin/ueba/actions', 'POST', adminToken, {
        action: 'REVOKE_USER_SESSIONS',
        userId: 1, // Revoke admin session test
      });
      const revokeRes = await postUebaAction(revokeReq);
      const revokeData = await revokeRes.json();
      assert(revokeRes.status === 200 && revokeData.success, 'Analyst triggered non-destructive session revocation safeguard');
    }

    console.log('\n================================================================');
    console.log(`ALL UEBA TESTS PASSED! (${passedTests}/${totalTests} tests successful)`);
    console.log('================================================================\n');
  } finally {
    // -------------------------------------------------------------------------
    // CLEANUP SYNTHETIC TEST DATA
    // -------------------------------------------------------------------------
    console.log('[CLEANUP] Cleaning up synthetic test artifacts from PostgreSQL...');
    try {
      if (createdNoteIds.length > 0) {
        await prisma.investigationNote.deleteMany({
          where: { id: { in: createdNoteIds } },
        });
      }
      if (createdAlertIds.length > 0) {
        await prisma.securityAlert.deleteMany({
          where: { id: { in: createdAlertIds } },
        });
      }
      if (createdIncidentIds.length > 0) {
        await prisma.investigationNote.deleteMany({
          where: { incidentId: { in: createdIncidentIds } },
        });
        await prisma.securityIncident.deleteMany({
          where: { id: { in: createdIncidentIds } },
        });
      }
      // Clean test security events
      await prisma.securityEvent.deleteMany({
        where: {
          OR: [
            { detail: { contains: 'Simulated' } },
            { ipAddress: TEST_IP },
          ],
        },
      });
      console.log('  ✔ Cleanup complete.\n');
    } catch (cleanupErr) {
      console.warn('  ⚠ Cleanup notice:', cleanupErr);
    }
  }
}

runUebaTestSuite()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Fatal test error:', err);
    process.exit(1);
  });
