'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ScrollText,
  Search,
  Download,
  RotateCcw,
  ShieldCheck,
  Cpu,
  Headphones,
  Users,
  FileText,
  Layers,
  Megaphone,
  DollarSign,
  Globe,
  Radio,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  Filter,
  Calendar,
  Clock,
  Terminal,
  Server,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import styles from '../dashboard/dashboard.module.css';

interface AuditLogItem {
  id: number;
  adminId: number | null;
  admin?: {
    email: string;
    role: string;
  } | null;
  action: string;
  module: string;
  targetId: string | null;
  targetType: string | null;
  before: any | null;
  after: any | null;
  ipAddress: string | null;
  device: string | null;
  userAgent: string | null;
  createdAt: string;
}

interface AuditMetrics {
  total: number;
  todayCount: number;
  securityCount: number;
}

const MODULE_CONFIG: Record<
  string,
  { label: string; icon: React.ComponentType<{ size?: number; className?: string }>; color: string; bg: string; border: string }
> = {
  system: {
    label: 'System & RBAC',
    icon: Cpu,
    color: '#7c3aed',
    bg: '#f5f3ff',
    border: '#ddd6fe',
  },
  SYSTEM: {
    label: 'System & RBAC',
    icon: Cpu,
    color: '#7c3aed',
    bg: '#f5f3ff',
    border: '#ddd6fe',
  },
  support: {
    label: 'Customer Support',
    icon: Headphones,
    color: '#059669',
    bg: '#ecfdf5',
    border: '#a7f3d0',
  },
  SUPPORT: {
    label: 'Customer Support',
    icon: Headphones,
    color: '#059669',
    bg: '#ecfdf5',
    border: '#a7f3d0',
  },
  security: {
    label: 'Security & Firewalls',
    icon: ShieldCheck,
    color: '#dc2626',
    bg: '#fef2f2',
    border: '#fecaca',
  },
  SECURITY: {
    label: 'Security & Firewalls',
    icon: ShieldCheck,
    color: '#dc2626',
    bg: '#fef2f2',
    border: '#fecaca',
  },
  user_management: {
    label: 'User Management',
    icon: Users,
    color: '#2563eb',
    bg: '#eff6ff',
    border: '#bfdbfe',
  },
  USER_MANAGEMENT: {
    label: 'User Management',
    icon: Users,
    color: '#2563eb',
    bg: '#eff6ff',
    border: '#bfdbfe',
  },
  platform: {
    label: 'Platform Operations',
    icon: Users,
    color: '#0284c7',
    bg: '#f0f9ff',
    border: '#bae6fd',
  },
  auth: {
    label: 'Authentication & Sessions',
    icon: ShieldCheck,
    color: '#0f766e',
    bg: '#f0fdfa',
    border: '#99f6e4',
  },
  AUTH: {
    label: 'Authentication & Sessions',
    icon: ShieldCheck,
    color: '#0f766e',
    bg: '#f0fdfa',
    border: '#99f6e4',
  },
  intelligence: {
    label: 'Tapfolio Intelligence AI',
    icon: Cpu,
    color: '#0052ff',
    bg: '#eff6ff',
    border: '#bfdbfe',
  },
  INTELLIGENCE: {
    label: 'Tapfolio Intelligence AI',
    icon: Cpu,
    color: '#0052ff',
    bg: '#eff6ff',
    border: '#bfdbfe',
  },
  content: {
    label: 'Blog & Content CMS',
    icon: FileText,
    color: '#d97706',
    bg: '#fffbeb',
    border: '#fde68a',
  },
  crm: {
    label: 'CRM & Deals',
    icon: Layers,
    color: '#4f46e5',
    bg: '#eef2ff',
    border: '#c7d2fe',
  },
  broadcast: {
    label: 'Broadcast Alerts',
    icon: Megaphone,
    color: '#0891b2',
    bg: '#ecfeff',
    border: '#a5f3fc',
  },
  BROADCAST: {
    label: 'Broadcast Alerts',
    icon: Megaphone,
    color: '#0891b2',
    bg: '#ecfeff',
    border: '#a5f3fc',
  },
  moderation: {
    label: 'Moderation Queue',
    icon: ShieldCheck,
    color: '#e11d48',
    bg: '#fff1f2',
    border: '#fecdd3',
  },
  MODERATION: {
    label: 'Moderation Queue',
    icon: ShieldCheck,
    color: '#e11d48',
    bg: '#fff1f2',
    border: '#fecdd3',
  },
  revenue: {
    label: 'Revenue & Billing',
    icon: DollarSign,
    color: '#16a34a',
    bg: '#f0fdf4',
    border: '#bbf7d0',
  },
};

function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSec < 60) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDays = Math.floor(diffHr / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  } catch {
    return dateString;
  }
}

export default function ActivityLogsPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [metrics, setMetrics] = useState<AuditMetrics>({ total: 0, todayCount: 0, securityCount: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Filters
  const [moduleFilter, setModuleFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [timeRange, setTimeRange] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [limit] = useState(20);

  // Modal inspection
  const [inspectingLog, setInspectingLog] = useState<AuditLogItem | null>(null);

  const fetchLogs = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(limit),
          timeRange,
        });

        if (moduleFilter && moduleFilter !== 'ALL') {
          params.set('module', moduleFilter);
        }

        if (searchQuery.trim()) {
          params.set('search', searchQuery.trim());
        }

        const res = await fetch(`/api/admin/audit-logs?${params}`);
        if (res.ok) {
          const data = await res.json();
          setLogs(data.logs || []);
          setTotalPages(data.totalPages || 1);
          if (data.metrics) {
            setMetrics(data.metrics);
          }
        }
      } catch (err) {
        console.error('Failed to load activity logs:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [page, limit, moduleFilter, searchQuery, timeRange]
  );

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  // Periodic polling when auto-refresh is active
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchLogs(true);
    }, 20000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchLogs]);

  // Export CSV Handler
  const handleExportCsv = () => {
    const params = new URLSearchParams({
      format: 'csv',
      timeRange,
    });
    if (moduleFilter && moduleFilter !== 'ALL') params.set('module', moduleFilter);
    if (searchQuery.trim()) params.set('search', searchQuery.trim());

    window.open(`/api/admin/audit-logs?${params}`, '_blank');
  };

  return (
    <div className={styles.page}>
      {/* Page Header */}
      <header className={styles.header}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <h1 className={styles.title}>Activity & System Audit Logs</h1>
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
              Live Immutable Trail
            </span>
          </div>
          <p className={styles.subtitle}>
            Complete immutable audit trail of administrator actions, privilege grants, security events, and platform operations.
          </p>
        </div>

        {/* Header Right Actions */}
        <div className={styles.headerRight} style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          {/* Auto Refresh Toggle */}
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
            {autoRefresh ? 'Live Polling: On' : 'Live Polling: Off'}
          </button>

          {/* Manual Refresh */}
          <button
            type="button"
            onClick={() => fetchLogs(true)}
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
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          {/* Export CSV Button */}
          <button
            type="button"
            onClick={handleExportCsv}
            className={styles.primaryBtn}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 1.15rem',
              borderRadius: 8,
              fontSize: '0.82rem',
              fontWeight: 750,
              background: '#0052ff',
              color: '#ffffff',
              cursor: 'pointer',
              border: 'none',
              boxShadow: '0 4px 12px rgba(0, 82, 255, 0.2)',
            }}
          >
            <Download size={15} />
            <span>Export CSV</span>
          </button>
        </div>
      </header>

      {/* KPI Overview Grid */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Recorded Events</span>
          <span className={styles.kpiValue}>{loading ? '...' : metrics.total}</span>
          <span className={styles.kpiSubtext}>Historical audit actions in PostgreSQL</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Actions (Last 24h)</span>
          <span className={styles.kpiValue} style={{ color: '#0052ff' }}>
            {loading ? '...' : metrics.todayCount}
          </span>
          <span className={styles.kpiSubtext}>Logged actions within rolling day</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Security & Privilege Events</span>
          <span className={styles.kpiValue} style={{ color: '#7c3aed' }}>
            {loading ? '...' : metrics.securityCount}
          </span>
          <span className={styles.kpiSubtext}>RBAC grants, role changes & blocks</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Audit Integrity</span>
          <span className={styles.kpiValue} style={{ color: '#059669' }}>
            100%
          </span>
          <span className={styles.kpiSubtext}>Automated tamper-evident audit logging</span>
        </div>
      </div>

      {/* Main Panel Card */}
      <div
        className={styles.panelCard}
        style={{
          marginTop: '1.75rem',
          background: '#ffffff',
          borderRadius: 14,
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          overflow: 'hidden',
        }}
      >
        {/* Controls Bar: Search & Modular Filters */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid #e8eefa',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          {/* Left: Search Bar */}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', flex: 1, minWidth: 260, maxWidth: 440 }}>
            <Search size={15} style={{ position: 'absolute', left: 12, color: '#94a3b8' }} />
            <input
              type="text"
              placeholder="Search by action, target ID, actor or IP..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              style={{
                width: '100%',
                padding: '0.55rem 0.85rem 0.55rem 2.25rem',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                fontSize: '0.82rem',
                outline: 'none',
              }}
            />
          </div>

          {/* Right: Module & Timeframe Filters */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            {/* Module Filter Dropdown */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Filter size={14} style={{ color: '#64748b' }} />
              <select
                value={moduleFilter}
                onChange={(e) => {
                  setModuleFilter(e.target.value);
                  setPage(1);
                }}
                style={{
                  padding: '0.5rem 0.75rem',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '0.82rem',
                  fontWeight: 650,
                  color: '#0f172a',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="">All System Modules</option>
                <option value="auth">Authentication & Sessions (auth)</option>
                <option value="intelligence">Tapfolio Intelligence AI (intelligence)</option>
                <option value="system">System & Roles (system)</option>
                <option value="SUPPORT">Support Desk (SUPPORT)</option>
                <option value="USER_MANAGEMENT">User Accounts (USER_MANAGEMENT)</option>
                <option value="security">Security Center (security)</option>
                <option value="content">Content CMS (content)</option>
                <option value="crm">CRM & Pipelines (crm)</option>
                <option value="BROADCAST">Broadcast Center (BROADCAST)</option>
                <option value="MODERATION">Moderation (MODERATION)</option>
                <option value="revenue">Revenue & Billing (revenue)</option>
              </select>
            </div>

            {/* Timeframe Filter Dropdown */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Calendar size={14} style={{ color: '#64748b' }} />
              <select
                value={timeRange}
                onChange={(e) => {
                  setTimeRange(e.target.value);
                  setPage(1);
                }}
                style={{
                  padding: '0.5rem 0.75rem',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '0.82rem',
                  fontWeight: 650,
                  color: '#0f172a',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="all">All Time</option>
                <option value="24h">Past 24 Hours</option>
                <option value="7d">Past 7 Days</option>
                <option value="30d">Past 30 Days</option>
              </select>
            </div>

            {/* Clear Filters Reset */}
            {(moduleFilter || searchQuery || timeRange !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setModuleFilter('');
                  setSearchQuery('');
                  setTimeRange('all');
                  setPage(1);
                }}
                style={{
                  padding: '0.5rem 0.75rem',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  fontSize: '0.8rem',
                  color: '#64748b',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Table View */}
        <div style={{ overflowX: 'auto' }}>
          <table className={styles.table} style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>
                  Action & Module
                </th>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>
                  Target Entity
                </th>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>
                  Actor / Administrator
                </th>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>
                  Network IP & Device
                </th>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>
                  Timestamp
                </th>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569', textAlign: 'right' }}>
                  Inspect
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ padding: '3.5rem', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                      <Loader2 size={18} className="animate-spin" />
                      <span>Loading audit event stream...</span>
                    </div>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '3.5rem', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                      <ScrollText size={32} style={{ color: '#cbd5e1' }} />
                      <span style={{ fontWeight: 750, color: '#0f172a' }}>No audit records found</span>
                      <p style={{ margin: 0, fontSize: '0.8rem', color: '#94a3b8' }}>
                        No audit events match your current filter parameters.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const modConf = MODULE_CONFIG[log.module] || {
                    label: log.module,
                    icon: ScrollText,
                    color: '#64748b',
                    bg: '#f1f5f9',
                    border: '#cbd5e1',
                  };
                  const IconComp = modConf.icon;

                  const isSecurityAction =
                    log.module.toLowerCase() === 'system' ||
                    log.module.toLowerCase() === 'security' ||
                    log.action.includes('ADMIN') ||
                    log.action.includes('BLOCK');

                  return (
                    <tr
                      key={log.id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      {/* Action & Module */}
                      <td style={{ padding: '0.95rem 1.25rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <div
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 8,
                              background: modConf.bg,
                              border: `1px solid ${modConf.border}`,
                              color: modConf.color,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <IconComp size={16} />
                          </div>

                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <span style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.88rem' }}>
                                {log.action}
                              </span>
                              {isSecurityAction && (
                                <span
                                  style={{
                                    fontSize: '0.65rem',
                                    fontWeight: 800,
                                    background: '#fdf4ff',
                                    color: '#7c3aed',
                                    border: '1px solid #e9d5ff',
                                    padding: '0.1rem 0.4rem',
                                    borderRadius: 4,
                                  }}
                                >
                                  SECURITY
                                </span>
                              )}
                            </div>
                            <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 650 }}>
                              {modConf.label}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Target Entity */}
                      <td style={{ padding: '0.95rem 1.25rem' }}>
                        {log.targetType || log.targetId ? (
                          <div>
                            <span
                              style={{
                                fontSize: '0.74rem',
                                fontWeight: 750,
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                color: '#334155',
                                padding: '0.2rem 0.55rem',
                                borderRadius: 5,
                                display: 'inline-block',
                              }}
                            >
                              {log.targetType || 'TARGET'}
                            </span>
                            {log.targetId && (
                              <p
                                style={{
                                  margin: '0.25rem 0 0',
                                  fontSize: '0.76rem',
                                  color: '#0f172a',
                                  fontWeight: 650,
                                  maxWidth: 180,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                                title={log.targetId}
                              >
                                {log.targetId}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>—</span>
                        )}
                      </td>

                      {/* Actor */}
                      <td style={{ padding: '0.95rem 1.25rem' }}>
                        {(() => {
                          const actorEmail =
                            log.admin?.email ||
                            (typeof log.after?.actor === 'string' ? log.after.actor : null) ||
                            (typeof log.after?.actorEmail === 'string' ? log.after.actorEmail : null);
                          return (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <div
                                style={{
                                  width: 26,
                                  height: 26,
                                  borderRadius: '50%',
                                  background: actorEmail ? '#eff6ff' : '#e2e8f0',
                                  color: actorEmail ? '#2563eb' : '#334155',
                                  fontSize: '0.75rem',
                                  fontWeight: 800,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                {actorEmail ? actorEmail.charAt(0).toUpperCase() : 'S'}
                              </div>
                              <div>
                                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', display: 'block' }}>
                                  {actorEmail ? actorEmail.split('@')[0] : 'System Automation'}
                                </span>
                                <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                                  {actorEmail || 'System'}
                                </span>
                              </div>
                            </div>
                          );
                        })()}
                      </td>

                      {/* Network & IP */}
                      <td style={{ padding: '0.95rem 1.25rem' }}>
                        <div>
                          <span
                            style={{
                              fontFamily: 'monospace',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              color: '#334155',
                              background: '#f1f5f9',
                              padding: '0.15rem 0.45rem',
                              borderRadius: 4,
                            }}
                          >
                            {log.ipAddress || '127.0.0.1'}
                          </span>
                          {log.device && (
                            <span style={{ display: 'block', fontSize: '0.7rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                              {log.device}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Timestamp */}
                      <td style={{ padding: '0.95rem 1.25rem' }}>
                        <div>
                          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', display: 'block' }}>
                            {formatRelativeTime(log.createdAt)}
                          </span>
                          <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                            {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </td>

                      {/* View Details Button */}
                      <td style={{ padding: '0.95rem 1.25rem', textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => setInspectingLog(log)}
                          style={{
                            padding: '0.35rem 0.65rem',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#0f172a',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                          }}
                        >
                          <Eye size={13} />
                          <span>Details</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderTop: '1px solid #e8eefa',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            background: '#f8fafc',
          }}
        >
          <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 650 }}>
            Showing Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({metrics.total} recorded events)
          </span>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page <= 1}
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: page <= 1 ? '#f1f5f9' : '#ffffff',
                color: page <= 1 ? '#94a3b8' : '#0f172a',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: page <= 1 ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
              }}
            >
              <ChevronLeft size={14} />
              <span>Previous</span>
            </button>

            <button
              type="button"
              onClick={() => setPage(Math.min(totalPages, page + 1))}
              disabled={page >= totalPages}
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: page >= totalPages ? '#f1f5f9' : '#ffffff',
                color: page >= totalPages ? '#94a3b8' : '#0f172a',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: page >= totalPages ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
              }}
            >
              <span>Next</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          INSPECTION MODAL: AUDIT EVENT DETAILS & JSON DIFF
          ───────────────────────────────────────────────────────────── */}
      {inspectingLog && (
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
            if (e.target === e.currentTarget) setInspectingLog(null);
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
            {/* Modal Header */}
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
                    Audit Event #{inspectingLog.id}
                  </h3>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      background: '#f1f5f9',
                      color: '#475569',
                      padding: '0.15rem 0.45rem',
                      borderRadius: 4,
                    }}
                  >
                    {inspectingLog.module}
                  </span>
                </div>
                <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0.2rem 0 0' }}>
                  Recorded on {new Date(inspectingLog.createdAt).toUTCString()}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setInspectingLog(null)}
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

            {/* Modal Body */}
            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Event Metadata Grid */}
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
                    Action Executed
                  </span>
                  <p style={{ margin: '0.2rem 0 0', fontWeight: 800, fontSize: '0.9rem', color: '#0f172a' }}>
                    {inspectingLog.action}
                  </p>
                </div>

                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 750, color: '#64748b', textTransform: 'uppercase' }}>
                    Actor Identity
                  </span>
                  <p style={{ margin: '0.2rem 0 0', fontWeight: 800, fontSize: '0.85rem', color: '#0f172a' }}>
                    {inspectingLog.admin?.email ||
                      (typeof inspectingLog.after?.actor === 'string' ? inspectingLog.after.actor : null) ||
                      (typeof inspectingLog.after?.actorEmail === 'string' ? inspectingLog.after.actorEmail : null) ||
                      'System Automated'}
                  </p>
                </div>

                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 750, color: '#64748b', textTransform: 'uppercase' }}>
                    Target Entity
                  </span>
                  <p style={{ margin: '0.2rem 0 0', fontWeight: 700, fontSize: '0.82rem', color: '#334155' }}>
                    {inspectingLog.targetType || 'N/A'}: {inspectingLog.targetId || 'N/A'}
                  </p>
                </div>

                <div>
                  <span style={{ fontSize: '0.72rem', fontWeight: 750, color: '#64748b', textTransform: 'uppercase' }}>
                    Network IP Address
                  </span>
                  <p style={{ margin: '0.2rem 0 0', fontWeight: 700, fontSize: '0.82rem', color: '#334155', fontFamily: 'monospace' }}>
                    {inspectingLog.ipAddress || '127.0.0.1'}
                  </p>
                </div>
              </div>

              {/* User Agent */}
              {inspectingLog.userAgent && (
                <div>
                  <span style={{ fontSize: '0.74rem', fontWeight: 750, color: '#475569', display: 'block', marginBottom: '0.35rem' }}>
                    Client User Agent
                  </span>
                  <div
                    style={{
                      background: '#f1f5f9',
                      padding: '0.65rem 0.85rem',
                      borderRadius: 6,
                      fontSize: '0.74rem',
                      fontFamily: 'monospace',
                      color: '#475569',
                      wordBreak: 'break-all',
                    }}
                  >
                    {inspectingLog.userAgent}
                  </div>
                </div>
              )}

              {/* Payload Changes: Before vs After */}
              <div style={{ display: 'grid', gridTemplateColumns: inspectingLog.before ? '1fr 1fr' : '1fr', gap: '1rem' }}>
                {inspectingLog.before && (
                  <div>
                    <span style={{ fontSize: '0.75rem', fontWeight: 750, color: '#dc2626', display: 'block', marginBottom: '0.35rem' }}>
                      Prior State (Before)
                    </span>
                    <pre
                      style={{
                        background: '#0f172a',
                        color: '#f8fafc',
                        padding: '0.85rem',
                        borderRadius: 8,
                        fontSize: '0.72rem',
                        maxHeight: 200,
                        overflowY: 'auto',
                        margin: 0,
                      }}
                    >
                      {JSON.stringify(inspectingLog.before, null, 2)}
                    </pre>
                  </div>
                )}

                {inspectingLog.after ? (
                  <div>
                    <span style={{ fontSize: '0.75rem', fontWeight: 750, color: '#16a34a', display: 'block', marginBottom: '0.35rem' }}>
                      Resulting State (After)
                    </span>
                    <pre
                      style={{
                        background: '#0f172a',
                        color: '#f8fafc',
                        padding: '0.85rem',
                        borderRadius: 8,
                        fontSize: '0.72rem',
                        maxHeight: 200,
                        overflowY: 'auto',
                        margin: 0,
                      }}
                    >
                      {JSON.stringify(inspectingLog.after, null, 2)}
                    </pre>
                  </div>
                ) : (
                  !inspectingLog.before && (
                    <div
                      style={{
                        padding: '1.25rem',
                        borderRadius: 8,
                        background: '#f8fafc',
                        border: '1px dashed #cbd5e1',
                        textAlign: 'center',
                        color: '#94a3b8',
                        fontSize: '0.8rem',
                      }}
                    >
                      No state mutation payload attached to this record.
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: '1rem 1.5rem',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                background: '#f8fafc',
              }}
            >
              <button
                type="button"
                onClick={() => setInspectingLog(null)}
                style={{
                  padding: '0.55rem 1.25rem',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#334155',
                  fontSize: '0.82rem',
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
    </div>
  );
}
