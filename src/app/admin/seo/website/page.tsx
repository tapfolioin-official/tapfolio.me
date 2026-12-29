'use client';

import React, { useEffect, useState, useRef } from 'react';
import {
  Save,
  Globe,
  Share2,
  CheckCircle2,
  AlertCircle,
  Upload,
  RotateCcw,
  Plus,
  Trash2,
  Image as ImageIcon,
} from 'lucide-react';
import styles from '../../dashboard/dashboard.module.css';

const DEFAULT_OG_IMAGE = 'https://www.tapfolio.me/og/home.png';

const DEFAULT_ROUTES = [
  { path: '/', label: 'Default / Homepage (/)' },
  { path: '/login', label: 'Login (/login)' },
  { path: '/register', label: 'Register (/register)' },
  { path: '/about', label: 'About (/about)' },
  { path: '/pricing', label: 'Pricing (/pricing)' },
  { path: '/features', label: 'Features (/features)' },
  { path: '/contact', label: 'Contact (/contact)' },
  { path: '/careers', label: 'Careers (/careers)' },
  { path: '/team', label: 'Team (/team)' },
  { path: '/founders', label: 'Founders (/founders)' },
  { path: '/privacy', label: 'Privacy (/privacy)' },
  { path: '/terms', label: 'Terms (/terms)' },
];

export default function WebsiteSeoPage() {
  const [routes, setRoutes] = useState(DEFAULT_ROUTES);
  const [selectedPath, setSelectedPath] = useState('/');
  const [customSlugInput, setCustomSlugInput] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [ogTitle, setOgTitle] = useState('');
  const [ogDescription, setOgDescription] = useState('');
  const [ogImage, setOgImage] = useState(DEFAULT_OG_IMAGE);
  const [robots, setRobots] = useState('index, follow');
  const [isIndexed, setIsIndexed] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadRouteList = async () => {
    try {
      const res = await fetch('/api/admin/seo/meta?list=true');
      const data = await res.json();
      if (data.success && data.allMeta) {
        const presetList: { path: string; label: string }[] = data.presets || DEFAULT_ROUTES;
        const presetSet = new Set(presetList.map((r) => r.path));
        const customPaths = Object.keys(data.allMeta)
          .filter((p) => !presetSet.has(p))
          .sort()
          .map((p) => ({ path: p, label: p }));
        setRoutes([...presetList, ...customPaths]);
      }
    } catch (e) {
      console.error('Failed to load SEO route list:', e);
    }
  };

  const loadMeta = async (path: string) => {
    setErrorMsg('');
    try {
      const res = await fetch(`/api/admin/seo/meta?path=${encodeURIComponent(path)}`);
      const data = await res.json();
      if (data.success && data.meta) {
        setTitle(data.meta.title || '');
        setDescription(data.meta.description || '');
        setCanonicalUrl(data.meta.canonicalUrl || `https://www.tapfolio.me${path}`);
        setOgTitle(data.meta.ogTitle || '');
        setOgDescription(data.meta.ogDescription || '');
        setOgImage(data.meta.ogImage || data.defaultOgImage || DEFAULT_OG_IMAGE);
        setRobots(data.meta.robots || 'index, follow');
        setIsIndexed(data.meta.isIndexed ?? true);
      }
    } catch (e) {
      console.error('Failed to load SEO meta:', e);
      setErrorMsg('Failed to load metadata for this slug.');
    }
  };

  useEffect(() => {
    loadRouteList();
  }, []);

  useEffect(() => {
    loadMeta(selectedPath);
  }, [selectedPath]);

  const handleAddCustomSlug = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = customSlugInput.trim();
    if (!raw) return;
    const normalized = raw.startsWith('/') ? raw : `/${raw}`;
    const clean = normalized.length > 1 ? normalized.replace(/\/+$/, '') : normalized;
    if (!routes.some((r) => r.path === clean)) {
      setRoutes((prev) => [...prev, { path: clean, label: clean }]);
    }
    setSelectedPath(clean);
    setCustomSlugInput('');
  };

  const handleImageFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');

    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setErrorMsg('Please select a PNG, JPG, or WEBP image.');
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      setErrorMsg('Image must be 3 MB or smaller. Recommended size: 1200×630 px.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setOgImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSaving(true);
    setSavedSuccess(false);
    setErrorMsg('');

    try {
      const res = await fetch('/api/admin/seo/meta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: selectedPath,
          title: title || `Tapfolio — ${selectedPath === '/' ? 'Smart NFC Cards' : selectedPath.replace(/^\//, '')}`,
          description,
          canonicalUrl,
          ogTitle,
          ogDescription,
          ogImage: ogImage || DEFAULT_OG_IMAGE,
          robots,
          isIndexed,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSavedSuccess(true);
        await loadRouteList();
        setTimeout(() => setSavedSuccess(false), 3500);
      } else {
        setErrorMsg(data.error || 'Failed to save changes.');
      }
    } catch (err) {
      console.error('Failed to save SEO meta:', err);
      setErrorMsg('Network error while saving metadata.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCustomSlug = async () => {
    if (selectedPath === '/') return;
    setErrorMsg('');
    try {
      const res = await fetch(`/api/admin/seo/meta?path=${encodeURIComponent(selectedPath)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        await loadRouteList();
        setSelectedPath('/');
      } else {
        setErrorMsg(data.error || 'Failed to remove custom slug.');
      }
    } catch (err) {
      console.error('Failed to delete custom slug:', err);
      setErrorMsg('Failed to remove custom slug.');
    }
  };

  const isCustomSlug = !DEFAULT_ROUTES.some((r) => r.path === selectedPath);
  const previewSrc = ogImage
    ? ogImage.startsWith('/')
      ? ogImage
      : ogImage
    : '/og/home.png';

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>On-Page SEO & Share Images</h1>
          <p className={styles.subtitle}>
            Upload or update OpenGraph social share images, titles, and meta tags for any route or custom slug on tapfolio.me
          </p>
        </div>
        <div className={styles.headerRight}>
          {savedSuccess && (
            <span
              style={{
                fontSize: '0.8rem',
                fontWeight: 750,
                color: '#059669',
                background: '#ecfdf5',
                padding: '0.4rem 0.85rem',
                borderRadius: 8,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <CheckCircle2 size={14} /> Saved & live!
            </span>
          )}
          <button
            onClick={() => handleSave()}
            disabled={isSaving}
            className={styles.refreshBtn}
          >
            <Save size={15} />
            <span>{isSaving ? 'Saving...' : 'Save Meta & Image'}</span>
          </button>
        </div>
      </header>

      {errorMsg && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            padding: '0.75rem 1rem',
            borderRadius: 10,
            marginBottom: '1rem',
            fontSize: '0.84rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <AlertCircle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Route / Slug Selector Bar */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e8eefa',
          borderRadius: 14,
          padding: '1rem 1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
          marginBottom: '1.5rem',
          boxShadow: '0 2px 10px rgba(0, 82, 255, 0.02)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 750, color: '#475569', textTransform: 'uppercase' }}>
            Select Route / Slug to Edit
          </span>
          <form onSubmit={handleAddCustomSlug} style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            <input
              type="text"
              value={customSlugInput}
              onChange={(e) => setCustomSlugInput(e.target.value)}
              placeholder="/custom-slug (e.g. /connect/nibras.in)"
              style={{
                padding: '0.38rem 0.7rem',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                fontSize: '0.78rem',
                minWidth: '240px',
                color: '#0f172a',
              }}
            />
            <button
              type="submit"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                padding: '0.4rem 0.75rem',
                borderRadius: 8,
                border: 'none',
                background: '#0f172a',
                color: '#ffffff',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Plus size={14} /> Add Slug
            </button>
          </form>
        </div>

        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          {routes.map((r) => (
            <button
              key={r.path}
              type="button"
              onClick={() => setSelectedPath(r.path)}
              style={{
                padding: '0.38rem 0.78rem',
                borderRadius: 8,
                border: selectedPath === r.path ? '1px solid #0052ff' : '1px solid #e2e8f0',
                background: selectedPath === r.path ? '#0052ff' : '#ffffff',
                color: selectedPath === r.path ? '#ffffff' : '#334155',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Editor Grid: Form + Live Previews */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '1.5rem' }}>
        {/* Left Column: Form Inputs */}
        <div className={styles.panelCard}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0 }}>
              Metadata & Share Image for <span style={{ color: '#0052ff' }}>{selectedPath}</span>
            </h2>
            {isCustomSlug && (
              <button
                type="button"
                onClick={handleDeleteCustomSlug}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  padding: '0.35rem 0.65rem',
                  borderRadius: 8,
                  border: '1px solid #fecaca',
                  background: '#fef2f2',
                  color: '#dc2626',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Trash2 size={13} /> Delete Override
              </button>
            )}
          </div>

          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Share Image Manager Box */}
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: '1rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <label
                  style={{
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    color: '#0f172a',
                    textTransform: 'uppercase',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <ImageIcon size={14} /> Link Share Image (OpenGraph / WhatsApp)
                </label>
                <span style={{ fontSize: '0.7rem', color: '#64748b' }}>Recommended: 1200×630 px</span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageFileSelect}
                style={{ display: 'none' }}
              />

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.48rem 0.9rem',
                    borderRadius: 8,
                    border: 'none',
                    background: '#0052ff',
                    color: '#ffffff',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Upload size={14} /> Upload Image
                </button>
                <button
                  type="button"
                  onClick={() => setOgImage(DEFAULT_OG_IMAGE)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.48rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#334155',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={14} /> Use Tapfolio Logo
                </button>
              </div>

              <input
                type="text"
                value={ogImage.startsWith('data:') ? '' : ogImage}
                onChange={(e) => setOgImage(e.target.value)}
                placeholder={
                  ogImage.startsWith('data:')
                    ? 'Custom image uploaded — paste a URL to replace it'
                    : 'https://www.tapfolio.me/og/home.png'
                }
                style={{
                  width: '100%',
                  padding: '0.55rem 0.8rem',
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                  color: '#0f172a',
                  background: '#ffffff',
                }}
              />
              {ogImage.startsWith('data:') && (
                <div style={{ fontSize: '0.72rem', color: '#059669', fontWeight: 600, marginTop: '0.35rem' }}>
                  ✓ Custom image staged — click “Save Meta & Image” to publish it at /api/og-image?path={selectedPath}
                </div>
              )}
            </div>

            <div>
              <label style={{ fontSize: '0.74rem', fontWeight: 750, color: '#475569', textTransform: 'uppercase' }}>
                SEO Meta Title (Recommended: 50–60 characters)
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: 10,
                  border: '1px solid #e2e8f0',
                  marginTop: '0.3rem',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  color: '#0f172a',
                }}
              />
              <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                {title.length} characters
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.74rem', fontWeight: 750, color: '#475569', textTransform: 'uppercase' }}>
                Meta Description (Recommended: 150–160 characters)
              </label>
              <textarea
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: 10,
                  border: '1px solid #e2e8f0',
                  marginTop: '0.3rem',
                  fontSize: '0.85rem',
                  lineHeight: 1.5,
                  fontFamily: 'inherit',
                  color: '#0f172a',
                }}
              />
              <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                {description.length} characters
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.74rem', fontWeight: 750, color: '#475569', textTransform: 'uppercase' }}>
                Canonical URL
              </label>
              <input
                type="text"
                value={canonicalUrl}
                onChange={(e) => setCanonicalUrl(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: 10,
                  border: '1px solid #e2e8f0',
                  marginTop: '0.3rem',
                  fontSize: '0.85rem',
                  color: '#0f172a',
                }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.74rem', fontWeight: 750, color: '#475569', textTransform: 'uppercase' }}>
                  OpenGraph Title
                </label>
                <input
                  type="text"
                  value={ogTitle}
                  onChange={(e) => setOgTitle(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.85rem',
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    marginTop: '0.3rem',
                    fontSize: '0.85rem',
                    color: '#0f172a',
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.74rem', fontWeight: 750, color: '#475569', textTransform: 'uppercase' }}>
                  Robots Meta Directives
                </label>
                <select
                  value={robots}
                  onChange={(e) => setRobots(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.6rem 0.85rem',
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    marginTop: '0.3rem',
                    fontSize: '0.85rem',
                    color: '#0f172a',
                    background: '#ffffff',
                  }}
                >
                  <option value="index, follow">index, follow (Standard Public Page)</option>
                  <option value="noindex, follow">noindex, follow</option>
                  <option value="noindex, nofollow">noindex, nofollow (Private / Admin)</option>
                </select>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.74rem', fontWeight: 750, color: '#475569', textTransform: 'uppercase' }}>
                OpenGraph Description
              </label>
              <textarea
                value={ogDescription}
                onChange={(e) => setOgDescription(e.target.value)}
                rows={2}
                style={{
                  width: '100%',
                  padding: '0.6rem 0.85rem',
                  borderRadius: 10,
                  border: '1px solid #e2e8f0',
                  marginTop: '0.3rem',
                  fontSize: '0.85rem',
                  fontFamily: 'inherit',
                  color: '#0f172a',
                }}
              />
            </div>
          </form>
        </div>

        {/* Right Column: Live Previews */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Live Social Card Share Preview */}
          <div className={styles.panelCard}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <Share2 size={16} className="text-blue-600" />
              <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#0f172a' }}>
                WhatsApp / Social Share Card Preview
              </span>
            </div>

            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                overflow: 'hidden',
                background: '#ffffff',
                boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
              }}
            >
              <div
                style={{
                  width: '100%',
                  aspectRatio: '1200 / 630',
                  background: '#ffffff',
                  borderBottom: '1px solid #f1f5f9',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewSrc}
                  alt="OpenGraph preview"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/og/home.png';
                  }}
                />
              </div>
              <div style={{ padding: '0.85rem 1rem' }}>
                <div style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase' }}>
                  tapfolio.me
                </div>
                <div style={{ fontSize: '0.9rem', fontWeight: 800, color: '#0f172a', marginTop: '2px' }}>
                  {ogTitle || title || 'Tapfolio | Smart NFC Professional Profiles & Digital Cards'}
                </div>
                <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: '3px', lineHeight: 1.4 }}>
                  {ogDescription || description}
                </div>
              </div>
            </div>

            <div
              style={{
                marginTop: '0.85rem',
                padding: '0.65rem 0.85rem',
                borderRadius: 8,
                background: '#eff6ff',
                color: '#1e40af',
                fontSize: '0.74rem',
                lineHeight: 1.45,
              }}
            >
              <strong>Tip:</strong> WhatsApp caches link previews. After updating an image, share with{' '}
              <code>?v=2</code> to preview immediately or refresh the URL in Meta Sharing Debugger.
            </div>
          </div>

          {/* Live Google Search Preview Card */}
          <div className={styles.panelCard}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <Globe size={16} className="text-blue-600" />
              <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#0f172a' }}>
                Google Search Result (SERP) Preview
              </span>
            </div>

            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: '1.25rem',
                fontFamily: 'Arial, sans-serif',
                boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
              }}
            >
              <div style={{ fontSize: '13px', color: '#202124', marginBottom: '2px' }}>
                tapfolio.me {selectedPath !== '/' && `› ${selectedPath.replace(/^\//, '')}`}
              </div>
              <div
                style={{
                  fontSize: '18px',
                  fontWeight: 400,
                  color: '#1a0dab',
                  lineHeight: 1.3,
                }}
              >
                {title || 'Tapfolio — Smart Digital Business Cards'}
              </div>
              <div
                style={{
                  fontSize: '13px',
                  color: '#4d5156',
                  lineHeight: 1.5,
                  marginTop: '4px',
                }}
              >
                {description ||
                  'Share your professional identity with a single tap. Instant portfolio, contact exchange, and real-time networking analytics.'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
