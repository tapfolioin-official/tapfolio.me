'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
  LogIn,
  LogOut,
  Cpu,
  UserCheck,
  ArrowUpDown,
  Filter,
  X,
  Clock,
  Globe,
} from 'lucide-react';
import styles from '../dashboard/dashboard.module.css';

interface AdminDirectoryEntry {
  adminId: number | null;
  userId: number | null;
  email: string;
  name: string;
  role: string;
  totalLogins: number;
  totalLogouts: number;
  totalActions: number;
  lastLoginAt: string | null;
  lastLogoutAt: string | null;
  lastActivityAt: string | null;
}

interface ActivityEvent {
  id: string;
  adminId: number | null;
  userId: number | null;
  actorEmail: string;
  actorName: string;
  actorRole: string;
  category: 'AUTH_LOGIN' | 'AUTH_LOGOUT' | 'ADMIN_ACTION' | 'AI_ACTIVITY' | 'SECURITY';
  action: string;
  module: string;
  details: string;
  ipAddress: string | null;
  device: string | null;
  status: 'SUCCESS' | 'FAILED' | 'WARNING' | 'INFO';
  createdAt: string;
  rawMeta?: Record<string, any> | null;
}

const CATEGORY_STYLE: Record<
  ActivityEvent['category'],
  { label: string; color: string; bg: string; border: string }
> = {
  AUTH_LOGIN: { label: 'Login', color: '#059669', bg: '#ecfdf5', border: '#a7f3d0' },
  AUTH_LOGOUT: { label: 'Logout / Revoke', color: '#d97706', bg: '#fffbeb', border: '#fde68a' },
  ADMIN_ACTION: { label: 'Admin Action', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  AI_ACTIVITY: { label: 'AI & Tools', color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe' },
  SECURITY: { label: 'Security', color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
};

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function AdminActivityMonitorPage() {
  const [metrics, setMetrics] = useState({
    totalAdmins: 0,
    logins24h: 0,
    logouts24h: 0,
    totalEvents: 0,
  });
  const [directory, setDirectory] = useState<AdminDirectoryEntry[]>([]);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters & Sorting
  const [selectedEmail, setSelectedEmail] = useState('');
  const [category, setCategory] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectEvent, setInspectEvent] = useState<ActivityEvent | null>(null);

  const fetchActivity = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (selectedEmail) params.set('email', selectedEmail);
      if (category !== 'ALL') params.set('category', category);
      if (sortBy) params.set('sortBy', sortBy);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());

      const res = await fetch(`/api/admin/admin-activity?${params.toString()}`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        setMetrics(
          data.metrics || { totalAdmins: 0, logins24h: 0, logouts24h: 0, totalEvents: 0 }
        );
        setDirectory(data.adminDirectory || []);
        setEvents(data.events || []);
      }
    } catch (err) {
      console.error('Failed to load admin security activity:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedEmail, category, sortBy, searchQuery]);

  useEffect(() => {
    fetchActivity();
  }, [fetchActivity]);

  const handleExportCsv = () => {
    const params = new URLSearchParams();
    if (selectedEmail) params.set('email', selectedEmail);
    if (category !== 'ALL') params.set('category', category);
    if (sortBy) params.set('sortBy', sortBy);
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    params.set('format', 'csv');
    window.open(`/api/admin/admin-activity?${params.toString()}`, '_blank');
  };

  return (
    <div className={styles.page} style={{ paddingBottom: '5.5rem' }}>
      {/* Header */}
      <div className={styles.pageHeader}>
        <div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.25rem 0.75rem',
              background: '#edf3ff',
              color: '#0052ff',
              borderRadius: 20,
              fontSize: '0.78rem',
              fontWeight: 750,
              marginBottom: '0.55rem',
            }}
          >
            <ShieldCheck size={13} /> Security & Session Forensics
          </div>
          <h1 className={styles.pageTitle}>Admin Security Activity Monitor</h1>
          <p className={styles.pageSub}>
            Track who logged in, when sessions started or logged out, and every action by Admin ID & User ID.
          </p>
        </div>

        <div className={styles.headerRight}>
          <button
            type="button"
            onClick={() => {
              setRefreshing(true);
              fetchActivity();
            }}
            className={styles.secondaryBtn}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className={styles.primaryBtn}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Download size={14} /> Export CSV
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className={styles.kpiCard}>
          <div className={styles.kpiLabel}>Tracked Admins</div>
          <div className={styles.kpiValue}>{loading ? '—' : metrics.totalAdmins}</div>
          <div className={styles.kpiSubtext}>Active & primary accounts</div>
        </div>
        <div className={styles.kpiCard}>
          <div className={styles.kpiLabel} style={{ color: '#059669' }}>
            ● Logins (24h)
          </div>
          <div className={styles.kpiValue}>{loading ? '—' : metrics.logins24h}</div>
          <div className={styles.kpiSubtext}>Authenticated sign-ins</div>
        </div>
        <div className={styles.kpiCard}>
          <div className={styles.kpiLabel} style={{ color: '#d97706' }}>
            ● Logouts & Revokes (24h)
          </div>
          <div className={styles.kpiValue}>{loading ? '—' : metrics.logouts24h}</div>
          <div className={styles.kpiSubtext}>Session terminations</div>
        </div>
        <div className={styles.kpiCard}>
          <div className={styles.kpiLabel} style={{ color: '#0052ff' }}>
            Total Recorded Events
          </div>
          <div className={styles.kpiValue}>{loading ? '—' : metrics.totalEvents}</div>
          <div className={styles.kpiSubtext}>Filtered activity log</div>
        </div>
      </div>

      {/* Per-Admin Session Summary Table */}
      <div className={styles.tableCard} style={{ marginBottom: '1.5rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '0.9rem',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div>
            <h2 style={{ fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
              Administrator Session & Duty Summary
            </h2>
            <p style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Click any administrator row to filter the activity timeline below by that Admin / User ID.
            </p>
          </div>
          {selectedEmail && (
            <button
              type="button"
              onClick={() => setSelectedEmail('')}
              className={styles.secondaryBtn}
              style={{ fontSize: '0.76rem', padding: '0.35rem 0.75rem' }}
            >
              Show All Admins
            </button>
          )}
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th style={{ whiteSpace: 'nowrap' }}>ADMIN ID</th>
                <th style={{ whiteSpace: 'nowrap' }}>USER ID</th>
                <th>ADMINISTRATOR</th>
                <th style={{ whiteSpace: 'nowrap' }}>ROLE</th>
                <th style={{ whiteSpace: 'nowrap' }}>LOGINS</th>
                <th style={{ whiteSpace: 'nowrap' }}>LOGOUTS</th>
                <th style={{ whiteSpace: 'nowrap' }}>ACTIONS</th>
                <th style={{ whiteSpace: 'nowrap' }}>LAST LOGIN</th>
                <th style={{ whiteSpace: 'nowrap' }}>LAST LOGOUT</th>
              </tr>
            </thead>
            <tbody>
              {directory.map((adm) => {
                const isSelected = selectedEmail === adm.email;
                return (
                  <tr
                    key={adm.email}
                    onClick={() => setSelectedEmail(isSelected ? '' : adm.email)}
                    style={{
                      cursor: 'pointer',
                      background: isSelected ? '#eff6ff' : undefined,
                    }}
                  >
                    <td style={{ fontWeight: 700, color: '#0052ff', whiteSpace: 'nowrap' }}>
                      {adm.adminId !== null ? `#${adm.adminId}` : 'Primary'}
                    </td>
                    <td style={{ fontWeight: 600, color: '#475569', whiteSpace: 'nowrap' }}>
                      {adm.userId !== null ? `#${adm.userId}` : '—'}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.84rem' }}>
                        {adm.name}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{adm.email}</div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '0.2rem 0.55rem',
                          borderRadius: 6,
                          background: '#f1f5f9',
                          color: '#334155',
                        }}
                      >
                        {adm.role}
                      </span>
                    </td>
                    <td style={{ fontWeight: 700, color: '#059669' }}>{adm.totalLogins}</td>
                    <td style={{ fontWeight: 700, color: '#d97706' }}>{adm.totalLogouts}</td>
                    <td style={{ fontWeight: 700, color: '#2563eb' }}>{adm.totalActions}</td>
                    <td style={{ fontSize: '0.78rem', color: '#334155', whiteSpace: 'nowrap' }}>
                      {formatDateTime(adm.lastLoginAt)}
                    </td>
                    <td style={{ fontSize: '0.78rem', color: '#334155', whiteSpace: 'nowrap' }}>
                      {formatDateTime(adm.lastLogoutAt)}
                    </td>
                  </tr>
                );
              })}
              {!loading && directory.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '1.5rem', color: '#94a3b8' }}>
                    No administrator accounts found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Filter & Sort Controls */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#ffffff',
          padding: '0.85rem 1rem',
          borderRadius: 14,
          border: '1px solid #e2e8f0',
          marginBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center', flex: 1 }}>
          <div style={{ position: 'relative', minWidth: 220, flex: '1 1 240px' }}>
            <Search
              size={14}
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search action, email, IP, Admin ID..."
              style={{
                width: '100%',
                padding: '0.48rem 0.75rem 0.48rem 2rem',
                borderRadius: 10,
                border: '1px solid #e2e8f0',
                fontSize: '0.8rem',
                outline: 'none',
              }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <UserCheck size={14} style={{ color: '#64748b' }} />
            <select
              value={selectedEmail}
              onChange={(e) => setSelectedEmail(e.target.value)}
              style={{
                padding: '0.48rem 0.75rem',
                borderRadius: 10,
                border: '1px solid #e2e8f0',
                fontSize: '0.8rem',
                background: '#fff',
              }}
            >
              <option value="">All Admins</option>
              {directory.map((adm) => (
                <option key={adm.email} value={adm.email}>
                  {adm.adminId !== null ? `Admin #${adm.adminId}` : 'Primary'} ·{' '}
                  {adm.userId !== null ? `User #${adm.userId}` : ''} · {adm.email}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Filter size={14} style={{ color: '#64748b' }} />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              style={{
                padding: '0.48rem 0.75rem',
                borderRadius: 10,
                border: '1px solid #e2e8f0',
                fontSize: '0.8rem',
                background: '#fff',
              }}
            >
              <option value="ALL">All Activity</option>
              <option value="AUTH_LOGIN">Logins Only</option>
              <option value="AUTH_LOGOUT">Logouts & Revocations</option>
              <option value="ADMIN_ACTION">Admin Actions</option>
              <option value="AI_ACTIVITY">AI & Tool Calls</option>
              <option value="SECURITY">Security & Containment</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <ArrowUpDown size={14} style={{ color: '#64748b' }} />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{
                padding: '0.48rem 0.75rem',
                borderRadius: 10,
                border: '1px solid #e2e8f0',
                fontSize: '0.8rem',
                background: '#fff',
              }}
            >
              <option value="newest">Sort: Newest First</option>
              <option value="oldest">Sort: Oldest First</option>
              <option value="adminId_asc">Sort: Admin ID (Low → High)</option>
              <option value="adminId_desc">Sort: Admin ID (High → Low)</option>
              <option value="userId_asc">Sort: User ID (Low → High)</option>
              <option value="userId_desc">Sort: User ID (High → Low)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Unified Security Activity Timeline */}
      <div className={styles.tableCard}>
        <div style={{ overflowX: 'auto' }}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th style={{ whiteSpace: 'nowrap' }}>TIMESTAMP</th>
                <th style={{ whiteSpace: 'nowrap' }}>ADMIN / USER ID</th>
                <th>ADMIN USER</th>
                <th style={{ whiteSpace: 'nowrap' }}>CATEGORY</th>
                <th>ACTION & WHAT THEY DID</th>
                <th style={{ whiteSpace: 'nowrap' }}>IP / DEVICE</th>
                <th style={{ whiteSpace: 'nowrap' }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                    Loading admin security activity...
                  </td>
                </tr>
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                    No matching activity found.
                  </td>
                </tr>
              ) : (
                events.map((ev) => {
                  const badge = CATEGORY_STYLE[ev.category];
                  return (
                    <tr
                      key={ev.id}
                      onClick={() => setInspectEvent(ev)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', color: '#475569' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                          <Clock size={12} /> {formatDateTime(ev.createdAt)}
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem', fontWeight: 700 }}>
                        <span style={{ color: '#0052ff' }}>
                          {ev.adminId !== null ? `Admin #${ev.adminId}` : 'Primary'}
                        </span>
                        <span style={{ color: '#94a3b8', margin: '0 4px' }}>·</span>
                        <span style={{ color: '#475569' }}>
                          {ev.userId !== null ? `User #${ev.userId}` : '—'}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#0f172a' }}>
                          {ev.actorName}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{ev.actorEmail}</div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            padding: '0.2rem 0.55rem',
                            borderRadius: 6,
                            color: badge.color,
                            background: badge.bg,
                            border: `1px solid ${badge.border}`,
                          }}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td style={{ maxWidth: 360 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#0f172a' }}>
                          {ev.action}
                        </div>
                        <div
                          style={{
                            fontSize: '0.74rem',
                            color: '#64748b',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={ev.details}
                        >
                          {ev.details}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.75rem', color: '#475569' }}>
                        <div>{ev.ipAddress || '—'}</div>
                        <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>{ev.device || ''}</div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            padding: '0.18rem 0.5rem',
                            borderRadius: 6,
                            background:
                              ev.status === 'FAILED'
                                ? '#fef2f2'
                                : ev.status === 'WARNING'
                                  ? '#fffbeb'
                                  : ev.status === 'INFO'
                                    ? '#f0f9ff'
                                    : '#ecfdf5',
                            color:
                              ev.status === 'FAILED'
                                ? '#dc2626'
                                : ev.status === 'WARNING'
                                  ? '#d97706'
                                  : ev.status === 'INFO'
                                    ? '#0284c7'
                                    : '#059669',
                          }}
                        >
                          {ev.status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Event Inspector Modal */}
      {inspectEvent && (
        <div
          onClick={() => setInspectEvent(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 70,
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 560,
              width: '100%',
              padding: '1.25rem',
              boxShadow: '0 20px 45px rgba(15, 23, 42, 0.2)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
              <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>
                {inspectEvent.action}
              </div>
              <button
                type="button"
                onClick={() => setInspectEvent(null)}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ fontSize: '0.8rem', color: '#334155', display: 'grid', gap: '0.45rem' }}>
              <div>
                <strong>Admin:</strong> {inspectEvent.actorName} ({inspectEvent.actorEmail}) ·{' '}
                {inspectEvent.adminId !== null ? `Admin #${inspectEvent.adminId}` : 'Primary'} ·{' '}
                {inspectEvent.userId !== null ? `User #${inspectEvent.userId}` : '—'}
              </div>
              <div>
                <strong>Timestamp:</strong> {new Date(inspectEvent.createdAt).toLocaleString()}
              </div>
              <div>
                <strong>Details:</strong> {inspectEvent.details}
              </div>
              <div>
                <strong>IP / Device:</strong> {inspectEvent.ipAddress || '—'} ({inspectEvent.device || 'Unknown'})
              </div>
              {inspectEvent.rawMeta && (
                <pre
                  style={{
                    marginTop: '0.5rem',
                    padding: '0.75rem',
                    borderRadius: 10,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    fontSize: '0.72rem',
                    overflowX: 'auto',
                  }}
                >
                  {JSON.stringify(inspectEvent.rawMeta, null, 2)}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
