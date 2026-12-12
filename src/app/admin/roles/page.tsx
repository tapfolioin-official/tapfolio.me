'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Lock,
  ShieldCheck,
  UserCheck,
  Check,
  X,
  Users,
  Save,
  CheckCircle2,
  AlertCircle,
  Plus,
  Search,
  Trash2,
  Edit2,
  Shield,
  Sparkles,
  Layers,
  FileText,
  DollarSign,
  Headphones,
  Megaphone,
  BarChart3,
  Globe,
  Radio,
  Cpu,
  Loader2,
  ArrowRight,
  UserPlus,
} from 'lucide-react';
import styles from '../dashboard/dashboard.module.css';

interface AdminWorker {
  id: number;
  email: string;
  name: string;
  username: string | null;
  avatar: string | null;
  role: string;
  isSuperAdmin: boolean;
  isPrimary: boolean;
  isProtected: boolean;
  permissions: Record<string, boolean>;
  createdAt: string;
  updatedAt: string;
}

interface CandidateUser {
  id: number;
  name: string;
  email: string;
  username: string | null;
  avatar: string | null;
  title: string | null;
}

interface AdminModule {
  id: string;
  label: string;
  desc: string;
}

interface RolePreset {
  key: string;
  role: string;
  title: string;
  description: string;
  isAllFeatures: boolean;
  permissions: Record<string, boolean>;
}

const MODULE_ICONS: Record<string, React.ComponentType<{ size?: number; className?: string; style?: React.CSSProperties }>> = {
  overview: BarChart3,
  platform: Users,
  content: FileText,
  crm: Layers,
  seo: Globe,
  analytics: BarChart3,
  revenue: DollarSign,
  support: Headphones,
  communication: Megaphone,
  security: ShieldCheck,
  system: Cpu,
};

export default function AdminRolesPage() {
  const [admins, setAdmins] = useState<AdminWorker[]>([]);
  const [availableUsers, setAvailableUsers] = useState<CandidateUser[]>([]);
  const [modules, setModules] = useState<AdminModule[]>([]);
  const [presets, setPresets] = useState<RolePreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchFilter, setSearchFilter] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [saving, setSaving] = useState(false);

  // Form State
  const [selectedUserEmail, setSelectedUserEmail] = useState('');
  const [userSearchText, setUserSearchText] = useState('');
  const [accessMode, setAccessMode] = useState<'ALL_FEATURES' | 'SELECTIVE'>('ALL_FEATURES');
  const [assignedRole, setAssignedRole] = useState('ADMIN');
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});

  // Revoke confirmation modal state
  const [revokeTarget, setRevokeTarget] = useState<AdminWorker | null>(null);
  const [revoking, setRevoking] = useState(false);

  const showFeedback = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 4500);
  };

  const loadData = async (query = '') => {
    try {
      setLoading(true);
      const url = query ? `/api/admin/roles?q=${encodeURIComponent(query)}` : '/api/admin/roles';
      const res = await fetch(url);
      const data = await res.json();

      if (res.ok && data.success) {
        setAdmins(data.admins || []);
        setAvailableUsers(data.availableUsers || []);
        if (data.modules) setModules(data.modules);
        if (data.presets) setPresets(data.presets);
      } else {
        showFeedback(data.error || 'Failed to load admin roles.', 'error');
      }
    } catch (err: any) {
      console.error('Error fetching admin roles:', err);
      showFeedback('Network error while fetching admin roles.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filtered admins table
  const filteredAdmins = useMemo(() => {
    if (!searchFilter.trim()) return admins;
    const q = searchFilter.toLowerCase();
    return admins.filter(
      (a) =>
        a.email.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        (a.username && a.username.toLowerCase().includes(q)) ||
        a.role.toLowerCase().includes(q)
    );
  }, [admins, searchFilter]);

  // Filtered candidate users for the picker
  const filteredCandidateUsers = useMemo(() => {
    if (!userSearchText.trim()) return availableUsers;
    const q = userSearchText.toLowerCase();
    return availableUsers.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        (u.username && u.username.toLowerCase().includes(q))
    );
  }, [availableUsers, userSearchText]);

  // Open modal to grant new admin access
  const handleOpenGrantModal = () => {
    setModalMode('create');
    setSelectedUserEmail('');
    setUserSearchText('');
    setAccessMode('ALL_FEATURES');
    setAssignedRole('SUPER_ADMIN');

    // Initialize all modules to true for default Super Admin
    const allTrue: Record<string, boolean> = {};
    modules.forEach((m) => {
      allTrue[m.id] = true;
    });
    setPermissions(allTrue);
    setModalOpen(true);
  };

  // Open modal to edit existing admin worker
  const handleOpenEditModal = (admin: AdminWorker) => {
    if (admin.isProtected) {
      showFeedback('Foundational Super Admin accounts are permanent and cannot be modified.', 'error');
      return;
    }

    setModalMode('edit');
    setSelectedUserEmail(admin.email);
    setUserSearchText(admin.email);
    setAssignedRole(admin.role);

    if (admin.isSuperAdmin || admin.role === 'SUPER_ADMIN' || admin.permissions?.all === true) {
      setAccessMode('ALL_FEATURES');
      const allTrue: Record<string, boolean> = {};
      modules.forEach((m) => {
        allTrue[m.id] = true;
      });
      setPermissions(allTrue);
    } else {
      setAccessMode('SELECTIVE');
      const currentPerms: Record<string, boolean> = {};
      modules.forEach((m) => {
        currentPerms[m.id] = Boolean(admin.permissions[m.id]);
      });
      setPermissions(currentPerms);
    }

    setModalOpen(true);
  };

  // Preset role selection
  const handleSelectPreset = (preset: RolePreset) => {
    if (preset.isAllFeatures) {
      setAccessMode('ALL_FEATURES');
      setAssignedRole('SUPER_ADMIN');
      const allTrue: Record<string, boolean> = {};
      modules.forEach((m) => {
        allTrue[m.id] = true;
      });
      setPermissions(allTrue);
    } else {
      setAccessMode('SELECTIVE');
      setAssignedRole(preset.role);
      const newPerms: Record<string, boolean> = {};
      modules.forEach((m) => {
        newPerms[m.id] = Boolean(preset.permissions[m.id]);
      });
      setPermissions(newPerms);
    }
  };

  // Toggle individual module permission checkbox
  const handleToggleModule = (moduleId: string) => {
    setPermissions((prev) => ({
      ...prev,
      [moduleId]: !prev[moduleId],
    }));
  };

  // Save admin grant / permissions
  const handleSaveAdminAccess = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedUserEmail.trim()) {
      showFeedback('Please specify or select an account email address.', 'error');
      return;
    }

    setSaving(true);

    try {
      const isAll = accessMode === 'ALL_FEATURES';
      const roleToSend = isAll ? 'SUPER_ADMIN' : assignedRole;

      const finalPermissions: Record<string, boolean> = isAll
        ? { all: true }
        : { ...permissions, overview: true };

      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: modalMode === 'create' ? 'GRANT_ADMIN' : 'UPDATE_PERMISSIONS',
          email: selectedUserEmail.trim(),
          role: roleToSend,
          permissions: finalPermissions,
        }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        showFeedback(data.message || 'Admin privileges updated successfully!', 'success');
        setModalOpen(false);
        loadData();
      } else {
        showFeedback(data.error || 'Failed to save admin privileges.', 'error');
      }
    } catch (err: any) {
      console.error('Error saving admin access:', err);
      showFeedback('Network error while saving admin access.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Revoke admin access
  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;

    setRevoking(true);
    try {
      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REVOKE_ADMIN',
          email: revokeTarget.email,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        showFeedback(data.message || 'Admin privileges revoked.', 'success');
        setRevokeTarget(null);
        loadData();
      } else {
        showFeedback(data.error || 'Failed to revoke admin privileges.', 'error');
      }
    } catch (err) {
      showFeedback('Network error while revoking admin privileges.', 'error');
    } finally {
      setRevoking(false);
    }
  };

  // Statistics
  const totalAdminsCount = admins.length;
  const superAdminsCount = admins.filter((a) => a.isSuperAdmin || a.role === 'SUPER_ADMIN').length;
  const selectiveWorkersCount = admins.filter((a) => !a.isSuperAdmin && a.role !== 'SUPER_ADMIN').length;
  const protectedFoundationalCount = admins.filter((a) => a.isProtected).length;

  return (
    <div className={styles.page}>
      {/* Feedback Toast */}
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
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            fontWeight: 650,
            fontSize: '0.88rem',
            animation: 'fadeIn 0.2s ease-in-out',
          }}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Page Header */}
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Admin Access & Worker Role Control</h1>
          <p className={styles.subtitle}>
            Grant admin access to accounts and team workers with selective functional features or full Super Admin platform clearance.
          </p>
        </div>
        <div className={styles.headerRight}>
          <button
            type="button"
            onClick={handleOpenGrantModal}
            className={styles.primaryBtn}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.65rem 1.25rem',
              fontSize: '0.88rem',
              fontWeight: 750,
              background: '#0052ff',
              color: '#ffffff',
              borderRadius: 10,
              boxShadow: '0 4px 12px rgba(0, 82, 255, 0.25)',
              cursor: 'pointer',
              border: 'none',
            }}
          >
            <UserPlus size={16} />
            <span>+ Grant Admin Access</span>
          </button>
        </div>
      </header>

      {/* KPI Overview Grid */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Total Admin Accounts</span>
          <span className={styles.kpiValue}>{loading ? '...' : totalAdminsCount}</span>
          <span className={styles.kpiSubtext}>Active accounts with console clearance</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Super Administrators</span>
          <span className={styles.kpiValue} style={{ color: '#7c3aed' }}>
            {loading ? '...' : superAdminsCount}
          </span>
          <span className={styles.kpiSubtext}>All functions & features unlocked</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Selective Worker Accounts</span>
          <span className={styles.kpiValue} style={{ color: '#0052ff' }}>
            {loading ? '...' : selectiveWorkersCount}
          </span>
          <span className={styles.kpiSubtext}>Granular feature-restricted access</span>
        </div>

        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Foundational Super Admins</span>
          <span className={styles.kpiValue} style={{ color: '#059669' }}>
            {loading ? '...' : protectedFoundationalCount}
          </span>
          <span className={styles.kpiSubtext}>System owner identities</span>
        </div>
      </div>

      {/* Active Admin Workers Section */}
      <div className={styles.panelCard} style={{ marginTop: '1.5rem', background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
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
          <div>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
              Provisioned Administrators & Workers ({filteredAdmins.length})
            </h2>
            <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0.2rem 0 0' }}>
              Manage team accounts, inspect privileges, and toggle selective functional modules.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <Search size={15} style={{ position: 'absolute', left: 12, color: '#94a3b8' }} />
              <input
                type="text"
                placeholder="Search by email, name or role..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                style={{
                  padding: '0.5rem 0.75rem 0.5rem 2.25rem',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                  outline: 'none',
                  minWidth: 260,
                }}
              />
            </div>
          </div>
        </div>

        {/* Workers Table */}
        <div style={{ overflowX: 'auto' }}>
          <table className={styles.table} style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>
                  Admin Worker
                </th>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>
                  Role Tier
                </th>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>
                  Access Scope & Granted Modules
                </th>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>
                  Clearance Level
                </th>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569', textAlign: 'right' }}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                      <Loader2 size={18} className="animate-spin" />
                      <span>Loading administrative directory...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredAdmins.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                    No administrator workers found matching your search.
                  </td>
                </tr>
              ) : (
                filteredAdmins.map((admin, idx) => {
                  const isSuper = admin.isSuperAdmin || admin.role === 'SUPER_ADMIN';
                  const activeModulesList = Object.entries(admin.permissions || {})
                    .filter(([k, v]) => v && k !== 'all')
                    .map(([k]) => k);

                  return (
                    <tr
                      key={`${admin.email}-${idx}`}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      {/* Worker Identity */}
                      <td style={{ padding: '1rem 1.25rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                          {admin.avatar ? (
                            <img
                              src={admin.avatar}
                              alt={admin.name}
                              style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover' }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 38,
                                height: 38,
                                borderRadius: '50%',
                                background: isSuper ? '#f3e8ff' : '#e0e7ff',
                                color: isSuper ? '#7c3aed' : '#3730a3',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 800,
                                fontSize: '0.9rem',
                              }}
                            >
                              {admin.name.charAt(0).toUpperCase()}
                            </div>
                          )}

                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <span style={{ fontWeight: 750, color: '#0f172a', fontSize: '0.9rem' }}>
                                {admin.name}
                              </span>
                              {admin.isProtected && (
                                <span
                                  style={{
                                    fontSize: '0.65rem',
                                    fontWeight: 800,
                                    background: '#ecfdf5',
                                    color: '#059669',
                                    padding: '0.15rem 0.45rem',
                                    borderRadius: 4,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 3,
                                  }}
                                >
                                  <Shield size={10} /> Owner
                                </span>
                              )}
                            </div>
                            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>{admin.email}</span>
                          </div>
                        </div>
                      </td>

                      {/* Role Badge */}
                      <td style={{ padding: '1rem 1.25rem' }}>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            fontWeight: 800,
                            padding: '0.3rem 0.75rem',
                            borderRadius: 6,
                            background: isSuper ? '#f5f3ff' : '#eff6ff',
                            color: isSuper ? '#6d28d9' : '#1d4ed8',
                            border: `1px solid ${isSuper ? '#ddd6fe' : '#bfdbfe'}`,
                            display: 'inline-block',
                          }}
                        >
                          {admin.role.replace('_', ' ')}
                        </span>
                      </td>

                      {/* Granted Modules */}
                      <td style={{ padding: '1rem 1.25rem' }}>
                        {isSuper ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                              fontSize: '0.78rem',
                              fontWeight: 750,
                              color: '#7c3aed',
                              background: '#fdf4ff',
                              padding: '0.25rem 0.65rem',
                              borderRadius: 6,
                              border: '1px solid #f0abfc',
                            }}
                          >
                            <Sparkles size={13} /> All Functions & Features (Super Admin)
                          </span>
                        ) : (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', maxWidth: 360 }}>
                            {activeModulesList.length === 0 ? (
                              <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Overview only</span>
                            ) : (
                              activeModulesList.map((mod) => (
                                <span
                                  key={mod}
                                  style={{
                                    fontSize: '0.7rem',
                                    fontWeight: 700,
                                    padding: '0.2rem 0.5rem',
                                    borderRadius: 4,
                                    background: '#f1f5f9',
                                    color: '#334155',
                                    border: '1px solid #e2e8f0',
                                    textTransform: 'capitalize',
                                  }}
                                >
                                  {mod}
                                </span>
                              ))
                            )}
                          </div>
                        )}
                      </td>

                      {/* Clearance Level */}
                      <td style={{ padding: '1rem 1.25rem' }}>
                        <span
                          style={{
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            color: isSuper ? '#059669' : '#0284c7',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                          }}
                        >
                          <CheckCircle2 size={14} />
                          {isSuper ? 'Full Unrestricted Clearance' : 'Selective Module Access'}
                        </span>
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '1rem 1.25rem', textAlign: 'right' }}>
                        {admin.isProtected ? (
                          <span
                            style={{
                              fontSize: '0.75rem',
                              color: '#94a3b8',
                              fontWeight: 650,
                              fontStyle: 'italic',
                            }}
                          >
                            Protected System Super Admin
                          </span>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.5rem' }}>
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(admin)}
                              style={{
                                padding: '0.4rem 0.75rem',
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
                              <Edit2 size={13} />
                              <span>Edit Privileges</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setRevokeTarget(admin)}
                              style={{
                                padding: '0.4rem 0.65rem',
                                borderRadius: 6,
                                border: '1px solid #fecaca',
                                background: '#fef2f2',
                                color: '#b91c1c',
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                              }}
                            >
                              <Trash2 size={13} />
                              <span>Revoke</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Permissions Matrix Reference Table */}
      <div className={styles.panelCard} style={{ marginTop: '2rem', background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid #e8eefa' }}>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
            Role Privilege Reference Matrix
          </h2>
          <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0.2rem 0 0' }}>
            System-level permission capabilities across role classifications.
          </p>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className={styles.table} style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '0.85rem 1.25rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>Role Tier</th>
                <th style={{ padding: '0.85rem 0.75rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>Platform</th>
                <th style={{ padding: '0.85rem 0.75rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>Content CMS</th>
                <th style={{ padding: '0.85rem 0.75rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>CRM & Leads</th>
                <th style={{ padding: '0.85rem 0.75rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>SEO & Meta</th>
                <th style={{ padding: '0.85rem 0.75rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>Analytics</th>
                <th style={{ padding: '0.85rem 0.75rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>Revenue</th>
                <th style={{ padding: '0.85rem 0.75rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>Support</th>
                <th style={{ padding: '0.85rem 0.75rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>Broadcast</th>
                <th style={{ padding: '0.85rem 0.75rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>Security</th>
                <th style={{ padding: '0.85rem 0.75rem', fontSize: '0.78rem', fontWeight: 750, color: '#475569' }}>System RBAC</th>
              </tr>
            </thead>
            <tbody>
              {presets.map((preset) => (
                <tr key={preset.key} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '0.85rem 1.25rem' }}>
                    <span style={{ fontWeight: 750, color: '#0f172a', fontSize: '0.85rem' }}>
                      {preset.title}
                    </span>
                    <p style={{ margin: '0.15rem 0 0', fontSize: '0.72rem', color: '#64748b' }}>
                      {preset.description}
                    </p>
                  </td>
                  {['platform', 'content', 'crm', 'seo', 'analytics', 'revenue', 'support', 'communication', 'security', 'system'].map((modKey) => {
                    const isGranted = preset.isAllFeatures || Boolean(preset.permissions[modKey]);
                    return (
                      <td key={modKey} style={{ padding: '0.85rem 0.75rem' }}>
                        {isGranted ? (
                          <span style={{ color: '#059669', display: 'inline-flex', alignItems: 'center' }}>
                            <Check size={16} strokeWidth={2.5} />
                          </span>
                        ) : (
                          <span style={{ color: '#cbd5e1', display: 'inline-flex', alignItems: 'center' }}>
                            <X size={15} />
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          MODAL: GRANT ADMIN ACCESS / EDIT PRIVILEGES
          ───────────────────────────────────────────────────────────── */}
      {modalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
            animation: 'fadeIn 0.15s ease',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setModalOpen(false);
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 760,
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
                <h3 style={{ fontSize: '1.2rem', fontWeight: 850, color: '#0f172a', margin: 0 }}>
                  {modalMode === 'create' ? 'Grant Admin Access to Account' : 'Edit Worker Admin Privileges'}
                </h3>
                <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0.2rem 0 0' }}>
                  Assign all functions and features like Super Admin, or configure selective modular access.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(false)}
                disabled={saving}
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

            {/* Modal Form */}
            <form onSubmit={handleSaveAdminAccess} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {/* Step 1: Select User Account */}
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 750, color: '#0f172a', marginBottom: '0.5rem' }}>
                  Worker Account / Email
                </label>

                {modalMode === 'create' ? (
                  <div>
                    <input
                      type="email"
                      placeholder="Enter worker email (or search registered accounts below)..."
                      value={selectedUserEmail}
                      onChange={(e) => {
                        setSelectedUserEmail(e.target.value);
                        setUserSearchText(e.target.value);
                      }}
                      required
                      style={{
                        width: '100%',
                        padding: '0.65rem 0.85rem',
                        borderRadius: 8,
                        border: '1px solid #cbd5e1',
                        fontSize: '0.88rem',
                        outline: 'none',
                      }}
                    />

                    {/* Quick registered users selection pills */}
                    {availableUsers.length > 0 && (
                      <div style={{ marginTop: '0.75rem' }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Pick from registered accounts:
                        </span>
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '0.4rem',
                            marginTop: '0.4rem',
                            maxHeight: 110,
                            overflowY: 'auto',
                            padding: '0.2rem',
                          }}
                        >
                          {filteredCandidateUsers.slice(0, 10).map((user) => (
                            <button
                              key={user.email}
                              type="button"
                              onClick={() => {
                                setSelectedUserEmail(user.email);
                                setUserSearchText(user.email);
                              }}
                              style={{
                                background: selectedUserEmail === user.email ? '#eff6ff' : '#f8fafc',
                                border: `1px solid ${selectedUserEmail === user.email ? '#3b82f6' : '#e2e8f0'}`,
                                color: selectedUserEmail === user.email ? '#1d4ed8' : '#334155',
                                padding: '0.3rem 0.65rem',
                                borderRadius: 6,
                                fontSize: '0.75rem',
                                fontWeight: 650,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                              }}
                            >
                              <span>{user.name}</span>
                              <span style={{ color: '#94a3b8', fontSize: '0.7rem' }}>({user.email})</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '0.75rem 1rem',
                      background: '#f8fafc',
                      borderRadius: 8,
                      border: '1px solid #e2e8f0',
                      fontWeight: 700,
                      color: '#0f172a',
                    }}
                  >
                    {selectedUserEmail}
                  </div>
                )}
              </div>

              {/* Step 2: Choose Clearance Level / Access Mode */}
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 750, color: '#0f172a', marginBottom: '0.65rem' }}>
                  Choose Access Clearance Mode
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  {/* Option 1: ALL FUNCTIONS & FEATURES (SUPER ADMIN) */}
                  <div
                    onClick={() => {
                      setAccessMode('ALL_FEATURES');
                      setAssignedRole('SUPER_ADMIN');
                      const allTrue: Record<string, boolean> = {};
                      modules.forEach((m) => {
                        allTrue[m.id] = true;
                      });
                      setPermissions(allTrue);
                    }}
                    style={{
                      border: `2px solid ${accessMode === 'ALL_FEATURES' ? '#7c3aed' : '#e2e8f0'}`,
                      background: accessMode === 'ALL_FEATURES' ? '#faf5ff' : '#ffffff',
                      borderRadius: 12,
                      padding: '1.15rem',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      position: 'relative',
                    }}
                  >
                    {accessMode === 'ALL_FEATURES' && (
                      <div
                        style={{
                          position: 'absolute',
                          top: 10,
                          right: 10,
                          background: '#7c3aed',
                          color: '#ffffff',
                          borderRadius: '50%',
                          width: 20,
                          height: 20,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Check size={12} strokeWidth={3} />
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
                      <Sparkles size={18} style={{ color: '#7c3aed' }} />
                      <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#581c87' }}>
                        All Functions & Features
                      </span>
                    </div>
                    <span
                      style={{
                        display: 'inline-block',
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        background: '#f3e8ff',
                        color: '#6b21a8',
                        padding: '0.15rem 0.5rem',
                        borderRadius: 4,
                        marginBottom: '0.45rem',
                      }}
                    >
                      SUPER ADMIN
                    </span>
                    <p style={{ margin: 0, fontSize: '0.75rem', color: '#64748b', lineHeight: 1.4 }}>
                      Full unrestricted platform clearance across database, user accounts, revenue, billing, and roles configuration.
                    </p>
                  </div>

                  {/* Option 2: SELECTIVE FUNCTIONS & FEATURES */}
                  <div
                    onClick={() => {
                      setAccessMode('SELECTIVE');
                      if (assignedRole === 'SUPER_ADMIN') {
                        setAssignedRole('ADMIN');
                      }
                    }}
                    style={{
                      border: `2px solid ${accessMode === 'SELECTIVE' ? '#0052ff' : '#e2e8f0'}`,
                      background: accessMode === 'SELECTIVE' ? '#eff6ff' : '#ffffff',
                      borderRadius: 12,
                      padding: '1.15rem',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      position: 'relative',
                    }}
                  >
                    {accessMode === 'SELECTIVE' && (
                      <div
                        style={{
                          position: 'absolute',
                          top: 10,
                          right: 10,
                          background: '#0052ff',
                          color: '#ffffff',
                          borderRadius: '50%',
                          width: 20,
                          height: 20,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Check size={12} strokeWidth={3} />
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
                      <Layers size={18} style={{ color: '#0052ff' }} />
                      <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#1e3a8a' }}>
                        Selective Functions & Features
                      </span>
                    </div>
                    <span
                      style={{
                        display: 'inline-block',
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        background: '#dbeafe',
                        color: '#1d4ed8',
                        padding: '0.15rem 0.5rem',
                        borderRadius: 4,
                        marginBottom: '0.45rem',
                      }}
                    >
                      WORKER DELEGATION
                    </span>
                    <p style={{ margin: 0, fontSize: '0.75rem', color: '#64748b', lineHeight: 1.4 }}>
                      Grant worker access to only specific functional modules (e.g. Content CMS, CRM Leads, Support Tickets, or SEO).
                    </p>
                  </div>
                </div>
              </div>

              {/* Step 3: Granular Module Configuration (When Selective is chosen) */}
              {accessMode === 'SELECTIVE' && (
                <div style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: 12, border: '1px solid #e2e8f0' }}>
                  {/* Role Presets */}
                  <div style={{ marginBottom: '1.25rem' }}>
                    <span style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Apply Quick Role Template:
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                      {presets
                        .filter((p) => !p.isAllFeatures)
                        .map((preset) => (
                          <button
                            key={preset.key}
                            type="button"
                            onClick={() => handleSelectPreset(preset)}
                            style={{
                              padding: '0.35rem 0.75rem',
                              borderRadius: 6,
                              border: '1px solid #cbd5e1',
                              background: assignedRole === preset.role ? '#0052ff' : '#ffffff',
                              color: assignedRole === preset.role ? '#ffffff' : '#0f172a',
                              fontSize: '0.75rem',
                              fontWeight: 750,
                              cursor: 'pointer',
                              boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                            }}
                          >
                            {preset.title}
                          </button>
                        ))}
                    </div>
                  </div>

                  {/* Modules Checkbox Grid */}
                  <div>
                    <span style={{ display: 'block', fontSize: '0.78rem', fontWeight: 800, color: '#334155', marginBottom: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Selective Module Permissions:
                    </span>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                      {modules
                        .filter((m) => m.id !== 'overview') // Overview is always enabled for all admins
                        .map((mod) => {
                          const IconComp = MODULE_ICONS[mod.id] || ShieldCheck;
                          const isChecked = Boolean(permissions[mod.id]);

                          return (
                            <label
                              key={mod.id}
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: '0.65rem',
                                padding: '0.75rem',
                                borderRadius: 8,
                                background: isChecked ? '#eff6ff' : '#ffffff',
                                border: `1px solid ${isChecked ? '#93c5fd' : '#e2e8f0'}`,
                                cursor: 'pointer',
                                transition: 'all 0.15s ease',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleModule(mod.id)}
                                style={{ marginTop: '0.2rem', cursor: 'pointer' }}
                              />
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                  <IconComp size={14} style={{ color: isChecked ? '#0052ff' : '#64748b' }} />
                                  <span style={{ fontSize: '0.82rem', fontWeight: 750, color: isChecked ? '#1e40af' : '#0f172a' }}>
                                    {mod.label}
                                  </span>
                                </div>
                                <p style={{ margin: '0.15rem 0 0', fontSize: '0.7rem', color: '#64748b', lineHeight: 1.3 }}>
                                  {mod.desc}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                    </div>
                  </div>
                </div>
              )}

              {/* Modal Footer */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: '0.75rem',
                  paddingTop: '0.5rem',
                  borderTop: '1px solid #e2e8f0',
                }}
              >
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  style={{
                    padding: '0.65rem 1.25rem',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  style={{
                    padding: '0.65rem 1.5rem',
                    borderRadius: 8,
                    border: 'none',
                    background: '#0052ff',
                    color: '#ffffff',
                    fontSize: '0.85rem',
                    fontWeight: 750,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    boxShadow: '0 4px 12px rgba(0, 82, 255, 0.25)',
                  }}
                >
                  {saving ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Check size={16} />
                      <span>{modalMode === 'create' ? 'Grant Admin Privileges' : 'Save Changes'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────
          CONFIRM REVOKE MODAL
          ───────────────────────────────────────────────────────────── */}
      {revokeTarget && (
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
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 14,
              maxWidth: 440,
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', color: '#b91c1c', marginBottom: '0.75rem' }}>
              <AlertCircle size={22} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>Revoke Admin Clearance</h3>
            </div>

            <p style={{ fontSize: '0.85rem', color: '#475569', lineHeight: 1.5, margin: '0 0 1.25rem' }}>
              Are you sure you want to revoke administrative access for <strong>{revokeTarget.name}</strong> (
              <span style={{ color: '#0f172a' }}>{revokeTarget.email}</span>)? They will immediately lose access to the admin console.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                disabled={revoking}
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
                type="button"
                onClick={handleConfirmRevoke}
                disabled={revoking}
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
                {revoking ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>{revoking ? 'Revoking...' : 'Revoke Access'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
