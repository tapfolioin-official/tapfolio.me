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
  Loader2,
  Trash2,
} from 'lucide-react';
import styles from '../dashboard/dashboard.module.css';

interface SecurityMetrics {
  total24h: number;
  hmacViolations24h: number;
  csrfBlocks24h: number;
  replayBlocks24h: number;
  rateLimitBlocks24h: number;
  blockedIpsCount: number;
  severityBreakdown: {
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
  recentBreakdownByType: Record<string, number>;
}

interface SecurityEvent {
  id: string;
  eventType: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  clientType: 'web' | 'mobile' | 'system';
  ipAddress: string;
  path: string;
  method: string;
  detail: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

interface BlockedIp {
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
  const [metrics, setMetrics] = useState<SecurityMetrics | null>(null);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [blockedIps, setBlockedIps] = useState<BlockedIp[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Filters
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals & Inspection
  const [inspectedEvent, setInspectedEvent] = useState<SecurityEvent | null>(null);
  const [showBlockModal, setShowBlockModal] = useState(false);
  const [blockFormIp, setBlockFormIp] = useState('');
  const [blockFormReason, setBlockFormReason] = useState('');
  const [blockFormDuration, setBlockFormDuration] = useState('24');
  const [actionLoading, setActionLoading] = useState(false);

  const showFeedback = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 4500);
  };

  // Fetch all security telemetry
  const fetchTelemetry = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const [metricsRes, eventsRes, blockedRes] = await Promise.all([
          fetch('/api/admin/security/metrics'),
          fetch(
            `/api/admin/security/events?severity=${severityFilter}&eventType=${typeFilter}&search=${encodeURIComponent(
              searchQuery
            )}&limit=100`
          ),
          fetch('/api/admin/security/block-ip'),
        ]);

        if (metricsRes.ok) {
          const mData = await metricsRes.json();
          setMetrics(mData.metrics);
        }
        if (eventsRes.ok) {
          const eData = await eventsRes.json();
          setEvents(eData.events || []);
        }
        if (blockedRes.ok) {
          const bData = await blockedRes.json();
          setBlockedIps(bData.blockedIps || []);
        }
        setLastRefreshed(new Date());
      } catch (err) {
        console.error('Failed to load security telemetry:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [severityFilter, typeFilter, searchQuery]
  );

  useEffect(() => {
    fetchTelemetry();
  }, [fetchTelemetry]);

  // Auto-refresh interval (15 seconds)
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchTelemetry(true);
    }, 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchTelemetry]);

  // Handle blocking an IP
  const handleBlockIp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockFormIp.trim()) return;

    setActionLoading(true);
    try {
      const res = await fetch('/api/admin/security/block-ip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ip: blockFormIp.trim(),
          reason: blockFormReason.trim() || 'Manual containment via Security Intelligence Center',
          durationHours: parseInt(blockFormDuration, 10),
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setShowBlockModal(false);
        setBlockFormIp('');
        setBlockFormReason('');
        showFeedback(data.message || `IP ${blockFormIp} quarantined successfully!`, 'success');
        fetchTelemetry();
      } else {
        showFeedback(data.error || 'Failed to block IP.', 'error');
      }
    } catch (err) {
      showFeedback('Network error while blocking IP.', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Handle unblocking an IP
  const handleUnblockIp = async (ip: string) => {
    if (!confirm(`Are you sure you want to lift containment for IP ${ip}?`)) return;
    try {
      const res = await fetch('/api/admin/security/block-ip', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showFeedback(data.message || `IP ${ip} has been unblocked.`, 'success');
        fetchTelemetry();
      } else {
        showFeedback(data.error || 'Failed to unblock IP.', 'error');
      }
    } catch (err) {
      showFeedback('Network error while unblocking IP.', 'error');
    }
  };

  // Trigger test attack event simulation
  const handleSimulateAttack = async () => {
    try {
      const sampleTypes = ['HMAC_MISMATCH', 'REPLAY_ATTACK', 'CSRF_VIOLATION', 'UNTRUSTED_ORIGIN'];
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
      fetchTelemetry(true);
    } catch (err) {
      showFeedback('Failed to simulate test threat event.', 'error');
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
            animation: 'fadeIn 0.2s ease-in-out',
          }}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Header */}
      <header className={styles.header}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <h1 className={styles.title}>Security & Threat Intelligence</h1>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 800,
                color: '#059669',
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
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
                  background: '#10b981',
                  boxShadow: '0 0 6px #10b981',
                }}
              />
              Live Defense Active
            </span>
          </div>
          <p className={styles.subtitle}>
            Real-time cryptographic audit telemetry, HMAC & CSRF attack containment, and active IP firewall containment.
          </p>
        </div>

        {/* Controls Toolbar */}
        <div className={styles.headerRight} style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {/* Polling Toggle */}
          <button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            style={{
              padding: '0.55rem 0.85rem',
              borderRadius: 8,
              border: `1px solid ${autoRefresh ? '#a7f3d0' : '#cbd5e1'}`,
              background: autoRefresh ? '#f0fdf4' : '#ffffff',
              color: autoRefresh ? '#15803d' : '#475569',
              fontSize: '0.8rem',
              fontWeight: 750,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: autoRefresh ? '#22c55e' : '#94a3b8',
              }}
            />
            {autoRefresh ? 'Live Stream: On' : 'Live Stream: Off'}
          </button>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={() => fetchTelemetry(true)}
            disabled={refreshing}
            className={styles.refreshBtn}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 0.95rem',
              borderRadius: 8,
              fontSize: '0.82rem',
              fontWeight: 750,
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
          </button>

          {/* Simulate Threat Test Button */}
          <button
            type="button"
            onClick={handleSimulateAttack}
            style={{
              padding: '0.55rem 0.95rem',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#334155',
              fontSize: '0.82rem',
              fontWeight: 750,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <Zap size={14} style={{ color: '#d97706' }} />
            <span>Simulate Threat</span>
          </button>

          {/* Block Malicious IP Button */}
          <button
            type="button"
            onClick={() => {
              setBlockFormIp('');
              setBlockFormReason('');
              setShowBlockModal(true);
            }}
            className={styles.primaryBtn}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1.15rem',
              borderRadius: 8,
              fontSize: '0.82rem',
              fontWeight: 750,
              background: '#dc2626',
              color: '#ffffff',
              cursor: 'pointer',
              border: 'none',
              boxShadow: '0 4px 12px rgba(220, 38, 38, 0.25)',
            }}
          >
            <Ban size={15} />
            <span>+ Block Malicious IP</span>
          </button>
        </div>
      </header>

      {/* KPI Overview Grid */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Threats Contained (24h)</span>
          <span className={styles.kpiValue} style={{ color: '#0f172a' }}>
            {loading ? '...' : metrics?.total24h ?? 0}
          </span>
          <span className={styles.kpiSubtext}>
            {metrics?.severityBreakdown.critical ?? 0} Critical · {metrics?.severityBreakdown.high ?? 0} High
          </span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Mobile HMAC Violations</span>
          <span className={styles.kpiValue} style={{ color: '#dc2626' }}>
            {loading ? '...' : metrics?.hmacViolations24h ?? 0}
          </span>
          <span className={styles.kpiSubtext}>Signature tampering & bad keys</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Web CSRF & Origin Blocks</span>
          <span className={styles.kpiValue} style={{ color: '#ea580c' }}>
            {loading ? '...' : metrics?.csrfBlocks24h ?? 0}
          </span>
          <span className={styles.kpiSubtext}>Forged cross-site mutations</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Replay Attacks Thwarted</span>
          <span className={styles.kpiValue} style={{ color: '#0284c7' }}>
            {loading ? '...' : metrics?.replayBlocks24h ?? 0}
          </span>
          <span className={styles.kpiSubtext}>Reused nonces & duplicate keys</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Contained IP Addresses</span>
          <span className={styles.kpiValue} style={{ color: '#7c3aed' }}>
            {loading ? '...' : metrics?.blockedIpsCount ?? blockedIps.length}
          </span>
          <span className={styles.kpiSubtext}>Immediate 403 firewall quarantine</span>
        </div>
      </div>

      {/* Security Architecture & Defense Matrix */}
      <div
        className={styles.panelCard}
        style={{
          marginTop: '1.75rem',
          background: '#ffffff',
          borderRadius: 14,
          border: '1px solid #e2e8f0',
          padding: '1.25rem 1.5rem',
        }}
      >
        <div style={{ marginBottom: '1rem' }}>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
            Active Cryptographic Defense Architecture
          </h2>
          <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0.2rem 0 0' }}>
            Autonomous protection mechanisms guarding web and mobile API boundaries.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.85rem' }}>
          <div
            style={{
              padding: '1rem',
              borderRadius: 10,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.2rem' }}>
                <Smartphone size={15} style={{ color: '#0052ff' }} />
                <span style={{ fontWeight: 800, fontSize: '0.85rem', color: '#0f172a' }}>
                  HMAC-SHA256 Mobile Gateway
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.72rem', color: '#64748b', lineHeight: 1.35 }}>
                Session Key Derivation & Sliding Nonce (5m)
              </p>
            </div>
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 800,
                color: '#059669',
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                padding: '0.15rem 0.5rem',
                borderRadius: 4,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                flexShrink: 0,
              }}
            >
              <CheckCircle2 size={11} /> ENFORCING
            </span>
          </div>

          <div
            style={{
              padding: '1rem',
              borderRadius: 10,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.2rem' }}>
                <Globe size={15} style={{ color: '#059669' }} />
                <span style={{ fontWeight: 800, fontSize: '0.85rem', color: '#0f172a' }}>
                  Cryptographic CSRF Shield
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.72rem', color: '#64748b', lineHeight: 1.35 }}>
                24h Signed Token & SameSite Lax Cookie
              </p>
            </div>
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 800,
                color: '#059669',
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                padding: '0.15rem 0.5rem',
                borderRadius: 4,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                flexShrink: 0,
              }}
            >
              <CheckCircle2 size={11} /> ENFORCING
            </span>
          </div>

          <div
            style={{
              padding: '1rem',
              borderRadius: 10,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.2rem' }}>
                <Clock size={15} style={{ color: '#0284c7' }} />
                <span style={{ fontWeight: 800, fontSize: '0.85rem', color: '#0f172a' }}>
                  Anti-Replay & Idempotency Lock
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.72rem', color: '#64748b', lineHeight: 1.35 }}>
                Atomic Distributed Lock & Sliding TTL Cache
              </p>
            </div>
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 800,
                color: '#059669',
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                padding: '0.15rem 0.5rem',
                borderRadius: 4,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                flexShrink: 0,
              }}
            >
              <CheckCircle2 size={11} /> ENFORCING
            </span>
          </div>

          <div
            style={{
              padding: '1rem',
              borderRadius: 10,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.2rem' }}>
                <Server size={15} style={{ color: '#7c3aed' }} />
                <span style={{ fontWeight: 800, fontSize: '0.85rem', color: '#0f172a' }}>
                  Origin & Host Isolation
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.72rem', color: '#64748b', lineHeight: 1.35 }}>
                Sec-Fetch-Site & Strict Host Allowlist
              </p>
            </div>
            <span
              style={{
                fontSize: '0.68rem',
                fontWeight: 800,
                color: '#059669',
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                padding: '0.15rem 0.5rem',
                borderRadius: 4,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                flexShrink: 0,
              }}
            >
              <CheckCircle2 size={11} /> ENFORCING
            </span>
          </div>
        </div>
      </div>

      {/* Main Split Layout: Live Telemetry Stream (Left) + Contained IPs (Right) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.8fr) minmax(0, 1.2fr)',
          gap: '1.5rem',
          marginTop: '1.75rem',
          alignItems: 'flex-start',
        }}
      >
        {/* Left Column: Live Threat Telemetry Stream */}
        <div
          className={styles.panelCard}
          style={{
            background: '#ffffff',
            borderRadius: 14,
            border: '1px solid #e2e8f0',
            overflow: 'hidden',
          }}
        >
          {/* Panel Header */}
          <div
            style={{
              padding: '1.25rem 1.5rem',
              borderBottom: '1px solid #e8eefa',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
                  Live Threat Telemetry Stream
                </h2>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 750,
                    background: '#f1f5f9',
                    color: '#475569',
                    padding: '0.15rem 0.5rem',
                    borderRadius: 6,
                  }}
                >
                  {events.length} events logged
                </span>
              </div>
              <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0.2rem 0 0' }}>
                Last synced: {lastRefreshed.toLocaleTimeString()}
              </p>
            </div>
          </div>

          {/* Filter Bar */}
          <div
            style={{
              padding: '0.85rem 1.25rem',
              background: '#f8fafc',
              borderBottom: '1px solid #e8eefa',
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#94a3b8' }} />
              <input
                type="text"
                placeholder="Filter by IP, endpoint, or keyword..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.45rem 0.65rem 0.45rem 2rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.78rem',
                  outline: 'none',
                }}
              />
            </div>

            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              style={{
                padding: '0.45rem 0.65rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                fontSize: '0.78rem',
                fontWeight: 650,
                color: '#0f172a',
                outline: 'none',
                background: '#ffffff',
                cursor: 'pointer',
              }}
            >
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical Only</option>
              <option value="HIGH">High Only</option>
              <option value="MEDIUM">Medium Only</option>
              <option value="LOW">Low Only</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              style={{
                padding: '0.45rem 0.65rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                fontSize: '0.78rem',
                fontWeight: 650,
                color: '#0f172a',
                outline: 'none',
                background: '#ffffff',
                cursor: 'pointer',
              }}
            >
              <option value="ALL">All Event Types</option>
              <option value="HMAC_MISMATCH">HMAC Signature Mismatch</option>
              <option value="REPLAY_ATTACK">Replay Attack Detection</option>
              <option value="CSRF_VIOLATION">CSRF Token Failure</option>
              <option value="UNTRUSTED_ORIGIN">Untrusted Origin</option>
              <option value="RATE_LIMIT_EXCEEDED">Rate Limit Exceeded</option>
              <option value="INVALID_CONTENT_TYPE">Disallowed Content-Type</option>
            </select>
          </div>

          {/* Events List Stream */}
          <div style={{ maxHeight: 620, overflowY: 'auto', padding: '0.75rem' }}>
            {loading ? (
              <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Loading live security telemetry...</span>
                </div>
              </div>
            ) : events.length === 0 ? (
              <div style={{ padding: '3.5rem 1rem', textAlign: 'center', color: '#64748b' }}>
                <ShieldCheck size={36} style={{ color: '#059669', margin: '0 auto 0.5rem' }} />
                <span style={{ fontWeight: 750, color: '#0f172a', display: 'block', fontSize: '0.92rem' }}>
                  Zero Security Threats Detected
                </span>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
                  No incident logs match your filter criteria. All transaction boundaries are secure.
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {events.map((ev) => {
                  const isCritical = ev.severity === 'CRITICAL';
                  const isHigh = ev.severity === 'HIGH';

                  return (
                    <div
                      key={ev.id}
                      style={{
                        padding: '0.85rem 1rem',
                        borderRadius: 10,
                        background: '#ffffff',
                        border: `1px solid ${isCritical ? '#fecaca' : isHigh ? '#fed7aa' : '#e2e8f0'}`,
                        boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                        transition: 'border 0.15s ease',
                      }}
                    >
                      {/* Top Header Row */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span
                            style={{
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              padding: '0.15rem 0.5rem',
                              borderRadius: 4,
                              background: isCritical ? '#fef2f2' : isHigh ? '#fff7ed' : '#eff6ff',
                              color: isCritical ? '#dc2626' : isHigh ? '#c2410c' : '#1d4ed8',
                              border: `1px solid ${isCritical ? '#fca5a5' : isHigh ? '#fdba74' : '#bfdbfe'}`,
                            }}
                          >
                            {ev.severity}
                          </span>

                          <span style={{ fontWeight: 800, fontSize: '0.85rem', color: '#0f172a' }}>
                            {ev.method} {ev.path}
                          </span>

                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              padding: '0.15rem 0.45rem',
                              borderRadius: 4,
                              background: '#f1f5f9',
                              color: '#475569',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                            }}
                          >
                            {ev.clientType === 'mobile' ? <Smartphone size={11} /> : <Globe size={11} />}
                            {ev.clientType === 'mobile' ? 'Mobile' : 'Web'}
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span
                            style={{
                              fontFamily: 'monospace',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              background: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              color: '#334155',
                              padding: '0.1rem 0.4rem',
                              borderRadius: 4,
                            }}
                          >
                            {ev.ipAddress}
                          </span>
                          <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                            {formatRelativeTime(ev.createdAt)}
                          </span>
                        </div>
                      </div>

                      {/* Detail Message */}
                      <p style={{ margin: '0.2rem 0 0.65rem', fontSize: '0.78rem', color: '#475569', lineHeight: 1.4 }}>
                        {ev.detail}
                      </p>

                      {/* Action Triggers */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <button
                          type="button"
                          onClick={() => setInspectedEvent(ev)}
                          style={{
                            padding: '0.3rem 0.65rem',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#0f172a',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                          }}
                        >
                          <Eye size={12} />
                          <span>Inspect Payload</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setBlockFormIp(ev.ipAddress);
                            setBlockFormReason(`Threat Incident: ${ev.eventType} on ${ev.path}`);
                            setShowBlockModal(true);
                          }}
                          style={{
                            padding: '0.3rem 0.65rem',
                            borderRadius: 6,
                            border: '1px solid #fecaca',
                            background: '#fef2f2',
                            color: '#dc2626',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                          }}
                        >
                          <Ban size={12} />
                          <span>Block IP ({ev.ipAddress})</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Contained / Blocked IPs */}
        <div
          className={styles.panelCard}
          style={{
            background: '#ffffff',
            borderRadius: 14,
            border: '1px solid #e2e8f0',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '1.25rem 1.5rem',
              borderBottom: '1px solid #e8eefa',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
                  Contained IP Blacklist
                </h2>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 750,
                    background: '#fef2f2',
                    color: '#dc2626',
                    border: '1px solid #fecaca',
                    padding: '0.15rem 0.5rem',
                    borderRadius: 6,
                  }}
                >
                  {blockedIps.length} active
                </span>
              </div>
              <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0.2rem 0 0' }}>
                Blocked at the gateway boundary before hitting backend routes.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setBlockFormIp('');
                setBlockFormReason('');
                setShowBlockModal(true);
              }}
              style={{
                padding: '0.4rem 0.75rem',
                borderRadius: 6,
                border: 'none',
                background: '#dc2626',
                color: '#ffffff',
                fontSize: '0.75rem',
                fontWeight: 750,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
              }}
            >
              <Ban size={13} />
              <span>+ Add IP</span>
            </button>
          </div>

          {/* Blocked IP Feed */}
          <div style={{ maxHeight: 680, overflowY: 'auto' }}>
            {blockedIps.length === 0 ? (
              <div style={{ padding: '3.5rem 1.5rem', textAlign: 'center', color: '#64748b' }}>
                <CheckCircle2 size={32} style={{ color: '#059669', margin: '0 auto 0.5rem' }} />
                <span style={{ fontWeight: 750, color: '#0f172a', display: 'block', fontSize: '0.9rem' }}>
                  No Blocked IPs
                </span>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
                  All external IP traffic is currently admitted under standard security rules.
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {blockedIps.map((entry) => (
                  <div
                    key={entry.ipAddress}
                    style={{
                      padding: '1rem 1.25rem',
                      borderBottom: '1px solid #f1f5f9',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span
                          style={{
                            fontFamily: 'monospace',
                            fontSize: '0.82rem',
                            fontWeight: 800,
                            color: '#b91c1c',
                            background: '#fef2f2',
                            padding: '0.15rem 0.45rem',
                            borderRadius: 4,
                          }}
                        >
                          {entry.ipAddress}
                        </span>
                        <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                          {formatRelativeTime(entry.blockedAt)}
                        </span>
                      </div>

                      <p
                        style={{
                          margin: '0.35rem 0 0',
                          fontSize: '0.76rem',
                          color: '#475569',
                          lineHeight: 1.3,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={entry.reason}
                      >
                        {entry.reason}
                      </p>

                      <span style={{ display: 'block', fontSize: '0.68rem', color: '#94a3b8', marginTop: '0.15rem' }}>
                        By: {entry.blockedBy}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleUnblockIp(entry.ipAddress)}
                      style={{
                        padding: '0.35rem 0.75rem',
                        borderRadius: 6,
                        border: '1px solid #a7f3d0',
                        background: '#ecfdf5',
                        color: '#059669',
                        fontSize: '0.75rem',
                        fontWeight: 750,
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          INSPECTION MODAL: TECHNICAL AUDIT PAYLOAD
          ───────────────────────────────────────────────────────────── */}
      {inspectedEvent && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectedEvent(null);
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
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 850, margin: 0, color: '#0f172a' }}>
                    Threat Incident Inspection
                  </h3>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      background: '#fef2f2',
                      color: '#dc2626',
                      padding: '0.15rem 0.45rem',
                      borderRadius: 4,
                    }}
                  >
                    {inspectedEvent.severity}
                  </span>
                </div>
                <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0.2rem 0 0' }}>
                  Event ID: {inspectedEvent.id}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setInspectedEvent(null)}
                style={{
                  background: '#f1f5f9',
                  border: 'none',
                  borderRadius: '50%',
                  width: 32,
                  height: 32,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#64748b',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '1rem',
                  background: '#f8fafc',
                  padding: '1rem',
                  borderRadius: 10,
                  border: '1px solid #e2e8f0',
                }}
              >
                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 750, color: '#64748b', textTransform: 'uppercase' }}>
                    Target Endpoint
                  </span>
                  <p style={{ margin: '0.2rem 0 0', fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>
                    {inspectedEvent.method} {inspectedEvent.path}
                  </p>
                </div>

                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 750, color: '#64748b', textTransform: 'uppercase' }}>
                    Offender IP
                  </span>
                  <p style={{ margin: '0.2rem 0 0', fontWeight: 800, fontSize: '0.85rem', color: '#dc2626', fontFamily: 'monospace' }}>
                    {inspectedEvent.ipAddress}
                  </p>
                </div>

                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 750, color: '#64748b', textTransform: 'uppercase' }}>
                    Event Classification
                  </span>
                  <p style={{ margin: '0.2rem 0 0', fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    {inspectedEvent.eventType}
                  </p>
                </div>

                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 750, color: '#64748b', textTransform: 'uppercase' }}>
                    Client Boundary
                  </span>
                  <p style={{ margin: '0.2rem 0 0', fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    {inspectedEvent.clientType === 'mobile' ? 'Mobile Native App' : 'Web Browser Session'}
                  </p>
                </div>
              </div>

              <div>
                <span style={{ fontSize: '0.75rem', fontWeight: 750, color: '#475569', display: 'block', marginBottom: '0.35rem' }}>
                  Failure Detail
                </span>
                <div
                  style={{
                    background: '#f1f5f9',
                    padding: '0.75rem 1rem',
                    borderRadius: 8,
                    fontSize: '0.82rem',
                    color: '#0f172a',
                    fontWeight: 650,
                  }}
                >
                  {inspectedEvent.detail}
                </div>
              </div>

              {inspectedEvent.metadata && (
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 750, color: '#475569', display: 'block', marginBottom: '0.35rem' }}>
                    Captured Payload & Transaction Metadata
                  </span>
                  <pre
                    style={{
                      background: '#0f172a',
                      color: '#f8fafc',
                      padding: '0.85rem',
                      borderRadius: 8,
                      fontSize: '0.72rem',
                      maxHeight: 220,
                      overflowY: 'auto',
                      margin: 0,
                    }}
                  >
                    {JSON.stringify(inspectedEvent.metadata, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '1rem 1.5rem',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: '#f8fafc',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setBlockFormIp(inspectedEvent.ipAddress);
                  setBlockFormReason(`Threat Incident: ${inspectedEvent.eventType} on ${inspectedEvent.path}`);
                  setShowBlockModal(true);
                  setInspectedEvent(null);
                }}
                style={{
                  padding: '0.55rem 1rem',
                  borderRadius: 8,
                  border: 'none',
                  background: '#dc2626',
                  color: '#ffffff',
                  fontSize: '0.8rem',
                  fontWeight: 750,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <Ban size={14} />
                <span>Quarantine Offender IP</span>
              </button>

              <button
                type="button"
                onClick={() => setInspectedEvent(null)}
                style={{
                  padding: '0.55rem 1.15rem',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#334155',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Close Inspection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          MODAL: BLOCK MALICIOUS IP
          ───────────────────────────────────────────────────────────── */}
      {showBlockModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !actionLoading) setShowBlockModal(false);
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 500,
              width: '100%',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 850, margin: 0, color: '#b91c1c' }}>
                  Quarantine IP Address
                </h3>
                <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0.2rem 0 0' }}>
                  Instantly drop incoming connections from this offender at the gateway.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowBlockModal(false)}
                disabled={actionLoading}
                style={{
                  background: '#f1f5f9',
                  border: 'none',
                  borderRadius: '50%',
                  width: 32,
                  height: 32,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#64748b',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleBlockIp}>
              <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 750, color: '#0f172a', marginBottom: '0.4rem' }}>
                    Offender IP Address
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 198.51.100.24"
                    value={blockFormIp}
                    onChange={(e) => setBlockFormIp(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.65rem 0.85rem',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      fontSize: '0.85rem',
                      fontFamily: 'monospace',
                      outline: 'none',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 750, color: '#0f172a', marginBottom: '0.4rem' }}>
                    Reason / Threat Classification
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Repeated HMAC forgery attempts on /api/cards"
                    value={blockFormReason}
                    onChange={(e) => setBlockFormReason(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.65rem 0.85rem',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      fontSize: '0.85rem',
                      outline: 'none',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 750, color: '#0f172a', marginBottom: '0.4rem' }}>
                    Block Duration
                  </label>
                  <select
                    value={blockFormDuration}
                    onChange={(e) => setBlockFormDuration(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.65rem 0.85rem',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      fontSize: '0.85rem',
                      fontWeight: 650,
                      outline: 'none',
                      background: '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="1">1 Hour (Temporary Containment)</option>
                    <option value="24">24 Hours (Standard Quarantine)</option>
                    <option value="72">72 Hours (Aggressive Attacker)</option>
                    <option value="720">30 Days (Extended Block)</option>
                    <option value="0">Permanent (Indefinite Blacklist)</option>
                  </select>
                </div>
              </div>

              {/* Footer */}
              <div
                style={{
                  padding: '1rem 1.5rem',
                  borderTop: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '0.65rem',
                  background: '#f8fafc',
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowBlockModal(false)}
                  disabled={actionLoading}
                  style={{
                    padding: '0.55rem 1rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={actionLoading}
                  style={{
                    padding: '0.55rem 1.25rem',
                    borderRadius: 6,
                    border: 'none',
                    background: '#dc2626',
                    color: '#ffffff',
                    fontSize: '0.82rem',
                    fontWeight: 750,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  {actionLoading ? <Loader2 size={14} className="animate-spin" /> : <Ban size={14} />}
                  <span>{actionLoading ? 'Containing...' : 'Enforce Firewall Block'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
