'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Shield,
  AlertTriangle,
  RotateCcw,
  Search,
  Filter,
  Lock,
  Globe,
  Smartphone,
  Server,
  Zap,
  Ban,
  CheckCircle2,
  AlertCircle,
  Eye,
  X,
  Radio,
  Clock,
  Terminal,
  Layers,
  ChevronRight,
  ChevronDown,
  Loader2,
  Trash2,
  Users,
  Activity,
  FileText,
  BarChart3,
  UserX,
  ExternalLink,
  HelpCircle,
  UserCheck,
  Send,
  Flag,
} from 'lucide-react';
import styles from './security.module.css';
import dashboardStyles from '../dashboard/dashboard.module.css';

// ── Types ────────────────────────────────────────────────────────────────────
type TabType = 'OVERVIEW' | 'THREATS' | 'UEBA' | 'INVESTIGATION' | 'ANALYTICS';

interface SecurityOverviewData {
  overallStatus: 'NORMAL' | 'ELEVATED' | 'HIGH_ALERT';
  totalEvents24h: number;
  activeAlertsCount: number;
  criticalAlertsCount: number;
  suspiciousAccountsCount: number;
  failedLogins24h: number;
  apiAnomalies24h: number;
  recentIncidents: any[];
  categoryDistribution: { category: string; count: number }[];
}

interface SecurityAlertItem {
  id: string;
  title: string;
  category: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL';
  riskScore: number;
  entityType: string;
  entityId: string;
  userId?: number | null;
  ipAddress?: string | null;
  description: string;
  explanation?: string | null;
  evidence?: Record<string, any> | null;
  relatedEventIds?: string[] | null;
  recommendedResponse?: string | null;
  status: 'NEW' | 'INVESTIGATING' | 'CONTAINED' | 'RESOLVED' | 'FALSE_POSITIVE';
  assignedTo?: string | null;
  incidentId?: string | null;
  createdAt: string;
  notes?: { id: string; author: string; note: string; actionTaken?: string; createdAt: string }[];
}

interface UserRiskItem {
  userId: number;
  name: string;
  email: string;
  riskScore: number;
  riskLevel: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFORMATIONAL';
  anomalyCount: number;
  failedLogins24h: number;
  lastActive: string;
  recentAlertsCount: number;
  activeRestrictions?: Record<string, any> | null;
  knownDevices: string[];
  knownIps: string[];
}

interface SecurityIncidentItem {
  id: string;
  incidentNumber: string;
  title: string;
  summary: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  status: 'OPEN' | 'INVESTIGATING' | 'CONTAINED' | 'RESOLVED' | 'CLOSED';
  assignedAdminEmail?: string | null;
  affectedEntities: { type: string; id: string }[];
  containmentApplied: boolean;
  containmentDetails?: string | null;
  resolutionSummary?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  alerts?: SecurityAlertItem[];
  notes?: { id: string; author: string; note: string; actionTaken?: string; createdAt: string }[];
}

interface AnalyticsData {
  timeline: { hour: string; totalEvents: number; threats: number; authFails: number }[];
  riskHistogram: { informational: number; low: number; medium: number; high: number; critical: number };
  categoryDistribution: { category: string; count: number }[];
  totalMonitoredUsers: number;
}

interface BlockedIpItem {
  ipAddress: string;
  reason: string;
  blockedBy: string;
  blockedAt: string;
  expiresAt?: string | null;
}

function formatRelativeTime(isoString: string): string {
  try {
    const diff = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  } catch {
    return isoString;
  }
}

export default function SecurityMonitorPage() {
  const [activeTab, setActiveTab] = useState<TabType>('OVERVIEW');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Data states
  const [overview, setOverview] = useState<SecurityOverviewData | null>(null);
  const [alerts, setAlerts] = useState<SecurityAlertItem[]>([]);
  const [users, setUsers] = useState<UserRiskItem[]>([]);
  const [incidents, setIncidents] = useState<SecurityIncidentItem[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [blockedIps, setBlockedIps] = useState<BlockedIpItem[]>([]);

  // Threat filters
  const [threatCategoryFilter, setThreatCategoryFilter] = useState('ALL');
  const [threatSeverityFilter, setThreatSeverityFilter] = useState('ALL');
  const [threatSearch, setThreatSearch] = useState('');

  // User filters
  const [userRiskFilter, setUserRiskFilter] = useState('ALL');
  const [userSearch, setUserSearch] = useState('');

  // Modals & Inspection
  const [selectedAlert, setSelectedAlert] = useState<SecurityAlertItem | null>(null);
  const [selectedIncident, setSelectedIncident] = useState<SecurityIncidentItem | null>(null);
  const [selectedUser, setSelectedUser] = useState<UserRiskItem | null>(null);
  const [showBlockModal, setShowBlockModal] = useState(false);
  const [blockFormIp, setBlockFormIp] = useState('');
  const [blockFormReason, setBlockFormReason] = useState('');
  const [blockFormDuration, setBlockFormDuration] = useState('24');
  const [newNoteText, setNewNoteText] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const showFeedback = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 4500);
  };

  // Master telemetry loader
  const fetchAllTelemetry = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const [ovRes, alertsRes, usersRes, incRes, anRes, blockedRes] = await Promise.all([
          fetch('/api/admin/ueba/overview'),
          fetch(`/api/admin/ueba/threat-activity?category=${threatCategoryFilter}&severity=${threatSeverityFilter}&search=${encodeURIComponent(threatSearch)}&limit=100`),
          fetch(`/api/admin/ueba/user-behavior?riskLevel=${userRiskFilter}&search=${encodeURIComponent(userSearch)}&limit=50`),
          fetch('/api/admin/ueba/investigation'),
          fetch('/api/admin/ueba/analytics?range=24h'),
          fetch('/api/admin/security/block-ip'),
        ]);

        if (ovRes.ok) {
          const d = await ovRes.json();
          setOverview(d.overview);
        }
        if (alertsRes.ok) {
          const d = await alertsRes.json();
          setAlerts(d.alerts || []);
        }
        if (usersRes.ok) {
          const d = await usersRes.json();
          setUsers(d.users || []);
        }
        if (incRes.ok) {
          const d = await incRes.json();
          setIncidents(d.incidents || []);
        }
        if (anRes.ok) {
          const d = await anRes.json();
          setAnalytics(d);
        }
        if (blockedRes.ok) {
          const d = await blockedRes.json();
          setBlockedIps(d.blockedIps || []);
        }

        setLastRefreshed(new Date());
      } catch (err) {
        console.error('Failed to load UEBA telemetry:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [threatCategoryFilter, threatSeverityFilter, threatSearch, userRiskFilter, userSearch]
  );

  useEffect(() => {
    fetchAllTelemetry();
  }, [fetchAllTelemetry]);

  // Live stream auto-refresh (15 seconds)
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchAllTelemetry(true);
    }, 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchAllTelemetry]);

  // Execute Containment Action: Revoke User Sessions
  const handleRevokeUserSessions = async (userId: number, alertId?: string) => {
    if (!confirm(`Are you sure you want to revoke all active sessions for User ID ${userId}? The user will be immediately prompted to re-authenticate.`)) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/ueba/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'REVOKE_USER_SESSIONS', userId, alertId }),
      });
      const d = await res.json();
      if (res.ok && d.success) {
        showFeedback(d.message || `User ${userId} sessions revoked successfully.`, 'success');
        fetchAllTelemetry(true);
        if (selectedAlert) setSelectedAlert(null);
      } else {
        showFeedback(d.error || 'Failed to revoke sessions', 'error');
      }
    } catch {
      showFeedback('Network error during session revocation', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Execute Containment Action: Quarantine IP
  const handleQuarantineIp = async (ip: string, alertId?: string) => {
    if (!ip || ip === 'unknown' || ip === '127.0.0.1') {
      alert('Cannot quarantine local or unknown IP address.');
      return;
    }
    if (!confirm(`Place IP address ${ip} under immediate 24-hour perimeter quarantine?`)) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/ueba/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'BLOCK_IP',
          ipAddress: ip,
          alertId,
          reason: 'Manual containment via UEBA Security Console',
          durationHours: 24,
        }),
      });
      const d = await res.json();
      if (res.ok && d.success) {
        showFeedback(`IP ${ip} quarantined successfully.`, 'success');
        fetchAllTelemetry(true);
        if (selectedAlert) setSelectedAlert(null);
      } else {
        showFeedback(d.error || 'Failed to block IP', 'error');
      }
    } catch {
      showFeedback('Network error during IP quarantine', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Mark Alert as False Positive
  const handleMarkFalsePositive = async (alertId: string) => {
    const reason = prompt('Provide analyst note explaining why this detection is a false positive:');
    if (reason === null) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/ueba/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'MARK_FALSE_POSITIVE', alertId, reason }),
      });
      const d = await res.json();
      if (res.ok && d.success) {
        showFeedback('Alert marked as false positive and closed.', 'success');
        fetchAllTelemetry(true);
        if (selectedAlert) setSelectedAlert(null);
      } else {
        showFeedback(d.error || 'Failed to update alert', 'error');
      }
    } catch {
      showFeedback('Network error updating alert', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Add Note to Incident
  const handleAddIncidentNote = async (incidentId: string) => {
    if (!newNoteText.trim()) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/ueba/investigation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ADD_NOTE', incidentId, note: newNoteText.trim() }),
      });
      const d = await res.json();
      if (res.ok && d.success) {
        showFeedback('Investigation note appended.', 'success');
        setNewNoteText('');
        fetchAllTelemetry(true);
      }
    } finally {
      setActionLoading(false);
    }
  };

  // Unblock an IP from quarantine
  const handleUnblockIp = async (ip: string) => {
    if (!confirm(`Lift quarantine containment for IP ${ip}?`)) return;
    try {
      const res = await fetch('/api/admin/security/block-ip', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip }),
      });
      if (res.ok) {
        showFeedback(`IP ${ip} quarantine lifted.`, 'success');
        fetchAllTelemetry(true);
      }
    } catch {
      showFeedback('Failed to unblock IP', 'error');
    }
  };

  // Trigger test attack event simulation
  const handleSimulateAttack = async () => {
    try {
      const sampleTypes = ['HMAC_MISMATCH', 'REPLAY_ATTACK', 'FAILED_LOGIN', 'RATE_LIMIT_EXCEEDED', 'UNTRUSTED_ORIGIN'];
      const chosen = sampleTypes[Math.floor(Math.random() * sampleTypes.length)];
      await fetch('/api/admin/security/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventType: chosen,
          severity: chosen.includes('HMAC') || chosen.includes('REPLAY') ? 'CRITICAL' : 'HIGH',
          clientType: chosen.includes('HMAC') ? 'mobile' : 'web',
          ipAddress: `198.51.100.${Math.floor(Math.random() * 200 + 1)}`,
          path: '/api/cards/active',
          method: 'POST',
          detail: `Simulated ${chosen} threat detection event for verification test.`,
          metadata: { testId: Math.random().toString(36).substring(7) },
        }),
      });
      showFeedback(`Test threat event injected: ${chosen}`, 'success');
      fetchAllTelemetry(true);
    } catch {
      showFeedback('Failed to simulate test threat event.', 'error');
    }
  };

  // Manual Block IP Modal Form submit
  const handleBlockFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockFormIp.trim()) return;
    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/security/block-ip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ip: blockFormIp.trim(),
          reason: blockFormReason.trim() || 'Manual containment via UEBA Security Console',
          durationHours: parseInt(blockFormDuration, 10),
        }),
      });
      if (res.ok) {
        setShowBlockModal(false);
        setBlockFormIp('');
        setBlockFormReason('');
        showFeedback(`IP ${blockFormIp} quarantined.`, 'success');
        fetchAllTelemetry(true);
      }
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      {/* Toast Feedback */}
      {feedback && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 24,
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            padding: '0.75rem 1.25rem',
            borderRadius: 10,
            color: feedback.type === 'success' ? '#065f46' : '#991b1b',
            background: feedback.type === 'success' ? '#ecfdf5' : '#fef2f2',
            border: `1px solid ${feedback.type === 'success' ? '#a7f3d0' : '#fecaca'}`,
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1)',
            fontWeight: 650,
            fontSize: '0.88rem',
          }}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Header */}
      <header className={styles.header}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <h1 className={styles.title}>
              <ShieldCheck size={28} style={{ color: '#0052ff' }} />
              Security & UEBA Monitoring
            </h1>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 800,
                color: overview?.overallStatus === 'HIGH_ALERT' ? '#dc2626' : overview?.overallStatus === 'ELEVATED' ? '#d97706' : '#059669',
                background: overview?.overallStatus === 'HIGH_ALERT' ? '#fef2f2' : overview?.overallStatus === 'ELEVATED' ? '#fffbeb' : '#ecfdf5',
                border: `1px solid ${overview?.overallStatus === 'HIGH_ALERT' ? '#fecaca' : overview?.overallStatus === 'ELEVATED' ? '#fde68a' : '#a7f3d0'}`,
                padding: '0.2rem 0.65rem',
                borderRadius: 999,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: overview?.overallStatus === 'HIGH_ALERT' ? '#ef4444' : overview?.overallStatus === 'ELEVATED' ? '#f59e0b' : '#10b981',
                  boxShadow: `0 0 6px ${overview?.overallStatus === 'HIGH_ALERT' ? '#ef4444' : overview?.overallStatus === 'ELEVATED' ? '#f59e0b' : '#10b981'}`,
                }}
              />
              {overview?.overallStatus === 'HIGH_ALERT' ? 'HIGH ALERT' : overview?.overallStatus === 'ELEVATED' ? 'ELEVATED RISK' : 'NORMAL POSTURE'}
            </span>
          </div>
          <p className={styles.subtitle}>
            User & Entity Behavior Analytics (UEBA), cryptographic HMAC defense, distributed replay protection & threat correlation.
          </p>
        </div>

        {/* Global Toolbar */}
        <div className={styles.headerActions}>
          <button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={styles.actionBtn}
            style={{
              borderColor: autoRefresh ? '#a7f3d0' : '#e2e8f0',
              background: autoRefresh ? '#f0fdf4' : '#ffffff',
              color: autoRefresh ? '#15803d' : '#475569',
            }}
          >
            <Radio size={14} className={autoRefresh ? 'animate-pulse' : ''} />
            <span>{autoRefresh ? 'Live Feed: ON' : 'Live Feed: PAUSED'}</span>
          </button>

          <button
            type="button"
            onClick={() => fetchAllTelemetry(true)}
            disabled={refreshing}
            className={styles.actionBtn}
          >
            <RotateCcw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>{refreshing ? 'Syncing...' : 'Sync Now'}</span>
          </button>

          <button
            type="button"
            onClick={handleSimulateAttack}
            className={styles.actionBtn}
          >
            <Zap size={14} style={{ color: '#d97706' }} />
            <span>Simulate Threat</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBlockFormIp('');
              setBlockFormReason('');
              setShowBlockModal(true);
            }}
            className={styles.actionBtnDanger}
          >
            <Ban size={14} />
            <span>+ Quarantine IP</span>
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <div className={styles.tabsContainer}>
        <button
          className={activeTab === 'OVERVIEW' ? styles.tabBtnActive : styles.tabBtn}
          onClick={() => setActiveTab('OVERVIEW')}
        >
          <Layers size={16} />
          <span>Security Overview</span>
        </button>

        <button
          className={activeTab === 'THREATS' ? styles.tabBtnActive : styles.tabBtn}
          onClick={() => setActiveTab('THREATS')}
        >
          <ShieldAlert size={16} />
          <span>Threat Activity</span>
          <span className={activeTab === 'THREATS' ? styles.tabBadgeActive : styles.tabBadge}>
            {alerts.length}
          </span>
        </button>

        <button
          className={activeTab === 'UEBA' ? styles.tabBtnActive : styles.tabBtn}
          onClick={() => setActiveTab('UEBA')}
        >
          <Users size={16} />
          <span>User Behavior (UEBA)</span>
          {overview?.suspiciousAccountsCount ? (
            <span style={{ background: '#fee2e2', color: '#dc2626', fontSize: '0.72rem', padding: '0.1rem 0.45rem', borderRadius: 999, fontWeight: 800 }}>
              {overview.suspiciousAccountsCount} At Risk
            </span>
          ) : null}
        </button>

        <button
          className={activeTab === 'INVESTIGATION' ? styles.tabBtnActive : styles.tabBtn}
          onClick={() => setActiveTab('INVESTIGATION')}
        >
          <FileText size={16} />
          <span>Investigation Centre</span>
          {incidents.filter((i) => i.status === 'OPEN').length > 0 && (
            <span style={{ background: '#dc2626', color: '#ffffff', fontSize: '0.72rem', padding: '0.1rem 0.45rem', borderRadius: 999, fontWeight: 800 }}>
              {incidents.filter((i) => i.status === 'OPEN').length} Open
            </span>
          )}
        </button>

        <button
          className={activeTab === 'ANALYTICS' ? styles.tabBtnActive : styles.tabBtn}
          onClick={() => setActiveTab('ANALYTICS')}
        >
          <BarChart3 size={16} />
          <span>Security Analytics</span>
        </button>
      </div>

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 1: SECURITY OVERVIEW */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === 'OVERVIEW' && (
        <div>
          {/* Top 8 KPI Cards */}
          <div className={styles.kpiGrid}>
            <div className={styles.kpiCard}>
              <div className={styles.kpiIconWrap} style={{ background: '#edf3ff', color: '#0052ff' }}>
                <ShieldCheck size={22} />
              </div>
              <div className={styles.kpiContent}>
                <div className={styles.kpiLabel}>Total Events (24h)</div>
                <div className={styles.kpiValue}>{loading ? '...' : overview?.totalEvents24h ?? 0}</div>
                <div className={styles.kpiSubtext}>Cryptographic & Web Telemetry</div>
              </div>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiIconWrap} style={{ background: '#fef2f2', color: '#dc2626' }}>
                <ShieldAlert size={22} />
              </div>
              <div className={styles.kpiContent}>
                <div className={styles.kpiLabel}>Active Alerts</div>
                <div className={styles.kpiValue} style={{ color: '#dc2626' }}>
                  {loading ? '...' : overview?.activeAlertsCount ?? 0}
                </div>
                <div className={styles.kpiSubtext}>
                  {overview?.criticalAlertsCount ?? 0} Critical Severity
                </div>
              </div>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiIconWrap} style={{ background: '#fffbeb', color: '#d97706' }}>
                <UserX size={22} />
              </div>
              <div className={styles.kpiContent}>
                <div className={styles.kpiLabel}>Suspicious Accounts</div>
                <div className={styles.kpiValue} style={{ color: '#d97706' }}>
                  {loading ? '...' : overview?.suspiciousAccountsCount ?? 0}
                </div>
                <div className={styles.kpiSubtext}>Risk score &ge; 75 (High / Critical)</div>
              </div>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiIconWrap} style={{ background: '#f8fafc', color: '#475569' }}>
                <Lock size={22} />
              </div>
              <div className={styles.kpiContent}>
                <div className={styles.kpiLabel}>Failed Logins (24h)</div>
                <div className={styles.kpiValue}>{loading ? '...' : overview?.failedLogins24h ?? 0}</div>
                <div className={styles.kpiSubtext}>Brute-force baseline tracking</div>
              </div>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiIconWrap} style={{ background: '#f0fdf4', color: '#16a34a' }}>
                <Server size={22} />
              </div>
              <div className={styles.kpiContent}>
                <div className={styles.kpiLabel}>API Anomalies</div>
                <div className={styles.kpiValue} style={{ color: '#16a34a' }}>
                  {loading ? '...' : overview?.apiAnomalies24h ?? 0}
                </div>
                <div className={styles.kpiSubtext}>Rate limits, HMAC & CSRF blocks</div>
              </div>
            </div>

            <div className={styles.kpiCard}>
              <div className={styles.kpiIconWrap} style={{ background: '#fdf2f8', color: '#db2777' }}>
                <Ban size={22} />
              </div>
              <div className={styles.kpiContent}>
                <div className={styles.kpiLabel}>Quarantined IPs</div>
                <div className={styles.kpiValue} style={{ color: '#db2777' }}>
                  {blockedIps.length}
                </div>
                <div className={styles.kpiSubtext}>Immediate 403 perimeter drop</div>
              </div>
            </div>
          </div>

          {/* Defense Matrix & Live Incident Overview */}
          <div className={styles.matrixGrid}>
            {/* Active Defense Architecture */}
            <div className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2 className={styles.panelTitle}>
                  <Shield size={18} style={{ color: '#0052ff' }} />
                  Cryptographic Defense Architecture
                </h2>
                <span style={{ fontSize: '0.75rem', color: '#059669', fontWeight: 800 }}>4 / 4 ACTIVE</span>
              </div>

              <div className={styles.defenseGrid}>
                <div className={styles.defenseCard}>
                  <CheckCircle2 size={18} className={styles.defenseIconPass} />
                  <div>
                    <div className={styles.defenseTitle}>Mobile HMAC-SHA256 Gateway</div>
                    <div className={styles.defenseDesc}>
                      Ephemeral handshake bootstrap & session-derived HMAC-SHA256 request/response validation. Zero embedded keys in binary.
                    </div>
                  </div>
                </div>

                <div className={styles.defenseCard}>
                  <CheckCircle2 size={18} className={styles.defenseIconPass} />
                  <div>
                    <div className={styles.defenseTitle}>Distributed Anti-Replay Lock</div>
                    <div className={styles.defenseDesc}>
                      Atomic PostgreSQL unique constraint on transaction_nonces table protecting across serverless instances and cold starts.
                    </div>
                  </div>
                </div>

                <div className={styles.defenseCard}>
                  <CheckCircle2 size={18} className={styles.defenseIconPass} />
                  <div>
                    <div className={styles.defenseTitle}>Server-Side Session Revocation</div>
                    <div className={styles.defenseDesc}>
                      Instant token invalidation via revoked_tokens table on logout and atomic tokenVersion bulk invalidation on password reset.
                    </div>
                  </div>
                </div>

                <div className={styles.defenseCard}>
                  <CheckCircle2 size={18} className={styles.defenseIconPass} />
                  <div>
                    <div className={styles.defenseTitle}>Web CSRF & Strict Origin Shield</div>
                    <div className={styles.defenseDesc}>
                      Cryptographic CSRF token validation, SameSite cookies, and strict cross-site Sec-Fetch-Site state mutation blocking.
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Active Incidents / Quarantined IPs Widget */}
            <div className={styles.panel}>
              <div className={styles.panelHeader}>
                <h2 className={styles.panelTitle}>
                  <AlertTriangle size={18} style={{ color: '#dc2626' }} />
                  Quarantine & Incident Triage
                </h2>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{blockedIps.length} contained</span>
              </div>

              {blockedIps.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem 1rem', color: '#64748b', fontSize: '0.85rem' }}>
                  <CheckCircle2 size={32} style={{ color: '#10b981', margin: '0 auto 0.5rem' }} />
                  <div>No IPs currently under quarantine.</div>
                  <div style={{ fontSize: '0.75rem', marginTop: '0.2rem' }}>Perimeter firewall running cleanly.</div>
                </div>
              ) : (
                <div className={styles.blockedIpList}>
                  {blockedIps.slice(0, 5).map((ip) => (
                    <div key={ip.ipAddress} className={styles.blockedIpRow}>
                      <div>
                        <div style={{ fontWeight: 800, fontFamily: 'monospace' }}>{ip.ipAddress}</div>
                        <div style={{ fontSize: '0.72rem', color: '#991b1b' }}>{ip.reason}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUnblockIp(ip.ipAddress)}
                        className={styles.unblockBtn}
                      >
                        Lift Quarantine
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 2: THREAT ACTIVITY */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === 'THREATS' && (
        <div className={styles.eventsCard}>
          {/* Filters Bar */}
          <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 240 }}>
              <Search size={15} style={{ position: 'absolute', left: 12, top: 11, color: '#94a3b8' }} />
              <input
                type="text"
                placeholder="Search by title, IP address, user, or threat entity..."
                value={threatSearch}
                onChange={(e) => setThreatSearch(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem 0.55rem 2.25rem',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                }}
              />
            </div>

            <select
              value={threatCategoryFilter}
              onChange={(e) => setThreatCategoryFilter(e.target.value)}
              style={{
                padding: '0.55rem 0.85rem',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                fontSize: '0.82rem',
                background: '#ffffff',
                fontWeight: 650,
              }}
            >
              <option value="ALL">All Categories</option>
              <option value="BRUTE_FORCE">Brute Force</option>
              <option value="CREDENTIAL_STUFFING">Credential Stuffing</option>
              <option value="ACCOUNT_TAKEOVER">Account Takeover</option>
              <option value="NONCE_REPLAY">Nonce Replay</option>
              <option value="HMAC_MISMATCH">HMAC Mismatch</option>
              <option value="PRIVILEGE_ESCALATION">Privilege Escalation</option>
              <option value="UNAUTHORIZED_ADMIN">Unauthorized Admin</option>
              <option value="API_ABUSE">API Abuse</option>
              <option value="BULK_DATA_ACCESS">Bulk Data Access</option>
              <option value="UNTRUSTED_ORIGIN">Untrusted Origin</option>
            </select>

            <select
              value={threatSeverityFilter}
              onChange={(e) => setThreatSeverityFilter(e.target.value)}
              style={{
                padding: '0.55rem 0.85rem',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                fontSize: '0.82rem',
                background: '#ffffff',
                fontWeight: 650,
              }}
            >
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
              <option value="INFORMATIONAL">Informational</option>
            </select>
          </div>

          {/* Table */}
          <div className={styles.tableWrapper}>
            <table className={styles.eventsTable}>
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Severity</th>
                  <th>Category</th>
                  <th>Threat Title & Target</th>
                  <th>Risk Score</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {alerts.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b' }}>
                      No threat alerts match the current filter criteria.
                    </td>
                  </tr>
                ) : (
                  alerts.map((a) => {
                    const sevClass =
                      a.severity === 'CRITICAL'
                        ? styles.sevCritical
                        : a.severity === 'HIGH'
                        ? styles.sevHigh
                        : a.severity === 'MEDIUM'
                        ? styles.sevMedium
                        : a.severity === 'LOW'
                        ? styles.sevLow
                        : styles.sevInformational;

                    const statusClass =
                      a.status === 'NEW'
                        ? styles.statusNew
                        : a.status === 'INVESTIGATING'
                        ? styles.statusInvestigating
                        : a.status === 'CONTAINED'
                        ? styles.statusContained
                        : a.status === 'RESOLVED'
                        ? styles.statusResolved
                        : styles.statusFalsePositive;

                    return (
                      <tr key={a.id}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', color: '#64748b' }}>
                          {formatRelativeTime(a.createdAt)}
                        </td>
                        <td>
                          <span className={sevClass}>{a.severity}</span>
                        </td>
                        <td style={{ fontWeight: 750, fontSize: '0.78rem', color: '#334155' }}>
                          {a.category.replace('_', ' ')}
                        </td>
                        <td>
                          <div style={{ fontWeight: 800, color: '#0f172a' }}>{a.title}</div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b', fontFamily: 'monospace' }}>
                            {a.entityId} {a.ipAddress ? `· ${a.ipAddress}` : ''}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <div
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: '50%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 850,
                                fontSize: '0.75rem',
                                color: a.riskScore >= 75 ? '#dc2626' : a.riskScore >= 50 ? '#d97706' : '#16a34a',
                                background: a.riskScore >= 75 ? '#fee2e2' : a.riskScore >= 50 ? '#fef3c7' : '#ecfdf5',
                              }}
                            >
                              {a.riskScore}
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={statusClass}>{a.status}</span>
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => setSelectedAlert(a)}
                            className={styles.actionBtn}
                            style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                          >
                            <Eye size={13} />
                            <span>Inspect</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 3: USER BEHAVIOR ANALYTICS (UEBA) */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === 'UEBA' && (
        <div className={styles.eventsCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0 }}>Entity Risk Profiles & Behavioral Anomaly Index</h2>
              <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0.2rem 0 0' }}>
                Monitors account deviation scores, unfamiliar IP/device footprints, and failed authentication velocities.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                type="text"
                placeholder="Search user by name or email..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                style={{
                  padding: '0.5rem 0.75rem',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                }}
              />
              <select
                value={userRiskFilter}
                onChange={(e) => setUserRiskFilter(e.target.value)}
                style={{
                  padding: '0.5rem 0.75rem',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                  background: '#ffffff',
                  fontWeight: 650,
                }}
              >
                <option value="ALL">All Risk Levels</option>
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </div>
          </div>

          <div className={styles.tableWrapper}>
            <table className={styles.eventsTable}>
              <thead>
                <tr>
                  <th>User Entity</th>
                  <th>Risk Level</th>
                  <th>Risk Score</th>
                  <th>Behavioral Anomalies</th>
                  <th>Auth Failures (24h)</th>
                  <th>Last Evaluated</th>
                  <th>Containment Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b' }}>
                      No user entities found matching filter criteria.
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const sevClass =
                      u.riskLevel === 'CRITICAL'
                        ? styles.sevCritical
                        : u.riskLevel === 'HIGH'
                        ? styles.sevHigh
                        : u.riskLevel === 'MEDIUM'
                        ? styles.sevMedium
                        : styles.sevLow;

                    return (
                      <tr key={u.userId}>
                        <td>
                          <div style={{ fontWeight: 800, color: '#0f172a' }}>{u.name}</div>
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{u.email} (ID: {u.userId})</div>
                        </td>
                        <td>
                          <span className={sevClass}>{u.riskLevel}</span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <div
                              style={{
                                width: 36,
                                height: 36,
                                borderRadius: '50%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 850,
                                fontSize: '0.82rem',
                                color: u.riskScore >= 75 ? '#dc2626' : u.riskScore >= 50 ? '#d97706' : '#16a34a',
                                background: u.riskScore >= 75 ? '#fee2e2' : u.riskScore >= 50 ? '#fef3c7' : '#ecfdf5',
                              }}
                            >
                              {u.riskScore}
                            </div>
                            <span style={{ fontSize: '0.72rem', color: '#64748b' }}>/ 100</span>
                          </div>
                        </td>
                        <td>
                          <span style={{ fontWeight: 800, color: u.anomalyCount > 0 ? '#d97706' : '#64748b' }}>
                            {u.anomalyCount} anomalies
                          </span>
                        </td>
                        <td>
                          <span style={{ color: u.failedLogins24h >= 5 ? '#dc2626' : '#64748b', fontWeight: u.failedLogins24h >= 5 ? 800 : 500 }}>
                            {u.failedLogins24h} failures
                          </span>
                        </td>
                        <td style={{ fontSize: '0.78rem', color: '#64748b' }}>
                          {formatRelativeTime(u.lastActive)}
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => handleRevokeUserSessions(u.userId)}
                            className={styles.actionBtnDanger}
                            style={{ padding: '0.35rem 0.65rem', fontSize: '0.72rem' }}
                            title="Instantly invalidate all active session JWTs for this user"
                          >
                            <UserX size={13} />
                            <span>Revoke Sessions</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 4: INVESTIGATION CENTRE */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === 'INVESTIGATION' && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1.25rem' }}>
            <div className={styles.eventsCard}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                <div>
                  <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0 }}>Active Security Incidents & Case Management</h2>
                  <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0.2rem 0 0' }}>
                    Correlated multi-event incident cases requiring analyst review, containment notes, and post-incident resolution.
                  </p>
                </div>
              </div>

              {incidents.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b' }}>
                  <CheckCircle2 size={36} style={{ color: '#10b981', margin: '0 auto 0.5rem' }} />
                  <div style={{ fontWeight: 800 }}>No security incidents currently active.</div>
                  <div style={{ fontSize: '0.8rem', marginTop: '0.25rem' }}>System telemetry indicates clean threat posture.</div>
                </div>
              ) : (
                incidents.map((inc) => (
                  <div key={inc.id} className={styles.incidentCard}>
                    <div className={styles.incidentHeader}>
                      <div>
                        <div className={styles.incidentNumber}>{inc.incidentNumber}</div>
                        <h3 style={{ fontSize: '1rem', fontWeight: 850, margin: '0.2rem 0', color: '#0f172a' }}>{inc.title}</h3>
                        <p style={{ fontSize: '0.82rem', color: '#475569', margin: '0.25rem 0' }}>{inc.summary}</p>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span className={inc.severity === 'CRITICAL' ? styles.sevCritical : styles.sevHigh}>
                          {inc.severity}
                        </span>
                        <span className={inc.status === 'OPEN' ? styles.statusNew : styles.statusResolved}>
                          {inc.status}
                        </span>
                      </div>
                    </div>

                    {/* Affected Entities */}
                    <div style={{ display: 'flex', gap: '0.5rem', margin: '0.5rem 0', flexWrap: 'wrap' }}>
                      {inc.affectedEntities.map((ent, idx) => (
                        <span
                          key={idx}
                          style={{
                            fontSize: '0.72rem',
                            fontFamily: 'monospace',
                            background: '#f1f5f9',
                            padding: '0.15rem 0.5rem',
                            borderRadius: 4,
                            color: '#334155',
                          }}
                        >
                          {ent.type}: {ent.id}
                        </span>
                      ))}
                    </div>

                    {/* Investigation Notes Stream */}
                    {inc.notes && inc.notes.length > 0 && (
                      <div style={{ marginTop: '0.75rem', background: '#f8fafc', padding: '0.75rem 1rem', borderRadius: 8 }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#475569', marginBottom: '0.35rem' }}>
                          Analyst Notes & Actions:
                        </div>
                        {inc.notes.slice(0, 3).map((n) => (
                          <div key={n.id} className={styles.timelineItem}>
                            <Clock size={13} style={{ color: '#94a3b8', marginTop: 3 }} />
                            <div style={{ fontSize: '0.78rem' }}>
                              <span style={{ fontWeight: 800, color: '#0f172a' }}>{n.author}</span>
                              <span style={{ color: '#64748b', marginLeft: 6 }}>({formatRelativeTime(n.createdAt)}):</span>
                              <div style={{ color: '#334155', marginTop: 2 }}>{n.note}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Actions Toolbar */}
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        placeholder="Add investigation note..."
                        value={selectedIncident?.id === inc.id ? newNoteText : ''}
                        onFocus={() => setSelectedIncident(inc)}
                        onChange={(e) => {
                          setSelectedIncident(inc);
                          setNewNoteText(e.target.value);
                        }}
                        style={{
                          flex: 1,
                          padding: '0.45rem 0.75rem',
                          borderRadius: 6,
                          border: '1px solid #cbd5e1',
                          fontSize: '0.78rem',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleAddIncidentNote(inc.id)}
                        className={styles.actionBtn}
                        style={{ padding: '0.45rem 0.85rem', fontSize: '0.78rem' }}
                      >
                        <Send size={13} />
                        <span>Post Note</span>
                      </button>

                      {inc.status !== 'RESOLVED' && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = prompt('Provide final incident resolution summary:');
                            if (!res) return;
                            await fetch('/api/admin/ueba/investigation', {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ type: 'INCIDENT', id: inc.id, status: 'RESOLVED', resolutionSummary: res }),
                            });
                            showFeedback('Incident resolved and archived.', 'success');
                            fetchAllTelemetry(true);
                          }}
                          className={styles.actionBtn}
                          style={{ padding: '0.45rem 0.85rem', fontSize: '0.78rem', color: '#16a34a', borderColor: '#bbf7d0' }}
                        >
                          <CheckCircle2 size={13} />
                          <span>Resolve Incident</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* TAB 5: SECURITY ANALYTICS */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {activeTab === 'ANALYTICS' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Hourly Trend Chart */}
          <div className={styles.eventsCard}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: '0 0 0.5rem 0' }}>24-Hour Telemetry & Threat Velocity</h2>
            <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0 0 1.25rem 0' }}>
              Correlated hourly activity streams comparing aggregate platform requests against anomaly detections.
            </p>

            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.35rem', height: 180, padding: '1rem 0', borderBottom: '1px solid #e2e8f0' }}>
              {analytics?.timeline.map((item, idx) => {
                const maxVal = Math.max(10, ...analytics.timeline.map((t) => t.totalEvents));
                const heightPercent = Math.min(100, Math.max(8, (item.totalEvents / maxVal) * 100));
                const threatPercent = item.threats > 0 ? Math.min(100, (item.threats / item.totalEvents) * 100) : 0;

                return (
                  <div
                    key={idx}
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      height: '100%',
                      justifyContent: 'flex-end',
                    }}
                    title={`${item.hour}: ${item.totalEvents} events, ${item.threats} threats, ${item.authFails} auth failures`}
                  >
                    <div
                      style={{
                        width: '100%',
                        height: `${heightPercent}%`,
                        background: item.threats > 0 ? '#ef4444' : '#0052ff',
                        borderRadius: '3px 3px 0 0',
                        transition: 'height 0.3s ease',
                      }}
                    />
                    <span style={{ fontSize: '0.62rem', color: '#94a3b8', marginTop: 4, writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                      {item.hour.split(' ')[1]}
                    </span>
                  </div>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: '1.5rem', marginTop: '1rem', fontSize: '0.75rem', fontWeight: 700, justifyContent: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ width: 10, height: 10, background: '#0052ff', borderRadius: 2 }} />
                <span>Normal Platform Traffic</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ width: 10, height: 10, background: '#ef4444', borderRadius: 2 }} />
                <span>Threat / Anomaly Detections</span>
              </div>
            </div>
          </div>

          {/* Histograms & Category Distributions */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
            {/* Risk Score Histogram */}
            <div className={styles.eventsCard}>
              <h3 style={{ fontSize: '1rem', fontWeight: 800, margin: '0 0 1rem 0' }}>User Population Risk Distribution</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 750, marginBottom: 3 }}>
                    <span style={{ color: '#16a34a' }}>Low Risk (0 - 50)</span>
                    <span>{(analytics?.riskHistogram.informational ?? 0) + (analytics?.riskHistogram.low ?? 0)} users</span>
                  </div>
                  <div style={{ height: 8, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        background: '#16a34a',
                        width: `${Math.min(100, (((analytics?.riskHistogram.informational ?? 0) + (analytics?.riskHistogram.low ?? 0)) / Math.max(1, analytics?.totalMonitoredUsers ?? 1)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 750, marginBottom: 3 }}>
                    <span style={{ color: '#d97706' }}>Medium Risk (51 - 75)</span>
                    <span>{analytics?.riskHistogram.medium ?? 0} users</span>
                  </div>
                  <div style={{ height: 8, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        background: '#d97706',
                        width: `${Math.min(100, ((analytics?.riskHistogram.medium ?? 0) / Math.max(1, analytics?.totalMonitoredUsers ?? 1)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 750, marginBottom: 3 }}>
                    <span style={{ color: '#dc2626' }}>High & Critical Risk (76 - 100)</span>
                    <span>{(analytics?.riskHistogram.high ?? 0) + (analytics?.riskHistogram.critical ?? 0)} users</span>
                  </div>
                  <div style={{ height: 8, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        background: '#dc2626',
                        width: `${Math.min(100, (((analytics?.riskHistogram.high ?? 0) + (analytics?.riskHistogram.critical ?? 0)) / Math.max(1, analytics?.totalMonitoredUsers ?? 1)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Top Threat Categories */}
            <div className={styles.eventsCard}>
              <h3 style={{ fontSize: '1rem', fontWeight: 800, margin: '0 0 1rem 0' }}>Threat Vectors by Frequency</h3>
              {analytics?.categoryDistribution.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: '#64748b', textAlign: 'center', padding: '1.5rem 0' }}>
                  No threat events recorded in this window.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {analytics?.categoryDistribution.map((c) => (
                    <div key={c.category} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem 0.75rem', background: '#f8fafc', borderRadius: 6, fontSize: '0.8rem' }}>
                      <span style={{ fontWeight: 750, color: '#334155' }}>{c.category.replace('_', ' ')}</span>
                      <span style={{ background: '#e2e8f0', padding: '0.15rem 0.5rem', borderRadius: 999, fontWeight: 800 }}>
                        {c.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* MODAL: ALERT INSPECTOR */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {selectedAlert && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 680,
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.75rem',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
              <div>
                <span className={selectedAlert.severity === 'CRITICAL' ? styles.sevCritical : styles.sevHigh}>
                  {selectedAlert.severity} ({selectedAlert.riskScore}/100)
                </span>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 850, margin: '0.4rem 0 0.2rem 0', color: '#0f172a' }}>
                  {selectedAlert.title}
                </h3>
                <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  Category: <strong>{selectedAlert.category}</strong> · Detected {formatRelativeTime(selectedAlert.createdAt)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAlert(null)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: 10, marginBottom: '1rem' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 750, color: '#0f172a', marginBottom: '0.35rem' }}>Detection Explanation:</div>
              <p style={{ fontSize: '0.82rem', color: '#475569', margin: 0, lineHeight: 1.45 }}>
                {selectedAlert.explanation || selectedAlert.description}
              </p>
            </div>

            {selectedAlert.evidence && (
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: 750, color: '#0f172a', marginBottom: '0.35rem' }}>Forensic Evidence & Context:</div>
                <pre
                  style={{
                    background: '#0f172a',
                    color: '#38bdf8',
                    padding: '0.85rem',
                    borderRadius: 8,
                    fontSize: '0.75rem',
                    overflowX: 'auto',
                    fontFamily: 'monospace',
                  }}
                >
                  {JSON.stringify(selectedAlert.evidence, null, 2)}
                </pre>
              </div>
            )}

            {selectedAlert.recommendedResponse && (
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', padding: '0.85rem 1rem', borderRadius: 8, marginBottom: '1.25rem' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#1e40af', marginBottom: 2 }}>Recommended Response Playbook:</div>
                <div style={{ fontSize: '0.78rem', color: '#1e3a8a' }}>{selectedAlert.recommendedResponse}</div>
              </div>
            )}

            {/* Modal Actions */}
            <div style={{ display: 'flex', gap: '0.65rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              {selectedAlert.ipAddress && selectedAlert.ipAddress !== '127.0.0.1' && (
                <button
                  type="button"
                  onClick={() => handleQuarantineIp(selectedAlert.ipAddress!, selectedAlert.id)}
                  className={styles.actionBtnDanger}
                >
                  <Ban size={14} />
                  <span>Quarantine IP ({selectedAlert.ipAddress})</span>
                </button>
              )}

              {selectedAlert.userId && (
                <button
                  type="button"
                  onClick={() => handleRevokeUserSessions(selectedAlert.userId!, selectedAlert.id)}
                  className={styles.actionBtn}
                  style={{ color: '#d97706', borderColor: '#fde68a' }}
                >
                  <UserX size={14} />
                  <span>Revoke User Sessions</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleMarkFalsePositive(selectedAlert.id)}
                className={styles.actionBtn}
              >
                <Flag size={14} />
                <span>Mark False Positive</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* MODAL: MANUAL IP BLOCK */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {showBlockModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 480,
              width: '100%',
              padding: '1.75rem',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Ban size={18} style={{ color: '#dc2626' }} />
                Quarantine IP Address
              </h3>
              <button
                type="button"
                onClick={() => setShowBlockModal(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleBlockFormSubmit}>
              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 750, color: '#334155', marginBottom: 4 }}>
                  Target IPv4 or IPv6 Address:
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 198.51.100.45"
                  value={blockFormIp}
                  onChange={(e) => setBlockFormIp(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                    fontFamily: 'monospace',
                  }}
                />
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 750, color: '#334155', marginBottom: 4 }}>
                  Quarantine Duration:
                </label>
                <select
                  value={blockFormDuration}
                  onChange={(e) => setBlockFormDuration(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                    background: '#ffffff',
                  }}
                >
                  <option value="6">6 Hours</option>
                  <option value="12">12 Hours</option>
                  <option value="24">24 Hours (Standard)</option>
                  <option value="72">72 Hours</option>
                  <option value="168">7 Days</option>
                </select>
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 750, color: '#334155', marginBottom: 4 }}>
                  Incident Containment Justification:
                </label>
                <textarea
                  rows={3}
                  placeholder="Reason for manual containment..."
                  value={blockFormReason}
                  onChange={(e) => setBlockFormReason(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.82rem',
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => setShowBlockModal(false)}
                  className={styles.actionBtn}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className={styles.actionBtnDanger}
                >
                  {actionLoading ? 'Quarantining...' : 'Enforce Quarantine'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
