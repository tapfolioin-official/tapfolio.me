/**
 * TAPFOLIO — UEBA (User and Entity Behavior Analytics) Type Definitions
 *
 * Defines core structures for behavioral baselines, threat detections, risk scoring,
 * security incidents, investigation notes, and automated response actions.
 */

export type UebaEntityType = 'USER' | 'ADMIN' | 'IP' | 'ENDPOINT' | 'SESSION' | 'DEVICE' | 'GLOBAL';

export type UebaDetectionWindow = '5m' | '15m' | '1h' | '24h' | '7d';

export type UebaRiskLevel = 'INFORMATIONAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type UebaThreatCategory =
  | 'BRUTE_FORCE'
  | 'CREDENTIAL_STUFFING'
  | 'ACCOUNT_TAKEOVER'
  | 'SUSPICIOUS_SESSION'
  | 'API_ABUSE'
  | 'NONCE_REPLAY'
  | 'HMAC_MISMATCH'
  | 'PRIVILEGE_ESCALATION'
  | 'UNAUTHORIZED_ADMIN'
  | 'BULK_DATA_ACCESS'
  | 'SUSPICIOUS_ACCOUNT_MOD'
  | 'AUTOMATED_BOT'
  | 'DATA_EXFILTRATION'
  | 'UNTRUSTED_ORIGIN';

export type UebaAlertStatus = 'NEW' | 'INVESTIGATING' | 'CONTAINED' | 'RESOLVED' | 'FALSE_POSITIVE';

export type UebaIncidentStatus = 'OPEN' | 'INVESTIGATING' | 'CONTAINED' | 'RESOLVED' | 'CLOSED';

export type UebaResponseAction =
  | 'NOTIFY_ADMIN'
  | 'TEMPORARY_RATE_LIMIT'
  | 'REVOKE_SESSION'
  | 'FLAG_ACCOUNT_REVIEW'
  | 'BLOCK_IP';

export interface EntityEventPayload {
  eventType: string;
  severity: UebaRiskLevel;
  clientType: 'web' | 'mobile' | 'system';
  userId?: number;
  ipAddress?: string;
  path?: string;
  method?: string;
  detail: string;
  metadata?: Record<string, any>;
  timestamp?: number;
}

export interface BaselineMetrics {
  avgReqPerMin: number;
  peakReqPerMin: number;
  errorRate: number; // 0.0 - 1.0
  typicalHours: number[]; // e.g. [9, 10, 11, 12, ..., 18]
  knownIps: string[];
  knownDevices: string[];
  knownLocations: string[];
  failedLoginRatio: number;
  lastUpdated: string;
}

export interface ThreatEvaluationResult {
  detected: boolean;
  category?: UebaThreatCategory;
  severity?: UebaRiskLevel;
  riskScore?: number;
  title?: string;
  description?: string;
  explanation?: string;
  evidence?: Record<string, any>;
  recommendedResponse?: string;
  autoAction?: UebaResponseAction;
}

export interface InvestigationNoteData {
  id: string;
  alertId?: string | null;
  incidentId?: string | null;
  author: string;
  note: string;
  actionTaken?: string | null;
  createdAt: string;
}

export interface SecurityAlertData {
  id: string;
  title: string;
  category: UebaThreatCategory;
  severity: UebaRiskLevel;
  riskScore: number;
  entityType: UebaEntityType;
  entityId: string;
  userId?: number | null;
  ipAddress?: string | null;
  description: string;
  explanation?: string | null;
  evidence?: Record<string, any> | null;
  relatedEventIds?: string[] | null;
  recommendedResponse?: string | null;
  status: UebaAlertStatus;
  assignedTo?: string | null;
  incidentId?: string | null;
  createdAt: string;
  updatedAt: string;
  notes?: InvestigationNoteData[];
}

export interface SecurityIncidentData {
  id: string;
  incidentNumber: string;
  title: string;
  summary: string;
  severity: UebaRiskLevel;
  status: UebaIncidentStatus;
  assignedAdminEmail?: string | null;
  affectedEntities: { type: UebaEntityType; id: string }[];
  containmentApplied: boolean;
  containmentDetails?: string | null;
  resolutionSummary?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  alerts?: SecurityAlertData[];
  notes?: InvestigationNoteData[];
}

export interface UserRiskSummary {
  userId: number;
  name: string;
  email: string;
  riskScore: number;
  riskLevel: UebaRiskLevel;
  anomalyCount: number;
  failedLogins24h: number;
  lastActive: string;
  recentAlertsCount: number;
  activeRestrictions?: Record<string, any> | null;
  knownDevices: string[];
  knownIps: string[];
}
