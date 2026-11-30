/**
 * TAPFOLIO — UEBA Risk Scoring & Severity Engine
 *
 * Implements transparent, mathematically grounded risk calculations (0 - 100).
 * Prevents arbitrary risk scores with documented evaluation formulas,
 * asset criticality weighting, and detection confidence scoring.
 */

import { UebaThreatCategory, UebaRiskLevel } from './types';

export interface ScoreFactors {
  baseWeight: number;
  frequencyFactor: number;
  assetCriticalityFactor: number;
  deviationFactor: number;
  confidenceScore: number;
}

const CATEGORY_BASE_WEIGHTS: Record<UebaThreatCategory, number> = {
  PRIVILEGE_ESCALATION: 90,
  ACCOUNT_TAKEOVER: 90,
  DATA_EXFILTRATION: 85,
  NONCE_REPLAY: 80,
  UNAUTHORIZED_ADMIN: 80,
  HMAC_MISMATCH: 75,
  CREDENTIAL_STUFFING: 75,
  BRUTE_FORCE: 70,
  BULK_DATA_ACCESS: 65,
  SUSPICIOUS_SESSION: 60,
  SUSPICIOUS_ACCOUNT_MOD: 60,
  API_ABUSE: 55,
  AUTOMATED_BOT: 50,
  UNTRUSTED_ORIGIN: 45,
};

const CATEGORY_PLAYBOOKS: Record<UebaThreatCategory, { explanation: string; response: string }> = {
  BRUTE_FORCE: {
    explanation: 'Rapid successive failed authentication attempts detected targeting an account or originating from a specific IP.',
    response: 'Enforce temporary rate limiting on target IP; prompt user for re-authentication; inspect login history.',
  },
  CREDENTIAL_STUFFING: {
    explanation: 'Distributed authentication failures testing multiple unique usernames from a coordinated IP address or subnet.',
    response: 'Place originating IP in firewall quarantine; monitor targeted accounts for unauthorized access; notify SOC.',
  },
  ACCOUNT_TAKEOVER: {
    explanation: 'Abnormal sequence of authentication from an unknown device/location followed immediately by sensitive profile, email or password modification.',
    response: 'Temporarily freeze session tokens; prompt user out-of-band to verify activity; inspect recent profile changes.',
  },
  SUSPICIOUS_SESSION: {
    explanation: 'Simultaneous active sessions from geographically implausible locations or token reuse across distinct environments.',
    response: 'Revoke active sessions for target user; force token renewal; prompt re-login.',
  },
  API_ABUSE: {
    explanation: 'API request frequency exceeds 3x behavioral baseline or repeatedly violates rate limit thresholds.',
    response: 'Apply dynamic client-side throttling; inspect calling path; verify if automated scraper or legitimate integration.',
  },
  NONCE_REPLAY: {
    explanation: 'An identical cryptographic transaction nonce was re-sent across serverless instances, indicating a packet capture or replay attack.',
    response: 'Confirm atomic unique constraint rejection; review network logs for upstream proxy caching; quarantine repeat offender IP.',
  },
  HMAC_MISMATCH: {
    explanation: 'Cryptographic HMAC-SHA256 signature does not match canonical payload hash. Indicates payload tampering or outdated signing secrets.',
    response: 'Ensure mobile client is on current release; verify transaction payload integrity; quarantine if repeatedly forged.',
  },
  PRIVILEGE_ESCALATION: {
    explanation: 'An authenticated non-administrative or standard user attempted to execute administrative role modification or access restricted admin APIs.',
    response: 'Immediately reject request with 403; log administrative alert; audit user permissions and session state.',
  },
  UNAUTHORIZED_ADMIN: {
    explanation: 'Unauthenticated or unprivileged request attempted to probe or access the /admin path or administrative endpoints.',
    response: 'Enforce perimeter 403 firewall drop; monitor IP for further reconnaissance sweeps.',
  },
  BULK_DATA_ACCESS: {
    explanation: 'Abnormally high volume of portfolio, card, or connection records accessed within a condensed time window.',
    response: 'Throttle pagination rates; inspect query limits; ensure no customer PII was exposed.',
  },
  SUSPICIOUS_ACCOUNT_MOD: {
    explanation: 'Multiple rapid updates to account credentials, recovery details, or core profile settings outside standard patterns.',
    response: 'Require secondary confirmation; notify account owner email; flag account for analyst review.',
  },
  AUTOMATED_BOT: {
    explanation: 'Request telemetry displays programmatic automation indicators: missing standard headers, uniform periodicity, or known scraper fingerprints.',
    response: 'Enforce challenge-response / rate limit; ensure public content is cached via CDN; block abusive bots.',
  },
  DATA_EXFILTRATION: {
    explanation: 'Unusually large data payload transfers or consecutive export requests exceeding normal organizational baselines.',
    response: 'Temporarily pause bulk export capability; alert Super Admin; review access logs for affected assets.',
  },
  UNTRUSTED_ORIGIN: {
    explanation: 'State-changing mutation received with an untrusted Origin or cross-site Sec-Fetch-Site header (CSRF attempt).',
    response: 'Drop request with 403 Forbidden; verify CSRF cookie validity; ensure SameSite restrictions are active.',
  },
};

/**
 * Calculates a normalized risk score between 0 and 100 based on threat category,
 * event recurrence, asset criticality, and baseline deviation.
 */
export function calculateRiskScore(
  category: UebaThreatCategory,
  options?: {
    eventCount?: number;
    targetPath?: string;
    deviationScore?: number;
    hasNewDeviceOrIp?: boolean;
    isAdminTarget?: boolean;
  }
): { riskScore: number; severity: UebaRiskLevel; factors: ScoreFactors } {
  const baseWeight = CATEGORY_BASE_WEIGHTS[category] || 50;

  // 1. Frequency factor: additional weight for repeat violations in short window
  const count = options?.eventCount ?? 1;
  const frequencyFactor = Math.min(20, Math.max(0, (count - 1) * 3));

  // 2. Asset criticality factor: higher severity if administrative or sensitive auth route
  let assetCriticalityFactor = 0;
  const path = options?.targetPath || '';
  if (options?.isAdminTarget || path.startsWith('/api/admin') || path.startsWith('/admin')) {
    assetCriticalityFactor = 15;
  } else if (path.includes('/auth') || path.includes('/password') || path.includes('/me')) {
    assetCriticalityFactor = 8;
  }

  // 3. Behavioral baseline deviation factor
  const deviation = options?.deviationScore ?? 0;
  const deviationFactor = Math.min(15, Math.max(0, Math.round(deviation * 3)));

  // 4. Environmental context (new IP / device context)
  const contextBonus = options?.hasNewDeviceOrIp ? 5 : 0;

  // Compute raw score
  const rawScore = baseWeight + frequencyFactor + assetCriticalityFactor + deviationFactor + contextBonus;
  const riskScore = Math.min(100, Math.max(5, rawScore));

  const severity = getSeverityFromScore(riskScore);

  const factors: ScoreFactors = {
    baseWeight,
    frequencyFactor,
    assetCriticalityFactor,
    deviationFactor,
    confidenceScore: Math.min(98, 70 + Math.min(25, count * 5)),
  };

  return { riskScore, severity, factors };
}

/**
 * Maps a numerical risk score (0-100) to standard UebaRiskLevel.
 */
export function getSeverityFromScore(score: number): UebaRiskLevel {
  if (score >= 90) return 'CRITICAL';
  if (score >= 75) return 'HIGH';
  if (score >= 50) return 'MEDIUM';
  if (score >= 25) return 'LOW';
  return 'INFORMATIONAL';
}

/**
 * Retrieves the documented explanation and recommended response playbook for a threat category.
 */
export function getThreatPlaybook(category: UebaThreatCategory): { explanation: string; response: string } {
  return (
    CATEGORY_PLAYBOOKS[category] || {
      explanation: 'Unusual telemetry deviation detected against established baseline.',
      response: 'Review event context and determine if further containment is required.',
    }
  );
}
