/**
 * TAPFOLIO — UEBA Threat Detection & Event Correlation Engine
 *
 * Implements rule-based threat detection and multi-event correlation across 15 core threat vectors:
 * 1. Brute-force login attempts
 * 2. Credential stuffing indicators
 * 3. Account takeover indicators
 * 4. Suspicious session activity
 * 5. API abuse
 * 6. Excessive request frequency
 * 7. Nonce replay attempts
 * 8. Invalid HMAC signatures
 * 9. Privilege escalation attempts
 * 10. Unauthorized administrative access
 * 11. Unusual bulk data access
 * 12. Suspicious account modification patterns
 * 13. Automated bot-like behavior
 * 14. Potential data exfiltration patterns
 * 15. Unusual origin or cross-origin requests
 */

import { EntityEventPayload, ThreatEvaluationResult, UebaThreatCategory } from './types';
import { calculateRiskScore, getThreatPlaybook } from './risk-scoring';
import { analyzeDeviation } from './baseline-engine';

// Multi-event correlation state: stores recent sliding events per IP and User (last 10 minutes)
interface CorrelationEntry {
  eventType: string;
  timestamp: number;
  path?: string;
  metadata?: Record<string, any>;
}

const ipHistory = new Map<string, CorrelationEntry[]>();
const userHistory = new Map<number, CorrelationEntry[]>();
// Global distributed attack correlation: endpoint path -> list of { ipAddress, timestamp, email }
const globalFailedLoginHistory = new Map<string, Array<{ ipAddress: string; timestamp: number; email?: string }>>();
const CORRELATION_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

function pruneOldEvents(history: Map<any, CorrelationEntry[]>, key: any, now: number) {
  const events = history.get(key);
  if (!events) return;
  const filtered = events.filter((e) => now - e.timestamp < CORRELATION_WINDOW_MS);
  if (filtered.length === 0) {
    history.delete(key);
  } else {
    history.set(key, filtered);
  }
}

function pushEvent(history: Map<any, CorrelationEntry[]>, key: any, entry: CorrelationEntry) {
  const existing = history.get(key) || [];
  existing.push(entry);
  history.set(key, existing);
}

/**
 * Evaluates an incoming entity event against threat detection rules and correlated history.
 */
export async function evaluateThreatEvent(event: EntityEventPayload): Promise<ThreatEvaluationResult> {
  const now = event.timestamp ?? Date.now();
  const cleanIp = (event.ipAddress || 'unknown').split(',')[0].trim();
  const userId = event.userId;
  const path = event.path || '';

  // 1. Maintain sliding correlation buffers
  if (cleanIp !== 'unknown') {
    pruneOldEvents(ipHistory, cleanIp, now);
    pushEvent(ipHistory, cleanIp, {
      eventType: event.eventType,
      timestamp: now,
      path: event.path,
      metadata: event.metadata,
    });
  }

  if (userId) {
    pruneOldEvents(userHistory, userId, now);
    pushEvent(userHistory, userId, {
      eventType: event.eventType,
      timestamp: now,
      path: event.path,
      metadata: { ...event.metadata, ipAddress: cleanIp },
    });
  }

  const recentIpEvents = cleanIp !== 'unknown' ? ipHistory.get(cleanIp) || [] : [];
  const recentUserEvents = userId ? userHistory.get(userId) || [] : [];

  // ---------------------------------------------------------------------------
  // RULE 1: Brute-Force Login Attempts
  // >= 5 failed logins within 10 minutes targeting an account or from one IP
  // ---------------------------------------------------------------------------
  if (event.eventType === 'FAILED_LOGIN') {
    const failedLoginsForIp = recentIpEvents.filter((e) => e.eventType === 'FAILED_LOGIN').length;
    const failedLoginsForUser = recentUserEvents.filter((e) => e.eventType === 'FAILED_LOGIN').length;

    if (failedLoginsForIp >= 5 || failedLoginsForUser >= 5) {
      const count = Math.max(failedLoginsForIp, failedLoginsForUser);
      const { riskScore, severity } = calculateRiskScore('BRUTE_FORCE', {
        eventCount: count,
        targetPath: path,
      });
      const playbook = getThreatPlaybook('BRUTE_FORCE');

      return {
        detected: true,
        category: 'BRUTE_FORCE',
        severity,
        riskScore,
        title: `Brute-Force Authentication Attempt (${count} failures)`,
        description: `Detected ${count} rapid authentication failures within a 10-minute window.`,
        explanation: playbook.explanation,
        evidence: {
          failureCount: count,
          ipAddress: cleanIp,
          userId,
          timeWindowMinutes: 10,
        },
        recommendedResponse: playbook.response,
        autoAction: count >= 10 ? 'TEMPORARY_RATE_LIMIT' : 'NOTIFY_ADMIN',
      };
    }
  }

  // ---------------------------------------------------------------------------
  // RULE 2: Credential Stuffing
  // Multiple distinct target emails failing authentication from same IP
  // ---------------------------------------------------------------------------
  if (event.eventType === 'FAILED_LOGIN' && cleanIp !== 'unknown') {
    const distinctEmails = new Set(
      recentIpEvents
        .filter((e) => e.eventType === 'FAILED_LOGIN' && e.metadata?.email)
        .map((e) => String(e.metadata?.email).toLowerCase())
    );

    if (distinctEmails.size >= 4) {
      const { riskScore, severity } = calculateRiskScore('CREDENTIAL_STUFFING', {
        eventCount: distinctEmails.size,
        targetPath: path,
      });
      const playbook = getThreatPlaybook('CREDENTIAL_STUFFING');

      return {
        detected: true,
        category: 'CREDENTIAL_STUFFING',
        severity,
        riskScore,
        title: `Credential Stuffing Sweep (${distinctEmails.size} targets)`,
        description: `A single IP address attempted logins against ${distinctEmails.size} distinct user accounts.`,
        explanation: playbook.explanation,
        evidence: {
          distinctAccountsTargeted: distinctEmails.size,
          ipAddress: cleanIp,
          sampleTargets: Array.from(distinctEmails).slice(0, 5),
        },
        recommendedResponse: playbook.response,
        autoAction: 'BLOCK_IP',
      };
    }
  }

  // ---------------------------------------------------------------------------
  // RULE 2B: Distributed Attack Correlation
  // Coordinated failed logins across >= 3 distinct IPs targeting common endpoint
  // ---------------------------------------------------------------------------
  if (event.eventType === 'FAILED_LOGIN' && cleanIp !== 'unknown') {
    const endpointKey = path || '/api/auth/login';
    const existingGlobal = (globalFailedLoginHistory.get(endpointKey) || []).filter(
      (e) => now - e.timestamp < CORRELATION_WINDOW_MS
    );
    existingGlobal.push({
      ipAddress: cleanIp,
      timestamp: now,
      email: event.metadata?.email ? String(event.metadata.email).toLowerCase() : undefined,
    });
    globalFailedLoginHistory.set(endpointKey, existingGlobal);

    const distinctIps = new Set(existingGlobal.map((e) => e.ipAddress));
    if (distinctIps.size >= 3 && existingGlobal.length >= 5) {
      const { riskScore, severity } = calculateRiskScore('CREDENTIAL_STUFFING', {
        eventCount: existingGlobal.length,
        targetPath: endpointKey,
      });
      const playbook = getThreatPlaybook('CREDENTIAL_STUFFING');

      return {
        detected: true,
        category: 'CREDENTIAL_STUFFING',
        severity,
        riskScore,
        title: `Distributed Credential Attack (${distinctIps.size} distinct IPs)`,
        description: `Coordinated authentication failures detected across ${distinctIps.size} distinct IP addresses targeting ${endpointKey}.`,
        explanation: playbook.explanation,
        evidence: {
          distinctIpCount: distinctIps.size,
          totalAttempts: existingGlobal.length,
          sampleIps: Array.from(distinctIps).slice(0, 5),
          targetPath: endpointKey,
        },
        recommendedResponse: playbook.response,
        autoAction: 'TEMPORARY_RATE_LIMIT',
      };
    }
  }

  // ---------------------------------------------------------------------------
  // RULE 3: Account Takeover Indicators
  // Sudden new device or unfamiliar IP immediately followed by password/email change
  // ---------------------------------------------------------------------------
  if (userId && (event.eventType === 'PASSWORD_RESET' || event.eventType === 'EMAIL_CHANGE' || path.includes('/forgot-password/reset'))) {
    const deviation = await analyzeDeviation('USER', `user:${userId}`, {
      ipAddress: cleanIp,
      device: event.metadata?.userAgent,
    });

    if (deviation.isNewIp || deviation.isNewDevice) {
      const { riskScore, severity } = calculateRiskScore('ACCOUNT_TAKEOVER', {
        eventCount: 1,
        targetPath: path,
        deviationScore: deviation.deviationScore,
        hasNewDeviceOrIp: true,
      });
      const playbook = getThreatPlaybook('ACCOUNT_TAKEOVER');

      return {
        detected: true,
        category: 'ACCOUNT_TAKEOVER',
        severity,
        riskScore,
        title: 'Account Takeover Indicator: Sensitive Credential Modification',
        description: `Sensitive account modification performed from unrecognised environmental footprint.`,
        explanation: playbook.explanation,
        evidence: {
          userId,
          ipAddress: cleanIp,
          device: event.metadata?.userAgent,
          deviationDetails: deviation.details,
        },
        recommendedResponse: playbook.response,
        autoAction: 'REVOKE_SESSION',
      };
    }
  }

  // ---------------------------------------------------------------------------
  // RULE 4: Nonce Replay Attacks
  // Direct cryptographic replay violation
  // ---------------------------------------------------------------------------
  if (event.eventType === 'REPLAY_ATTACK') {
    const replayCount = recentIpEvents.filter((e) => e.eventType === 'REPLAY_ATTACK').length;
    const { riskScore, severity } = calculateRiskScore('NONCE_REPLAY', {
      eventCount: replayCount,
      targetPath: path,
    });
    const playbook = getThreatPlaybook('NONCE_REPLAY');

    return {
      detected: true,
      category: 'NONCE_REPLAY',
      severity,
      riskScore,
      title: 'Cryptographic Nonce Replay Attack',
      description: 'Transaction nonce was re-submitted in violation of atomic database uniqueness constraints.',
      explanation: playbook.explanation,
      evidence: {
        nonce: event.metadata?.nonce,
        ipAddress: cleanIp,
        path,
        occurrences: replayCount,
      },
      recommendedResponse: playbook.response,
      autoAction: replayCount >= 3 ? 'BLOCK_IP' : 'TEMPORARY_RATE_LIMIT',
    };
  }

  // ---------------------------------------------------------------------------
  // RULE 5: Invalid HMAC Signatures
  // Transaction signature mismatch on mobile gateway
  // ---------------------------------------------------------------------------
  if (event.eventType === 'HMAC_MISMATCH') {
    const mismatchCount = recentIpEvents.filter((e) => e.eventType === 'HMAC_MISMATCH').length;
    const { riskScore, severity } = calculateRiskScore('HMAC_MISMATCH', {
      eventCount: mismatchCount,
      targetPath: path,
    });
    const playbook = getThreatPlaybook('HMAC_MISMATCH');

    return {
      detected: true,
      category: 'HMAC_MISMATCH',
      severity,
      riskScore,
      title: 'Mobile Gateway HMAC-SHA256 Signature Mismatch',
      description: 'Request payload cryptographic signature does not match expected canonical computation.',
      explanation: playbook.explanation,
      evidence: {
        path,
        clientType: event.clientType,
        ipAddress: cleanIp,
        occurrences: mismatchCount,
      },
      recommendedResponse: playbook.response,
      autoAction: mismatchCount >= 5 ? 'TEMPORARY_RATE_LIMIT' : 'NOTIFY_ADMIN',
    };
  }

  // ---------------------------------------------------------------------------
  // RULE 6: Privilege Escalation
  // Non-admin attempting to access or modify role permissions
  // ---------------------------------------------------------------------------
  if (event.eventType === 'PRIVILEGE_ESCALATION' || (path.startsWith('/api/admin/roles') && event.metadata?.unauthorized)) {
    const { riskScore, severity } = calculateRiskScore('PRIVILEGE_ESCALATION', {
      eventCount: 1,
      targetPath: path,
      isAdminTarget: true,
    });
    const playbook = getThreatPlaybook('PRIVILEGE_ESCALATION');

    return {
      detected: true,
      category: 'PRIVILEGE_ESCALATION',
      severity,
      riskScore,
      title: 'Privilege Escalation Attempt on Administrative Subsystem',
      description: 'Non-administrative identity attempted unauthorized permission or role mutation.',
      explanation: playbook.explanation,
      evidence: {
        userId,
        ipAddress: cleanIp,
        path,
        detail: event.detail,
      },
      recommendedResponse: playbook.response,
      autoAction: 'REVOKE_SESSION',
    };
  }

  // ---------------------------------------------------------------------------
  // RULE 7: Unauthorized Administrative Access
  // Probe against /admin or /api/admin from unauthorized client
  // ---------------------------------------------------------------------------
  if (path.startsWith('/api/admin') && (event.eventType === 'UNAUTHORIZED_ACCESS' || event.metadata?.status === 403)) {
    const adminFails = recentIpEvents.filter((e) => e.path?.startsWith('/api/admin')).length;
    const { riskScore, severity } = calculateRiskScore('UNAUTHORIZED_ADMIN', {
      eventCount: adminFails,
      targetPath: path,
      isAdminTarget: true,
    });
    const playbook = getThreatPlaybook('UNAUTHORIZED_ADMIN');

    return {
      detected: true,
      category: 'UNAUTHORIZED_ADMIN',
      severity,
      riskScore,
      title: 'Unauthorized Admin Endpoint Probing',
      description: 'Restricted administrative endpoint accessed without valid administrative authorization.',
      explanation: playbook.explanation,
      evidence: {
        ipAddress: cleanIp,
        path,
        probeCount: adminFails,
      },
      recommendedResponse: playbook.response,
      autoAction: adminFails >= 5 ? 'BLOCK_IP' : 'NOTIFY_ADMIN',
    };
  }

  // ---------------------------------------------------------------------------
  // RULE 8: API Abuse & Excessive Request Frequency
  // Spikes exceeding 3x normal baseline or rate limit events
  // ---------------------------------------------------------------------------
  if (event.eventType === 'RATE_LIMIT_EXCEEDED' || event.eventType === 'REQUEST_SPIKE') {
    const rateLimitCount = recentIpEvents.filter((e) => e.eventType === 'RATE_LIMIT_EXCEEDED').length;
    const { riskScore, severity } = calculateRiskScore('API_ABUSE', {
      eventCount: Math.max(1, rateLimitCount),
      targetPath: path,
    });
    const playbook = getThreatPlaybook('API_ABUSE');

    return {
      detected: true,
      category: 'API_ABUSE',
      severity,
      riskScore,
      title: 'Excessive API Request Rate / Rate Limit Violation',
      description: 'Client exceeded sanctioned API throughput quotas, indicating scraping or unthrottled loop.',
      explanation: playbook.explanation,
      evidence: {
        ipAddress: cleanIp,
        path,
        violations: rateLimitCount,
      },
      recommendedResponse: playbook.response,
      autoAction: 'TEMPORARY_RATE_LIMIT',
    };
  }

  // ---------------------------------------------------------------------------
  // RULE 9: Untrusted Origin & CSRF Violations
  // ---------------------------------------------------------------------------
  if (event.eventType === 'CSRF_VIOLATION' || event.eventType === 'UNTRUSTED_ORIGIN') {
    const { riskScore, severity } = calculateRiskScore('UNTRUSTED_ORIGIN', {
      eventCount: recentIpEvents.filter((e) => e.eventType === 'CSRF_VIOLATION' || e.eventType === 'UNTRUSTED_ORIGIN').length,
      targetPath: path,
    });
    const playbook = getThreatPlaybook('UNTRUSTED_ORIGIN');

    return {
      detected: true,
      category: 'UNTRUSTED_ORIGIN',
      severity,
      riskScore,
      title: 'Cross-Site Request Forgery (CSRF) / Origin Violation',
      description: 'State mutation received with invalid CSRF token or untrusted cross-site Origin.',
      explanation: playbook.explanation,
      evidence: {
        ipAddress: cleanIp,
        path,
        origin: event.metadata?.origin,
      },
      recommendedResponse: playbook.response,
      autoAction: 'TEMPORARY_RATE_LIMIT',
    };
  }

  // ---------------------------------------------------------------------------
  // RULE 10: Bulk Data Access / Rapid Scraping
  // ---------------------------------------------------------------------------
  if (event.eventType === 'BULK_DATA_ACCESS' || event.metadata?.bulkAccessCount > 50) {
    const { riskScore, severity } = calculateRiskScore('BULK_DATA_ACCESS', {
      eventCount: 1,
      targetPath: path,
    });
    const playbook = getThreatPlaybook('BULK_DATA_ACCESS');

    return {
      detected: true,
      category: 'BULK_DATA_ACCESS',
      severity,
      riskScore,
      title: 'Abnormal Bulk Data Access Pattern',
      description: 'Rapid enumeration or mass retrieval of platform entities detected.',
      explanation: playbook.explanation,
      evidence: {
        ipAddress: cleanIp,
        path,
        recordCount: event.metadata?.bulkAccessCount,
      },
      recommendedResponse: playbook.response,
      autoAction: 'NOTIFY_ADMIN',
    };
  }

  // ---------------------------------------------------------------------------
  // RULE 11: Suspicious Session Activity
  // Simultaneous active sessions from distinct IPs within 10 mins or explicit anomaly
  // ---------------------------------------------------------------------------
  if (
    event.eventType === 'SESSION_ANOMALY' ||
    event.eventType === 'CONCURRENT_SESSION' ||
    (userId && event.eventType === 'LOGIN_SUCCESS' && cleanIp !== 'unknown')
  ) {
    const distinctLoginIps = new Set(
      recentUserEvents
        .filter((e) => e.eventType === 'LOGIN_SUCCESS' && e.metadata?.ipAddress)
        .map((e) => String(e.metadata?.ipAddress))
    );
    if (cleanIp !== 'unknown' && event.eventType === 'LOGIN_SUCCESS') {
      distinctLoginIps.add(cleanIp);
    }

    if (
      event.eventType === 'SESSION_ANOMALY' ||
      event.eventType === 'CONCURRENT_SESSION' ||
      distinctLoginIps.size >= 3
    ) {
      const { riskScore, severity } = calculateRiskScore('SUSPICIOUS_SESSION', {
        eventCount: Math.max(1, distinctLoginIps.size),
        targetPath: path,
        hasNewDeviceOrIp: true,
      });
      const playbook = getThreatPlaybook('SUSPICIOUS_SESSION');

      return {
        detected: true,
        category: 'SUSPICIOUS_SESSION',
        severity,
        riskScore,
        title: 'Suspicious Concurrent Session / Geographic Anomaly',
        description: 'Multiple active sessions or rapid IP switching detected for the same user identity.',
        explanation: playbook.explanation,
        evidence: {
          userId,
          ipAddress: cleanIp,
          distinctIps: Array.from(distinctLoginIps),
        },
        recommendedResponse: playbook.response,
        autoAction: 'REVOKE_SESSION',
      };
    }
  }

  // ---------------------------------------------------------------------------
  // RULE 12: Suspicious Account Modification Patterns
  // >= 3 rapid credential/profile/settings mutations within 10 minutes
  // ---------------------------------------------------------------------------
  if (
    userId &&
    ['PROFILE_UPDATE', 'PASSWORD_RESET', 'EMAIL_CHANGE', 'SETTINGS_UPDATE'].includes(event.eventType)
  ) {
    const modCount = recentUserEvents.filter((e) =>
      ['PROFILE_UPDATE', 'PASSWORD_RESET', 'EMAIL_CHANGE', 'SETTINGS_UPDATE'].includes(e.eventType)
    ).length;

    if (modCount >= 3) {
      const { riskScore, severity } = calculateRiskScore('SUSPICIOUS_ACCOUNT_MOD', {
        eventCount: modCount,
        targetPath: path,
      });
      const playbook = getThreatPlaybook('SUSPICIOUS_ACCOUNT_MOD');

      return {
        detected: true,
        category: 'SUSPICIOUS_ACCOUNT_MOD',
        severity,
        riskScore,
        title: `Suspicious Account Modification Burst (${modCount} changes)`,
        description: `User executed ${modCount} rapid profile or credential modifications within 10 minutes.`,
        explanation: playbook.explanation,
        evidence: {
          userId,
          ipAddress: cleanIp,
          modificationCount: modCount,
          path,
        },
        recommendedResponse: playbook.response,
        autoAction: 'FLAG_ACCOUNT_REVIEW',
      };
    }
  }

  // ---------------------------------------------------------------------------
  // RULE 13: Automated Bot-Like Behavior
  // Programmatic scraper/headless fingerprints on API mutation or auth routes
  // ---------------------------------------------------------------------------
  const userAgentLower = String(event.metadata?.userAgent || '').toLowerCase();
  const isAutomatedUa =
    userAgentLower.includes('python-requests') ||
    userAgentLower.includes('scrapy') ||
    userAgentLower.includes('headless') ||
    userAgentLower.includes('phantomjs') ||
    userAgentLower.includes('selenium') ||
    userAgentLower.includes('puppeteer') ||
    (userAgentLower.startsWith('curl/') && event.method && event.method !== 'GET');

  if (event.eventType === 'BOT_DETECTED' || isAutomatedUa) {
    const botEvents = recentIpEvents.filter((e) => e.eventType === 'BOT_DETECTED').length;
    const { riskScore, severity } = calculateRiskScore('AUTOMATED_BOT', {
      eventCount: Math.max(1, botEvents),
      targetPath: path,
    });
    const playbook = getThreatPlaybook('AUTOMATED_BOT');

    return {
      detected: true,
      category: 'AUTOMATED_BOT',
      severity,
      riskScore,
      title: 'Automated Bot / Scripted Client Detected',
      description: 'Request telemetry matches programmatic automation or headless browser fingerprints.',
      explanation: playbook.explanation,
      evidence: {
        ipAddress: cleanIp,
        path,
        userAgent: event.metadata?.userAgent,
      },
      recommendedResponse: playbook.response,
      autoAction: 'TEMPORARY_RATE_LIMIT',
    };
  }

  // ---------------------------------------------------------------------------
  // RULE 14: Potential Data Exfiltration Patterns
  // Large data export payloads or consecutive export requests
  // ---------------------------------------------------------------------------
  const exportBytes = Number(event.metadata?.exportBytes || 0);
  const consecutiveExports = recentUserEvents.filter(
    (e) => e.eventType === 'DATA_EXPORT' || e.eventType === 'DATA_EXFILTRATION'
  ).length;

  if (
    event.eventType === 'DATA_EXFILTRATION' ||
    (event.eventType === 'DATA_EXPORT' && (exportBytes > 5_000_000 || consecutiveExports >= 3))
  ) {
    const { riskScore, severity } = calculateRiskScore('DATA_EXFILTRATION', {
      eventCount: Math.max(1, consecutiveExports),
      targetPath: path,
    });
    const playbook = getThreatPlaybook('DATA_EXFILTRATION');

    return {
      detected: true,
      category: 'DATA_EXFILTRATION',
      severity,
      riskScore,
      title: 'Potential Data Exfiltration Pattern Detected',
      description: 'Unusually large data export or consecutive bulk export operations exceeded baseline thresholds.',
      explanation: playbook.explanation,
      evidence: {
        userId,
        ipAddress: cleanIp,
        exportBytes,
        consecutiveExports,
        path,
      },
      recommendedResponse: playbook.response,
      autoAction: 'NOTIFY_ADMIN',
    };
  }

  return { detected: false };
}
