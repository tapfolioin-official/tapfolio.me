'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import styles from './page.module.css';

interface ConnectClientPageProps {
  username: string;
  cardToken?: string;
  profile: {
    id: number;
    userId: number;
    name: string;
    avatar: string;
    isPremium: boolean;
    tagline: string;
    portfolioUrl?: string;
    resumeUrl?: string;
    whatsapp?: string;
  };
  isLoggedIn: boolean;
  previewTheme?: any; // For live preview panel in dashboard
  previewProfileData?: any; // Live preview state for profile details
}

// Particles background component for Space/Particles themes
function ParticlesBackground({ isPreview }: { isPreview?: boolean }) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    const container = canvas.parentElement;
    let width = (canvas.width = isPreview && container ? container.clientWidth : window.innerWidth);
    let height = (canvas.height = isPreview && container ? container.clientHeight : window.innerHeight);

    const particles: { x: number; y: number; size: number; speedX: number; speedY: number; opacity: number }[] = [];
    const count = 40;

    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        size: Math.random() * 2 + 1,
        speedX: (Math.random() - 0.5) * 0.3,
        speedY: (Math.random() - 0.5) * 0.3,
        opacity: Math.random() * 0.5 + 0.2
      });
    }

    const handleResize = () => {
      width = canvas.width = isPreview && container ? container.clientWidth : window.innerWidth;
      height = canvas.height = isPreview && container ? container.clientHeight : window.innerHeight;
    };
    if (!isPreview) window.addEventListener('resize', handleResize);

    const animate = () => {
      ctx.clearRect(0, 0, width, height);
      particles.forEach((p) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${p.opacity})`;
        ctx.fill();

        p.x += p.speedX;
        p.y += p.speedY;

        if (p.x < 0 || p.x > width) p.speedX *= -1;
        if (p.y < 0 || p.y > height) p.speedY *= -1;
      });

      animationFrameId = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      cancelAnimationFrame(animationFrameId);
      if (!isPreview) window.removeEventListener('resize', handleResize);
    };
  }, [isPreview]);

  return (
    <canvas
      ref={canvasRef}
      className={styles.particlesCanvas}
      style={isPreview ? { position: 'absolute' } : undefined}
    />
  );
}

// Cursor Glow component
function CursorGlow() {
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      setCoords({ x: e.clientX, y: e.clientY });
      if (!visible) setVisible(true);
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className={styles.cursorGlowNode}
      style={{
        left: `${coords.x}px`,
        top: `${coords.y}px`
      }}
    />
  );
}

// Platform SVG icons
const getPlatformIcon = (platform: string) => {
  const p = platform.toLowerCase();
  if (p.includes('github')) {
    return (
      <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22" />
      </svg>
    );
  }
  if (p.includes('linkedin')) {
    return (
      <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
        <rect x="2" y="9" width="4" height="12" />
        <circle cx="4" cy="4" r="2" />
      </svg>
    );
  }
  if (p.includes('instagram')) {
    return (
      <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
      </svg>
    );
  }
  if (p.includes('twitter') || p.includes('x')) {
    return (
      <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <path d="M4 4l11.733 16h4.267l-11.733 -16z M4 20l6.768 -6.768 M20 4l-6.768 6.768" />
      </svg>
    );
  }
  if (p.includes('facebook')) {
    return (
      <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
      </svg>
    );
  }
  if (p.includes('youtube')) {
    return (
      <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z" />
        <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" fill="currentColor" />
      </svg>
    );
  }
  if (p.includes('whatsapp')) {
    return (
      <svg width="24" height="24" fill="currentColor" viewBox="0 0 24 24">
        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.447-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.572-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c-.001 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
      </svg>
    );
  }
  if (p.includes('google pay') || p.includes('gpay') || p.includes('upi')) {
    return (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12.24 10.285V13.4h4.743c-.19 1.077-.736 1.99-1.636 2.603V18.1h2.617c1.53-1.42 2.413-3.52 2.413-5.996 0-.585-.052-1.15-.152-1.705H12.24z" fill="#4285F4" />
        <path d="M12.24 20c2.68 0 4.93-.897 6.57-2.433l-2.617-2.052c-.724.49-1.65.787-2.67.787-2.052 0-3.79-1.396-4.41-3.275H6.4V15.11C8.04 18.39 11.39 20 12.24 20z" fill="#34A853" />
        <path d="M7.83 13.027a5.81 5.81 0 0 1 0-3.69V7.202H6.4a9.924 9.924 0 0 0 0 9.595l1.43-2.138-.002-.632z" fill="#FBBC05" />
        <path d="M12.24 7.698c1.46 0 2.766.507 3.796 1.5l2.85-2.85C17.164 4.887 14.914 4 12.24 4 11.39 4 8.04 5.61 6.4 8.89l1.43 2.138c.62-1.879 2.358-3.33 4.41-3.33z" fill="#EA4335" />
      </svg>
    );
  }
  return (
    <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      <path d="M2 12h20" />
    </svg>
  );
};

export default function ConnectClientPage({
  username,
  cardToken,
  profile,
  isLoggedIn,
  previewTheme,
  previewProfileData
}: ConnectClientPageProps) {
  const router = useRouter();
  const [profileData, setProfileData] = useState<any>(null);
  const activeProfileData = previewProfileData || profileData;
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [error, setError] = useState('');
  const [aboutOpen, setAboutOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [isMobileDevice, setIsMobileDevice] = useState(false);
  const [showUpiModal, setShowUpiModal] = useState(false);
  const [selectedUpiUrl, setSelectedUpiUrl] = useState('');
  const [selectedUpiId, setSelectedUpiId] = useState('');

  const handleSocialClick = (e: React.MouseEvent<HTMLAnchorElement>, link: any) => {
    const platformName = link.platform.toLowerCase();
    if (platformName.includes('google pay') || platformName.includes('gpay') || platformName.includes('upi')) {
      e.preventDefault();
      const upiId = link.url.trim();
      let upiUrl = upiId;
      if (!upiId.startsWith('upi://')) {
        const name = encodeURIComponent(profile.name || 'Tapfolio User');
        upiUrl = `upi://pay?pa=${upiId}&pn=${name}&cu=INR`;
      }
      
      setSelectedUpiId(upiId);
      setSelectedUpiUrl(upiUrl);
      setShowUpiModal(true);
    }
  };

  useEffect(() => {
    const isMobile = /android|iphone|ipad|ipod/i.test(navigator.userAgent);
    setIsMobileDevice(isMobile);

    async function loadPublicData() {
      try {
        let token = cardToken;
        if (!token && typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          token = params.get('card') || undefined;
        }
        const cardQuery = token ? `&card=${encodeURIComponent(token)}` : '';
        const res = await fetch(`/api/profile/${username}?t=${Date.now()}${cardQuery}`, { cache: 'no-store' });
        const data = await res.json();
        if (res.ok && data.success) {
          setProfileData(data.profile);
        }
      } catch (err) {
        console.error('Error fetching public profile:', err);
      } finally {
        setLoadingProfile(false);
      }
    }

    loadPublicData();
  }, [username, previewTheme]);

  // Load selected fonts dynamically
  const activeTheme = previewTheme || activeProfileData?.theme;
  const activeFont = activeTheme?.typography?.fontFamily;

  // Layout presets configuration
  const layoutStyle = activeTheme?.layout?.style || 'centered';
  const layoutAlignment = activeTheme?.layout?.alignment || 'center';

  const computedAlignment = layoutStyle === 'centered' ? 'center' : 
                            (layoutStyle === 'business' || layoutStyle === 'modern') ? 'left' : 
                            layoutAlignment;

  const avatarSize = layoutStyle === 'minimal' ? '70px' : 
                     layoutStyle === 'compact' ? '60px' : 
                     '80px';

  const avatarTransform = layoutStyle === 'creative' ? 'rotate(-3deg) scale(1.05)' : undefined;

  useEffect(() => {
    if (!activeFont) return;
    const fontId = `google-font-${activeFont.toLowerCase().replace(/\s+/g, '-')}`;
    if (document.getElementById(fontId)) return;

    const link = document.createElement('link');
    link.id = fontId;
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${activeFont.replace(/\s+/g, '+')}:wght@300;400;500;600;700;800&display=swap`;
    document.head.appendChild(link);
  }, [activeFont]);

  // ─── Share ───
  const handleShare = async () => {
    const shareData = {
      title: `${profile.name} — Tapfolio`,
      text: `Connect with ${profile.name} on Tapfolio`,
      url: window.location.href,
    };

    if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
      try {
        await navigator.share(shareData);
      } catch (err: any) {
        if (err.name !== "AbortError") {
          console.error("Share failed:", err);
        }
      }
    } else {
      try {
        await navigator.clipboard.writeText(window.location.href);
        alert("Profile link copied to clipboard!");
      } catch (err) {
        console.error("Failed to copy link:", err);
      }
    }
  };

  // ─── Save Contact (vCard) ───
  const handleSaveContact = () => {
    window.location.href = `/api/profile/${username}/vcard`;
  };

  // ─── Data helpers ───
  const getRolesText = () => {
    const list = activeProfileData?.tags
      ?.filter((t: any) => t.type === 'role' || t.type === 'skill')
      .map((t: any) => t.text) || [];
    if (list.length === 0) return activeProfileData ? '' : 'Creator • Developer';
    return list.join(' • ');
  };

  const getLocationString = () => {
    return activeProfileData?.location || '';
  };

  const bioText = activeProfileData?.bio || (activeProfileData ? '' : 'Photographer, visual storyteller and creative professional.');

  const formatWhatsAppUrl = (val: string) => {
    if (!val) return '';
    const trimmed = val.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return trimmed;
    }
    const digitsOnly = trimmed.replace(/\D/g, '');
    return digitsOnly ? `https://wa.me/${digitsOnly}` : '';
  };

  const getSocialsList = () => {
    const list = activeProfileData?.socials ? [...activeProfileData.socials] : [];
    const whatsappNum = activeProfileData?.whatsapp || profile?.whatsapp;
    if (whatsappNum && whatsappNum.trim()) {
      const alreadyHas = list.some((s: any) => s.platform?.toLowerCase().includes('whatsapp'));
      if (!alreadyHas) {
        const waUrl = formatWhatsAppUrl(whatsappNum);
        if (waUrl) {
          list.push({
            id: 'whatsapp-direct',
            platform: 'WhatsApp',
            handle: whatsappNum,
            url: waUrl,
            icon: 'whatsapp',
            color: '#25d366'
          });
        }
      }
    }
    return list.filter((s: any) => s.url && s.url !== '#' && s.url.trim() !== '');
  };

  const getContactInfoItems = () => {
    const items: { label: string; val: string; href: string }[] = [];

    const emailLink = activeProfileData?.socials?.find((s: any) => s.platform.toLowerCase().includes('email'));
    if (emailLink) {
      items.push({ label: 'Email', val: emailLink.handle || emailLink.url.replace('mailto:', ''), href: emailLink.url });
    }

    const whatsappNum = activeProfileData?.whatsapp || profile?.whatsapp;
    if (whatsappNum && whatsappNum.trim()) {
      const waUrl = formatWhatsAppUrl(whatsappNum);
      if (waUrl) {
        items.push({ label: 'WhatsApp', val: whatsappNum, href: waUrl });
      }
    }

    const phoneLink = activeProfileData?.socials?.find((s: any) => s.platform.toLowerCase().includes('phone'));
    if (phoneLink) {
      const displayVal = phoneLink.handle || phoneLink.url.replace('tel:', '').split('?')[0];
      items.push({ label: 'Phone', val: displayVal, href: phoneLink.url });
    }

    const webLink = activeProfileData?.socials?.find((s: any) => s.platform.toLowerCase().includes('portfolio') || s.platform.toLowerCase().includes('website'));
    if (webLink) {
      items.push({ label: 'Website', val: webLink.handle || webLink.url, href: webLink.url });
    }

    const loc = getLocationString();
    if (loc) {
      items.push({ label: 'Location', val: loc, href: `https://maps.google.com/?q=${encodeURIComponent(loc)}` });
    }

    return items;
  };

  const rolesText = getRolesText();
  const locationString = getLocationString();
  const contactItems = getContactInfoItems();
  const socials = getSocialsList();

  // Convert theme settings object to CSS variables
  const getThemeStyles = () => {
    if (!activeTheme) return {};

    const colors = activeTheme.colors || {};
    const background = activeTheme.background || {};
    const typography = activeTheme.typography || {};
    const cards = activeTheme.cards || {};
    const buttons = activeTheme.buttons || {};
    const layout = activeTheme.layout || {};
    const avatar = activeTheme.avatar || {};
    const cover = activeTheme.cover || {};
    const socialIcons = activeTheme.socialIcons || {};

    let avatarRadius = '50%';
    if (avatar.shape === 'rounded') avatarRadius = '1rem';
    if (avatar.shape === 'square') avatarRadius = '0px';

    // Buttons
    let buttonBg = colors.primary || '#014BAA';
    let buttonColor = '#ffffff';
    let buttonBorder = 'none';

    if (buttons.style === 'outlined') {
      buttonBg = 'transparent';
      buttonColor = colors.primary || '#014BAA';
      buttonBorder = `2px solid ${colors.primary || '#014BAA'}`;
    } else if (buttons.style === 'ghost') {
      buttonBg = 'transparent';
      buttonColor = colors.primary || '#014BAA';
      buttonBorder = 'none';
    } else if (buttons.style === 'gradient') {
      buttonBg = `linear-gradient(135deg, ${colors.primary || '#014BAA'} 0%, ${colors.accent || '#1D9BF0'} 100%)`;
      buttonColor = '#ffffff';
      buttonBorder = 'none';
    }

    let buttonRadius = buttons.radius || '100px';
    if (buttons.style === 'pill') buttonRadius = '100px';
    if (buttons.style === 'rounded') buttonRadius = '0.5rem';
    if (buttons.style === 'square') buttonRadius = '0px';

    // Cover
    let coverBg = 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)';
    const bgOverlayOpacity = background.overlayOpacity !== undefined ? background.overlayOpacity : 0.3;
    const coverOverlayOpacity = Math.min(bgOverlayOpacity + 0.25, 0.8);

    if (background.type === 'image' && background.value) {
      coverBg = `linear-gradient(rgba(0, 0, 0, ${coverOverlayOpacity}), rgba(0, 0, 0, ${coverOverlayOpacity + 0.15})), url(${background.value})`;
    } else if (cover.type === 'solid') {
      coverBg = cover.value || colors.primary || '#014BAA';
    } else if (cover.type === 'gradient') {
      coverBg = cover.value || `linear-gradient(135deg, ${colors.primary || '#014BAA'} 0%, ${colors.accent || '#1D9BF0'} 100%)`;
    } else if (cover.type === 'image') {
      coverBg = `linear-gradient(rgba(0, 0, 0, 0.45), rgba(0, 0, 0, 0.65)), url(${cover.value})`;
    }

    let coverBorder = '1px solid transparent';
    if (background.type === 'image' && background.value) {
      coverBorder = '1px solid rgba(255, 255, 255, 0.15)';
    }

    let bgTextColor = colors.text || '#111827';
    let bgTextColorMuted = colors.mutedText || '#6b7280';
    if (background.type === 'image' || background.type === 'video' || background.type === 'particles' || background.type === 'aurora') {
      bgTextColor = '#ffffff';
      bgTextColorMuted = 'rgba(255, 255, 255, 0.7)';
    }

    let cardHoverTransform = 'translateY(-3px)';
    let cardHoverShadow = '0 12px 24px -8px rgba(0, 0, 0, 0.12)';
    if (cards.style === 'minimal' || cards.style === 'flat') {
      cardHoverTransform = 'none';
      cardHoverShadow = 'none';
    }

    let cardBorderRadius = cards.borderRadius || '1.5rem';
    let cardPadding = cards.padding || '1.5rem';
    let cardSpacing = cards.spacing || '1.5rem';
    let profileWidth = layout.profileWidth || '640px';
    let layoutSpacing = layout.spacing || '2rem';

    if (layout.style === 'minimal') {
      profileWidth = '480px';
      layoutSpacing = '1rem';
      cardPadding = '1rem';
      cardSpacing = '0.75rem';
    } else if (layout.style === 'compact') {
      profileWidth = '520px';
      layoutSpacing = '0.75rem';
      cardPadding = '0.75rem';
      cardSpacing = '0.5rem';
    } else if (layout.style === 'business') {
      profileWidth = '720px';
      layoutSpacing = '2rem';
    } else if (layout.style === 'creative') {
      profileWidth = '600px';
      cardBorderRadius = '2rem 0.5rem 2rem 0.5rem';
    }

    return {
      '--theme-primary': colors.primary,
      '--theme-secondary': colors.secondary,
      '--theme-accent': colors.accent,
      '--theme-success': colors.success,
      '--theme-warning': colors.warning,
      '--theme-danger': colors.danger,
      '--theme-bg': background.type === 'solid' ? background.value : 'transparent',
      '--theme-surface': colors.surface,
      '--theme-text': colors.text,
      '--theme-muted-text': colors.mutedText,
      '--theme-border': colors.border,
      '--theme-shadow': colors.shadow,

      '--theme-font-family': activeFont ? `'${activeFont}', sans-serif` : undefined,
      '--theme-heading-size': typography.headingSize,
      '--theme-body-size': typography.bodySize,
      '--theme-heading-weight': typography.weight,
      '--theme-letter-spacing': typography.letterSpacing,
      '--theme-line-height': typography.lineHeight,

      '--theme-card-border-radius': cardBorderRadius,
      '--theme-card-shadow': cards.style === 'minimal' || cards.style === 'flat' ? 'none' : cards.shadow,
      '--theme-card-border': cards.style === 'minimal' ? 'none' : cards.border,
      '--theme-card-opacity': cards.opacity,
      '--theme-card-blur': cards.style === 'glass' ? cards.blur || '10px' : '0px',
      '--theme-card-padding': cardPadding,
      '--theme-card-spacing': cardSpacing,
      '--theme-card-hover-transform': cardHoverTransform,
      '--theme-card-hover-shadow': cardHoverShadow,

      '--theme-button-bg': buttonBg,
      '--theme-button-text': buttonColor,
      '--theme-button-border': buttonBorder,
      '--theme-button-radius': buttonRadius,
      '--theme-button-height': buttons.height,
      '--theme-button-hover-transform': buttons.animation === 'hover_lift' ? 'translateY(-2px)' : 'none',

      '--theme-profile-width': profileWidth,
      '--theme-content-width': layout.contentWidth,
      '--theme-layout-spacing': layoutSpacing,

      '--theme-avatar-radius': avatarRadius,
      '--theme-avatar-border': avatar.border,
      '--theme-avatar-shadow': avatar.glow === 'glow' ? `0 0 20px ${colors.primary || '#014BAA'}` : avatar.shadow,

      '--theme-cover-bg': (background.type === 'image' && background.value) ? coverBg :
                          cover.type === 'none' ? 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)' : coverBg,
      '--theme-heading-color': '#ffffff',
      '--theme-heading-color-muted': 'rgba(255, 255, 255, 0.7)',
      '--theme-cover-border': coverBorder,
      '--theme-bg-text-color': bgTextColor,
      '--theme-bg-text-color-muted': bgTextColorMuted,

      '--theme-social-icon-size': socialIcons.size,
      '--theme-social-icon-spacing': socialIcons.spacing
    } as React.CSSProperties;
  };

  if (loadingProfile && !previewTheme) {
    return (
      <div className={styles.loaderContainer}>
        <div className={styles.loaderGlow} />
        <div className={styles.loaderContent}>
          <div className={styles.logoWrapper}>
            <div className={styles.logoContainer}>
              <img src="/icon.png" className={styles.logoTOnly} alt="Tapfolio" />
              <div className={styles.wifiWaves}>
                <svg viewBox="0 0 100 100" className={styles.wavesSvg}>
                  {/* Inner Wave */}
                  <path 
                    d="M 15 50 A 35 35 0 0 1 50 85" 
                    stroke="url(#waveGrad)" 
                    strokeWidth="12" 
                    strokeLinecap="round" 
                    fill="none" 
                    className={styles.waveInner} 
                  />
                  {/* Outer Wave */}
                  <path 
                    d="M 15 20 A 65 65 0 0 1 80 85" 
                    stroke="url(#waveGrad)" 
                    strokeWidth="12" 
                    strokeLinecap="round" 
                    fill="none" 
                    className={styles.waveOuter} 
                  />
                  <defs>
                    <linearGradient id="waveGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#3b82f6" />
                      <stop offset="100%" stopColor="#014BAA" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>
            </div>
            <h1 className={styles.loaderBrand}>Tapfolio</h1>
          </div>
          
          <div className={styles.loadingTextContainer}>
            <div className={styles.connectingStatus}>
              <p className={styles.loadingMainText}>Connecting</p>
              <div className={styles.connectionPoints}>
                <span className={styles.point}></span>
                <span className={styles.point}></span>
                <span className={styles.point}></span>
              </div>
            </div>
            <p className={styles.loadingSubText}>Setting up your digital space...</p>
          </div>
        </div>
      </div>
    );
  }

  // Define layout structure based on section order & visibility
  const sectionOrder = activeTheme?.sections?.order || ["about", "contact", "socials", "resume", "portfolio", "projects"];
  const sectionVisibility = activeTheme?.sections?.visibility || {
    about: true,
    contact: true,
    socials: true,
    resume: true,
    portfolio: true,
    projects: true
  };

  const renderSection = (secName: string) => {
    if (!sectionVisibility[secName]) return null;

    switch (secName) {
      case 'about':
        if (!bioText) return null;
        return (
          <div className={styles.accordionRow} key="about">
            <button className={styles.accordionHeader} onClick={() => setAboutOpen(!aboutOpen)}>
              <span>About Me</span>
              <span className={`${styles.accordionChevron} ${aboutOpen ? styles.accordionChevronOpen : ''}`}>
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
              </span>
            </button>
            {aboutOpen && (
              <div className={styles.accordionContent}>
                <p className={styles.accordionText}>{bioText}</p>
              </div>
            )}
          </div>
        );

      case 'contact':
        if (contactItems.length === 0) return null;
        return (
          <div className={styles.accordionRow} key="contact">
            <button className={styles.accordionHeader} onClick={() => setContactOpen(!contactOpen)}>
              <span>Contact</span>
              <span className={`${styles.accordionChevron} ${contactOpen ? styles.accordionChevronOpen : ''}`}>
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
              </span>
            </button>
            {contactOpen && (
              <div className={styles.accordionContent}>
                <ul className={styles.contactList}>
                  {contactItems.map((item, idx) => (
                    <li key={idx} className={styles.contactItem}>
                      <span className={styles.contactItemLabel}>{item.label}</span>
                      <a href={item.href} target="_blank" rel="noopener noreferrer" className={styles.contactItemValue}>
                        {item.val}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        );

      case 'socials':
        if (socials.length === 0) return null;
        return (
          <div className={styles.socialSection} key="socials">
            <div className={styles.socialGrid} style={{ gridTemplateColumns: activeTheme?.layout?.style === 'compact' ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)' }}>
               {socials.map((link: any, idx: number) => (
                <a
                  key={link.id || `${link.platform}-${idx}`}
                  href={link.url}
                  onClick={(e) => handleSocialClick(e, link)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.socialTile}
                >
                  <span className={styles.tileIcon}>
                    {getPlatformIcon(link.platform)}
                  </span>
                  <span className={styles.tileName}>{link.platform}</span>
                </a>
              ))}
            </div>
          </div>
        );

      case 'resume': {
        const targetResume = profile.resumeUrl || activeProfileData?.resumeUrl || '';
        if (!targetResume) return null;
        const resumeHref = targetResume.startsWith('data:')
          ? `/api/resume/${encodeURIComponent(username)}`
          : targetResume;

        return (
          <div className={styles.accordionRow} key="resume">
            <a
              href={resumeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between w-full p-4 font-semibold text-sm hover:bg-gray-50/5 transition-colors no-underline text-[var(--theme-text,#111827)]"
            >
              <span className="flex items-center gap-2">
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                </svg>
                View Resume / CV
              </span>
              <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </a>
          </div>
        );
      }

      case 'portfolio': {
        const targetResumeUrl = profile.resumeUrl || activeProfileData?.resumeUrl || '';
        const resumeLinkHref = targetResumeUrl.startsWith('data:')
          ? `/api/resume/${encodeURIComponent(username)}`
          : targetResumeUrl;
        const targetPortfolio = profile.portfolioUrl || activeProfileData?.portfolioUrl || '';
        const isStaticTemplate = username === 'abhinand' || username === 'nibras';
        const finalPortfolioUrl = targetPortfolio || (isStaticTemplate ? `/portfolio/${username}` : '');
        
        const hasResumeInOrder = sectionOrder.includes('resume');

        if (!finalPortfolioUrl && (!targetResumeUrl || hasResumeInOrder)) return null;

        return (
          <React.Fragment key="portfolio-group">
            {!hasResumeInOrder && targetResumeUrl && (
              <div className={styles.accordionRow} key="resume-above-portfolio">
                <a
                  href={resumeLinkHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between w-full p-4 font-semibold text-sm hover:bg-gray-50/5 transition-colors no-underline text-[var(--theme-text,#111827)]"
                >
                  <span className="flex items-center gap-2">
                    <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                    </svg>
                    View Resume / CV
                  </span>
                  <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                  </svg>
                </a>
              </div>
            )}
            {finalPortfolioUrl && (
              <div className={styles.accordionRow} key="portfolio">
                <a
                  href={finalPortfolioUrl}
                  target={finalPortfolioUrl.startsWith('http') ? '_blank' : undefined}
                  rel={finalPortfolioUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                  className="flex items-center justify-between w-full p-4 font-semibold text-sm hover:bg-gray-50/5 transition-colors no-underline text-[var(--theme-text,#111827)]"
                >
                  <span>View Interactive Portfolio Showcase</span>
                  <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                  </svg>
                </a>
              </div>
            )}
          </React.Fragment>
        );
      }

      case 'projects':
        const projects = activeProfileData?.projects || [];
        return (
          <div className={styles.socialSection} key="projects">
            <h4 className="text-xs uppercase tracking-wider font-bold mb-3 px-1 text-[var(--theme-bg-text-color-muted)]">Featured Projects</h4>
            <div className="flex flex-col gap-3">
              {projects.length > 0 ? (
                projects.map((proj: any) => (
                  <a
                    key={proj.id}
                    href={`/${username}/projects/${proj.slug}`}
                    className={styles.socialTile}
                    style={{ flexDirection: 'row', justifyContent: 'space-between', padding: '1rem', width: '100%' }}
                  >
                    <div className="text-left">
                      <span className="block font-bold text-sm text-[var(--theme-text)]">{proj.name}</span>
                      <span className="block text-xs text-[var(--theme-muted-text)] mt-1">{proj.shortDesc}</span>
                    </div>
                    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                    </svg>
                  </a>
                ))
              ) : (
                <div className={styles.socialTile} style={{ padding: '1rem', width: '100%', justifyContent: 'center' }}>
                  <span className="text-xs text-[var(--theme-muted-text)]">No projects published yet</span>
                </div>
              )}
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  const bgType = activeTheme?.background?.type;
  const bgValue = activeTheme?.background?.value;
  const isPremiumTheme = activeTheme?.premium || false;

  // Animation settings
  const animationStyle = activeTheme?.animations?.style || 'fade';
  const entranceClass = animationStyle === 'fade' ? styles.fadeEntrance :
                        animationStyle === 'slide' ? styles.slideEntrance :
                        animationStyle === 'scale' ? styles.scaleEntrance : '';

  return (
    <div
      className={`${styles.wrapper} ${entranceClass}`}
      style={{
        ...getThemeStyles(),
        alignItems: computedAlignment === 'left' ? 'flex-start' :
                    computedAlignment === 'right' ? 'flex-end' : 'center',
        minHeight: previewTheme ? '100%' : '100vh',
      }}
    >
      {/* ─── Premium Background Rendering ─── */}
      {bgType === 'aurora' && (
        <div
          className={styles.auroraBg}
          style={previewTheme ? { position: 'absolute' } : undefined}
        />
      )}
      {bgType === 'animated_gradient' && (
        <div
          className={styles.animatedGradientBg}
          style={previewTheme ? { position: 'absolute' } : undefined}
        />
      )}
      {bgType === 'particles' && <ParticlesBackground isPreview={!!previewTheme} />}
      {bgType === 'video' && bgValue && (
        <video
          src={bgValue}
          autoPlay
          loop
          muted
          playsInline
          className={styles.videoBg}
          style={previewTheme ? { position: 'absolute' } : undefined}
        />
      )}
      {bgType === 'image' && bgValue && (
        <>
          <div
            style={{
              position: previewTheme ? 'absolute' : 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 0,
              background: `url(${bgValue}) center/cover no-repeat`,
              filter: `brightness(${activeTheme?.background?.brightness ?? 0.8})`,
              pointerEvents: 'none'
            }}
          />
          <div
            style={{
              position: previewTheme ? 'absolute' : 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 0,
              backdropFilter: `blur(${activeTheme?.background?.blur || '0px'})`,
              background: `rgba(0, 0, 0, ${activeTheme?.background?.overlayOpacity ?? 0.3})`,
              pointerEvents: 'none'
            }}
          />
        </>
      )}

      {/* ─── Cursor Glow Effect ─── */}
      {activeTheme?.animations?.cursorGlow && <CursorGlow />}

      <div style={{ width: '100%', maxWidth: 'var(--theme-profile-width, 640px)', zIndex: 1 }}>
        {/* ─── Top App Banner ─── */}
        {isMobileDevice && !previewTheme && (
          <div className={styles.topAppBanner}>
            <div className={styles.topAppBannerLeft}>
              <span className={styles.topAppBannerLogo}>Tapfolio App</span>
              <span className={styles.topAppBannerSub}>Open this profile in our app</span>
            </div>
            <button 
              className={styles.topAppBannerButton}
              onClick={() => {
                window.location.href = `tapfolio://connect/${username}`;
              }}
            >
              Open
            </button>
          </div>
        )}

        {/* ─── Hero Banner ─── */}
        <div className={styles.heroBanner}>
          <div className={styles.heroContent}>
            {/* Profile Row: avatar left/top, info right/center */}
            <div
              className={styles.profileRow}
              style={{
                flexDirection: computedAlignment === 'center' ? 'column' : 'row',
                alignItems: 'center',
                textAlign: computedAlignment === 'center' ? 'center' : 'left'
              }}
            >
              <img
                src={profile.avatar || '/profile_avatar.png'}
                alt={profile.name}
                className={`${styles.heroAvatar} ${activeTheme?.avatar?.glow === 'glow' ? styles.heroAvatarGlow : ''}`}
                style={{
                  width: avatarSize,
                  height: avatarSize,
                  transform: avatarTransform
                }}
              />
              <div className={styles.profileInfo}>
                <h1 className={styles.heroName}>
                  {profile.name}
                  {profile.isPremium && (
                    <span className={styles.verifiedBadge}>
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18">
                        <circle cx="12" cy="12" r="10" fill="#1D9BF0" />
                        <path d="M7.5 12.5l3 3 6-6" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  )}
                </h1>
                {rolesText && <div className={styles.heroRoles}>{rolesText}</div>}
                {locationString && (
                  <div
                    className={styles.heroLocation}
                    style={{
                      justifyContent: computedAlignment === 'center' ? 'center' : 'flex-start'
                    }}
                  >
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0z" />
                    </svg>
                    {locationString}
                  </div>
                )}
              </div>
            </div>

            {/* Actions: Save Contact + Share */}
            <div
              className={styles.heroActions}
              style={{
                justifyContent: computedAlignment === 'center' ? 'center' : 'flex-start'
              }}
            >
              <button className={styles.saveContactBtn} onClick={handleSaveContact}>
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0z" />
                </svg>
                <span>Save Contact</span>
              </button>
              <button className={styles.shareBtn} onClick={handleShare} aria-label="Share profile">
                <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 8.25H7.5a2.25 2.25 0 0 0-2.25 2.25v9a2.25 2.25 0 0 0 2.25 2.25h9a2.25 2.25 0 0 0 2.25-2.25V10.5a2.25 2.25 0 0 0-2.25-2.25H15M9 12l3-3m0 0l3 3m-3-3v12" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* ─── Render dynamic ordered sections ─── */}
        {sectionOrder.map((sectionName: string) => renderSection(sectionName))}

        {error && <p className={styles.error}>{error}</p>}

        {/* ─── Footer ─── */}
        <div className={styles.footer}>
          <span className={styles.footerText}>
            Powered by <span>Tapfolio</span>
          </span>
          <a href="/login" className={styles.footerCta}>
            Create your Tapfolio
            <span className={styles.footerCtaArrow}>
              <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </span>
          </a>
        </div>
      </div>

      {/* ─── UPI Payment Modal ─── */}
      {showUpiModal && (
        <div className={isMobileDevice ? styles.upiBottomSheetOverlay : styles.upiModalOverlay} onClick={() => setShowUpiModal(false)}>
          <div className={isMobileDevice ? styles.upiBottomSheetContent : styles.upiModalContent} onClick={(e) => e.stopPropagation()}>
            {isMobileDevice ? (
              <>
                <div className={styles.bottomSheetDragHandle} />
                <div className={styles.upiBottomSheetHeader}>
                  <h3>Pay via UPI</h3>
                  <button className={styles.closeBtn} onClick={() => setShowUpiModal(false)}>&times;</button>
                </div>
                <p className={styles.upiBottomSheetInstructions}>
                  Choose your preferred payment app to pay <strong>{profile.name || 'Tapfolio User'}</strong>:
                </p>
                <div className={styles.upiAppList}>
                  <a href={`gpay://upi/pay?pa=${selectedUpiId}&pn=${encodeURIComponent(profile.name || 'Tapfolio User')}&cu=INR`} className={styles.upiAppOption} onClick={() => setShowUpiModal(false)}>
                    <div className={styles.upiAppIconGPay}>
                      {/* Custom SVG logo for GPay or Google G */}
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12.24 10.285V13.4h4.743c-.19 1.077-.736 1.99-1.636 2.603V18.1h2.617c1.53-1.42 2.413-3.52 2.413-5.996 0-.585-.052-1.15-.152-1.705H12.24z" fill="#4285F4" />
                        <path d="M12.24 20c2.68 0 4.93-.897 6.57-2.433l-2.617-2.052c-.724.49-1.65.787-2.67.787-2.052 0-3.79-1.396-4.41-3.275H6.4V15.11C8.04 18.39 11.39 20 12.24 20z" fill="#34A853" />
                        <path d="M7.83 13.027a5.81 5.81 0 0 1 0-3.69V7.202H6.4a9.924 9.924 0 0 0 0 9.595l1.43-2.138-.002-.632z" fill="#FBBC05" />
                        <path d="M12.24 7.698c1.46 0 2.766.507 3.796 1.5l2.85-2.85C17.164 4.887 14.914 4 12.24 4 11.39 4 8.04 5.61 6.4 8.89l1.43 2.138c.62-1.879 2.358-3.33 4.41-3.33z" fill="#EA4335" />
                      </svg>
                    </div>
                    <div className={styles.upiAppName}>Google Pay</div>
                  </a>
                  <a href={`phonepe://upi/pay?pa=${selectedUpiId}&pn=${encodeURIComponent(profile.name || 'Tapfolio User')}&cu=INR`} className={styles.upiAppOption} onClick={() => setShowUpiModal(false)}>
                    <div className={styles.upiAppIconPhonePe}>
                      <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 14h-2v-4h2v4zm0-6h-2V8h2v2z" />
                      </svg>
                    </div>
                    <div className={styles.upiAppName}>PhonePe</div>
                  </a>
                  <a href={`paytm://upi/pay?pa=${selectedUpiId}&pn=${encodeURIComponent(profile.name || 'Tapfolio User')}&cu=INR`} className={styles.upiAppOption} onClick={() => setShowUpiModal(false)}>
                    <div className={styles.upiAppIconPaytm}>
                      <svg className="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M4 4h16v16H4V4zm4 4v8h8V8H8z" />
                      </svg>
                    </div>
                    <div className={styles.upiAppName}>Paytm</div>
                  </a>
                  <a href={`bhim://upi/pay?pa=${selectedUpiId}&pn=${encodeURIComponent(profile.name || 'Tapfolio User')}&cu=INR`} className={styles.upiAppOption} onClick={() => setShowUpiModal(false)}>
                    <div className={styles.upiAppIconBHIM}>
                      <span className="text-[10px] font-black text-white">BHIM</span>
                    </div>
                    <div className={styles.upiAppName}>BHIM</div>
                  </a>
                  <a href={selectedUpiUrl} className={styles.upiAppOption} onClick={() => setShowUpiModal(false)}>
                    <div className={styles.upiAppIconGeneric}>
                      <svg className="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
                        <line x1="12" y1="18" x2="12" y2="18.01" />
                      </svg>
                    </div>
                    <div className={styles.upiAppName}>Default UPI App</div>
                  </a>
                </div>
                <div className={styles.upiIdBadge}>
                  <span>UPI ID:</span> <strong>{selectedUpiId}</strong>
                </div>
              </>
            ) : (
              <>
                <div className={styles.upiModalHeader}>
                  <h3>Pay via Google Pay / UPI</h3>
                  <button className={styles.closeBtn} onClick={() => setShowUpiModal(false)}>&times;</button>
                </div>
                <div className={styles.upiModalBody}>
                  <div className={styles.qrContainer}>
                    <img 
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(selectedUpiUrl)}`} 
                      alt="UPI QR Code" 
                      className={styles.qrImage}
                    />
                  </div>
                  <p className={styles.upiInstructions}>Scan this QR code with any UPI app (Google Pay, PhonePe, Paytm, BHIM) to make a payment.</p>
                  <div className={styles.upiIdBadge}>
                    <span>UPI ID:</span> <strong>{selectedUpiId}</strong>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}