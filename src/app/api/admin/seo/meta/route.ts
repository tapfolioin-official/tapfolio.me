import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyJWT } from '@/lib/auth';
import {
  DEFAULT_OG_IMAGE,
  PRESET_SEO_PATHS,
  deleteSeoMeta,
  getAllSeoMeta,
  getSeoMeta,
  updateSeoMeta,
} from '@/lib/seo-service';

async function verifyAdmin(request: NextRequest) {
  const token = request.cookies.get('pertap_jwt')?.value;
  if (!token) return null;
  const payload = await verifyJWT(token);
  if (!payload) return null;
  const isAdminEmail =
    payload.email === 'nibrasulhaqqamini@gmail.com' ||
    payload.email === 'tapfolio.in@gmail.com' ||
    (process.env.ADMIN_EMAIL && payload.email === process.env.ADMIN_EMAIL);
  if (!isAdminEmail) return null;
  return payload;
}

function isSafeOgImage(value: string): boolean {
  if (!value) return true;
  if (value.startsWith('https://') || value.startsWith('http://') || value.startsWith('/')) {
    return true;
  }
  return /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(value);
}

export async function GET(request: NextRequest) {
  const admin = await verifyAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

  try {
    const url = new URL(request.url);
    const list = url.searchParams.get('list') === 'true';

    if (list) {
      const allMeta = await getAllSeoMeta();
      return NextResponse.json({
        success: true,
        allMeta,
        presets: PRESET_SEO_PATHS,
        defaultOgImage: DEFAULT_OG_IMAGE,
      });
    }

    const path = url.searchParams.get('path') || '/';
    const meta = await getSeoMeta(path);
    return NextResponse.json({ success: true, meta, defaultOgImage: DEFAULT_OG_IMAGE });
  } catch (error) {
    console.error('Failed to get SEO meta:', error);
    return NextResponse.json({ error: 'Failed to fetch meta' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const admin = await verifyAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

  try {
    const body = await request.json();
    if (!body.path || !body.title) {
      return NextResponse.json({ error: 'Path and title are required' }, { status: 400 });
    }

    const ogImage = typeof body.ogImage === 'string' ? body.ogImage.trim() : '';
    if (ogImage && !isSafeOgImage(ogImage)) {
      return NextResponse.json(
        { error: 'OG image must be an https:// URL, relative /path, or PNG/JPG/WEBP upload.' },
        { status: 400 }
      );
    }

    if (ogImage.startsWith('data:') && ogImage.length > 4_200_000) {
      return NextResponse.json(
        { error: 'Uploaded image is too large (max ~3 MB). Please use a smaller PNG/JPG/WEBP.' },
        { status: 400 }
      );
    }

    const cleanPath = body.path.startsWith('/') ? body.path.trim() : `/${body.path.trim()}`;

    const updated = await updateSeoMeta(
      {
        path: cleanPath,
        title: body.title,
        description: body.description || '',
        canonicalUrl: body.canonicalUrl || `https://www.tapfolio.me${cleanPath}`,
        ogTitle: body.ogTitle || body.title,
        ogDescription: body.ogDescription || body.description || '',
        ogImage: ogImage || DEFAULT_OG_IMAGE,
        robots: body.robots || 'index, follow',
        isIndexed: body.isIndexed ?? true,
        keywords: body.keywords || [],
        updatedAt: new Date().toISOString(),
      },
      admin.email
    );

    try {
      revalidatePath('/', 'layout');
      revalidatePath(cleanPath);
    } catch (_) {}

    return NextResponse.json({ success: true, meta: updated });
  } catch (error) {
    console.error('Failed to update SEO meta:', error);
    return NextResponse.json({ error: 'Failed to update meta' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const admin = await verifyAdmin(request);
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });

  try {
    const url = new URL(request.url);
    const path = url.searchParams.get('path');
    if (!path || path === '/') {
      return NextResponse.json({ error: 'Cannot delete the default root (/) route.' }, { status: 400 });
    }

    await deleteSeoMeta(path, admin.email);
    try {
      revalidatePath('/', 'layout');
      revalidatePath(path);
    } catch (_) {}

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Failed to delete SEO meta:', error);
    return NextResponse.json({ error: 'Failed to delete meta' }, { status: 500 });
  }
}
